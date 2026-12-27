import { createContext, useContext, useMemo, useState } from "react";
import en from "./en.json";
import hi from "./hi.json";
import kn from "./kn.json";

const dictionaries = { en, hi, kn };
const LanguageContext = createContext(null);

function getValue(dictionary, key) {
  return key.split(".").reduce((value, part) => value?.[part], dictionary);
}

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState(() => localStorage.getItem("steel-inspection-language") || "en");
  const changeLanguage = (nextLanguage) => {
    localStorage.setItem("steel-inspection-language", nextLanguage);
    setLanguage(nextLanguage);
  };
  const t = (key) => getValue(dictionaries[language], key) ?? getValue(en, key) ?? key;
  const value = useMemo(() => ({ language, setLanguage: changeLanguage, t }), [language]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useTranslation() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useTranslation must be used inside LanguageProvider.");
  return context;
}
