import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiRequest, onSessionExpired } from "../api.js";

const AuthContext = createContext(null);
const STORAGE_KEY = "steel-inspection-auth";

function readStoredAuth() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(readStoredAuth);

  const logout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setAuth(null);
  }, []);

  // Auto-logout when any API call returns 401 (token expired or invalidated).
  useEffect(() => {
    return onSessionExpired(() => {
      logout();
    });
  }, [logout]);

  const login = useCallback(async (username, password) => {
    const body = new URLSearchParams({ username, password });
    const response = await apiRequest("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const nextAuth = await response.json();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextAuth));
    setAuth(nextAuth);
    return nextAuth;
  }, []);

  const value = useMemo(
    () => ({ auth, token: auth?.access_token || null, user: auth ? { username: auth.username, role: auth.role } : null, login, logout }),
    [auth, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
