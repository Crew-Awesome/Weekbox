import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import languages from "shared/locales/languages.json";
import { normalizeLocaleCode } from "shared/locales/normalize";
import en from "./locales/en/translation.json";
import es from "./locales/es/translation.json";
import ptBR from "./locales/pt-BR/translation.json";
import fr from "./locales/fr/translation.json";
import de from "./locales/de/translation.json";
import id from "./locales/id/translation.json";
import it from "./locales/it/translation.json";
import pl from "./locales/pl/translation.json";
import pt from "./locales/pt/translation.json";
import ru from "./locales/ru/translation.json";
import tr from "./locales/tr/translation.json";
import zh from "./locales/zh/translation.json";
import zhTW from "./locales/zh-TW/translation.json";

export const SUPPORTED_LANGUAGES = languages;
export type SupportedLanguage =
  | "de"
  | "en"
  | "es"
  | "fr"
  | "id"
  | "it"
  | "pl"
  | "pt"
  | "pt-BR"
  | "ru"
  | "tr"
  | "zh"
  | "zh-TW";
export const LANGUAGE_STORAGE_KEY = "weekbox.language";

export function normalizeLanguage(
  value: string | null | undefined,
): SupportedLanguage | null {
  return normalizeLocaleCode(value);
}

function initialLanguage(): SupportedLanguage {
  if (typeof window !== "undefined") {
    for (const key of [
      LANGUAGE_STORAGE_KEY,
      "weekbox-language",
      "wb_installer_language",
    ]) {
      try {
        const saved = normalizeLanguage(window.localStorage.getItem(key));
        if (saved) return saved;
      } catch {}
    }
    return (
      normalizeLanguage(
        window.navigator.languages?.[0] ?? window.navigator.language,
      ) ?? "en"
    );
  }
  return "en";
}

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    es: { translation: es },
    "pt-BR": { translation: ptBR },
    fr: { translation: fr },
    de: { translation: de },
    id: { translation: id },
    it: { translation: it },
    pl: { translation: pl },
    pt: { translation: pt },
    ru: { translation: ru },
    tr: { translation: tr },
    zh: { translation: zh },
    "zh-TW": { translation: zhTW },
  },
  lng: initialLanguage(),
  fallbackLng: "en",
  supportedLngs: languages.map((language) => language.code),
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

i18n.on("languageChanged", (language) => {
  if (typeof document !== "undefined") document.documentElement.lang = language;
});

export async function setAppLanguage(
  language: SupportedLanguage,
): Promise<void> {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {}
  }
  await i18n.changeLanguage(language);
}

export function formatLocalizedDate(
  value: Date | number,
  options?: Intl.DateTimeFormatOptions,
): string {
  const language = i18n.resolvedLanguage ?? "en";
  return new Intl.DateTimeFormat(language, options).format(value);
}

export function formatLocalizedNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
): string {
  const language = i18n.resolvedLanguage ?? "en";
  return new Intl.NumberFormat(language, options).format(value);
}

export default i18n;
