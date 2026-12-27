const API_ROOT = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export function apiUrl(path) {
  return `${API_ROOT}${path.startsWith("/") ? path : `/${path}`}`;
}

// Listeners that are notified when any request returns 401 (session expired).
const _sessionExpiredListeners = new Set();

export function onSessionExpired(fn) {
  _sessionExpiredListeners.add(fn);
  return () => _sessionExpiredListeners.delete(fn);
}

function _notifySessionExpired() {
  _sessionExpiredListeners.forEach((fn) => fn());
}

export async function apiRequest(path, { token, ...options } = {}) {
  const headers = new Headers(options.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(apiUrl(path), { ...options, headers });
  if (!response.ok) {
    // Auto-logout on 401 so stale JWT tokens don't leave the user stuck.
    if (response.status === 401) {
      _notifySessionExpired();
    }
    let message = "";
    try {
      const body = await response.json();
      if (body.detail) message = body.detail;
    } catch {
      // Keep the readable status message when the server does not return JSON.
    }
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return response;
}

export async function downloadWithAuth(path, token, filename) {
  const response = await apiRequest(path, { token });
  const blobUrl = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}
