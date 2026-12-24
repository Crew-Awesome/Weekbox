import languages from "./languages.json";

export type LocaleCode =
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

const languageByCode = new Map<string, LocaleCode>(
  languages.map(({ code }) => [code.toLowerCase(), code as LocaleCode]),
);

export function normalizeLocaleCode(value: string | null | undefined): LocaleCode | null {
  if (!value) return null;
  const normalized = value.replace(/_/g, "-").toLowerCase();
  const exact = languageByCode.get(normalized);
  if (exact) return exact;

  if (normalized.startsWith("zh-")) {
    const parts = normalized.split("-").slice(1);
    if (parts.includes("hant")) {
      return "zh-TW";
    }
    if (parts.includes("hans")) return "zh";
    if (["tw", "hk", "mo"].some((region) => parts.includes(region))) return "zh-TW";
    return "zh";
  }

  const base = normalized.split("-")[0];
  if (base === "pt") return normalized.split("-").includes("br") ? "pt-BR" : "pt";
  return languageByCode.get(base) ?? null;
}
