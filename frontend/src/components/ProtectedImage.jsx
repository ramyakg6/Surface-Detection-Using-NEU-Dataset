import { useEffect, useState } from "react";
import { apiRequest } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useToast } from "./Toast.jsx";
import { useTranslation } from "../i18n/LanguageContext.jsx";

export default function ProtectedImage({ src, alt, className = "", style }) {
  const { token } = useAuth();
  const { showToast } = useToast();
  const { t } = useTranslation();
  const [blobUrl, setBlobUrl] = useState("");
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let current = true;
    let objectUrl = "";
    if (!src) return undefined;
    setBlobUrl("");
    setLoadError(false);
    apiRequest(src, { token })
      .then((response) => response.blob())
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (current) setBlobUrl(objectUrl);
      })
      .catch((error) => {
        if (current) {
          setLoadError(true);
          showToast(error.message || t("common.requestFailed"));
        }
      });
    return () => {
      current = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, token, showToast, t]);

  if (loadError) return <div className={`image-loading ${className}`} role="alert">{t("inspect.imageUnavailable")}</div>;
  return blobUrl ? <img src={blobUrl} alt={alt} className={className} style={style} /> : <div className={`image-loading ${className}`} role="status">{alt}</div>;
}
