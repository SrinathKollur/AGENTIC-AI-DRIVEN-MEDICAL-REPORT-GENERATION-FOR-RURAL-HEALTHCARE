import { createContext, useContext, useState, useEffect } from "react";
import en from "./en.json";
import hi from "./hi.json";

const LanguageContext = createContext();

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState(() => {
    const saved = localStorage.getItem("rural_med_lang");
    return saved === "hi" ? "hi" : "en";
  });

  useEffect(() => {
    localStorage.setItem("rural_med_lang", language);
    document.documentElement.lang = language;
  }, [language]);

  const t = language === "hi" ? hi : en;

  const toggleLanguage = () => setLanguage((prev) => (prev === "en" ? "hi" : "en"));

  return (
    <LanguageContext.Provider value={{ language, setLanguage, toggleLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
