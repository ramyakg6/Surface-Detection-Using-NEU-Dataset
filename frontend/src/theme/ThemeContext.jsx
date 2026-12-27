import { createContext, useContext, useEffect, useState } from "react";

export const PRESETS = [
  { id: "cobalt", name: "Cyber Blue", dot: "#0284c7" },
  { id: "amber", name: "Industrial Amber", dot: "#f59e0b" },
  { id: "emerald", name: "Laser Emerald", dot: "#10b981" },
  { id: "violet", name: "Deep Indigo", dot: "#6366f1" },
];

const ThemeContext = createContext({
  theme: "dark",
  preset: "cobalt",
  setPreset: () => {},
  toggleTheme: () => {},
  PRESETS: PRESETS,
});

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => localStorage.getItem("steelvision-theme-mode") || "dark");
  const [preset, setPreset] = useState(() => localStorage.getItem("steelvision-theme-preset") || "cobalt");

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "light") {
      root.classList.add("theme-light");
      root.setAttribute("data-theme-mode", "light");
    } else {
      root.classList.remove("theme-light");
      root.setAttribute("data-theme-mode", "dark");
    }
    root.setAttribute("data-theme-preset", preset);
    localStorage.setItem("steelvision-theme-mode", theme);
    localStorage.setItem("steelvision-theme-preset", preset);
  }, [theme, preset]);

  function toggleTheme() {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
  }

  return (
    <ThemeContext.Provider value={{ theme, preset, setPreset, toggleTheme, PRESETS }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
