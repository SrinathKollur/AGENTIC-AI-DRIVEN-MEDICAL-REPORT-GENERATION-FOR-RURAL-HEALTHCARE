export const SUPPORTED_LANGUAGES = [
  { code: "en", name: "English", nativeName: "English", region: "Global", ttsLang: "en-IN" },
  { code: "hi", name: "Hindi", nativeName: "हिन्दी", region: "North", ttsLang: "hi-IN" },
  { code: "pa", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", region: "North", ttsLang: "pa-IN" },
  { code: "bn", name: "Bengali", nativeName: "বাংলা", region: "East", ttsLang: "bn-IN" },
  { code: "or", name: "Odia", nativeName: "ଓଡ଼ିଆ", region: "East", ttsLang: "or-IN" },
  { code: "mr", name: "Marathi", nativeName: "मराठी", region: "West", ttsLang: "mr-IN" },
  { code: "gu", name: "Gujarati", nativeName: "ગુજરાતી", region: "West", ttsLang: "gu-IN" },
  { code: "te", name: "Telugu", nativeName: "తెలుగు", region: "South", ttsLang: "te-IN" },
  { code: "kn", name: "Kannada", nativeName: "ಕನ್ನಡ", region: "South", ttsLang: "kn-IN" },
  { code: "ta", name: "Tamil", nativeName: "தமிழ்", region: "South", ttsLang: "ta-IN" },
  { code: "ml", name: "Malayalam", nativeName: "മലയാളം", region: "South", ttsLang: "ml-IN" },
  { code: "tcy", name: "Tulu", nativeName: "ತುಳು", region: "South", ttsLang: "kn-IN" },
];

export const SUPPORTED_LANG_CODES = SUPPORTED_LANGUAGES.map((l) => l.code);

export function getLanguageMeta(code) {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code) || SUPPORTED_LANGUAGES[0];
}
