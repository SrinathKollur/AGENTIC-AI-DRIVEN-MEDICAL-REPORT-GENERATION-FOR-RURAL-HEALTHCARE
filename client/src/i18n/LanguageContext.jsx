import { createContext, useContext, useState, useEffect } from "react";
import { SUPPORTED_LANG_CODES, getLanguageMeta } from "./languages";
import { getTranslations } from "./translations";

const LanguageContext = createContext();

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(() => {
    const saved = localStorage.getItem("rural_med_lang");
    return SUPPORTED_LANG_CODES.includes(saved) ? saved : "en";
  });

  useEffect(() => {
    localStorage.setItem("rural_med_lang", language);
    document.documentElement.lang = language === "tcy" ? "kn" : language;
  }, [language]);

  const setLanguage = (code) => {
    if (SUPPORTED_LANG_CODES.includes(code)) {
      setLanguageState(code);
    }
  };

  const t = getTranslations(language);
  const languageMeta = getLanguageMeta(language);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, languageMeta, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
