export interface ResolvedGameLanguageEnv {
  lang: string;
  steamLanguage: string;
}

export const FALLBACK_GAME_LANGUAGES: string[] = [
  "Portuguese - Brazil",
  "English",
  "Spanish - Spain",
  "Spanish - Latin America",
  "Japanese",
  "French",
  "German",
  "Italian",
  "Korean",
  "Simplified Chinese",
  "Russian",
];

/**
 * Parses Steam's supported_languages HTML string into a deduplicated list of clean language names.
 */
export const parseSupportedGameLanguages = (
  supportedLanguages?: string | null
): string[] => {
  if (!supportedLanguages) return [];
  const mainList = supportedLanguages.split(/<br\s*\/?>/i)[0] ?? "";
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of mainList.split(",")) {
    const cleaned = raw
      .replace(/<[^>]+>/g, "")
      .replace(/\*/g, "")
      .trim();
    if (!cleaned || seen.has(cleaned.toLowerCase())) continue;
    seen.add(cleaned.toLowerCase());
    result.push(cleaned);
  }

  return result;
};

const LANGUAGE_MAP: Array<{
  match: RegExp;
  lang: string;
  steamLanguage: string;
}> = [
  { match: /portuguese.*brazil|brazilian|pt[-_]?br/i, lang: "pt_BR.UTF-8", steamLanguage: "brazilian" },
  { match: /portuguese/i, lang: "pt_PT.UTF-8", steamLanguage: "portuguese" },
  { match: /english/i, lang: "en_US.UTF-8", steamLanguage: "english" },
  { match: /spanish.*latin|latam/i, lang: "es_419.UTF-8", steamLanguage: "latam" },
  { match: /spanish/i, lang: "es_ES.UTF-8", steamLanguage: "spanish" },
  { match: /japanese/i, lang: "ja_JP.UTF-8", steamLanguage: "japanese" },
  { match: /french/i, lang: "fr_FR.UTF-8", steamLanguage: "french" },
  { match: /german/i, lang: "de_DE.UTF-8", steamLanguage: "german" },
  { match: /italian/i, lang: "it_IT.UTF-8", steamLanguage: "italian" },
  { match: /korean/i, lang: "ko_KR.UTF-8", steamLanguage: "koreana" },
  { match: /simplified chinese|schinese/i, lang: "zh_CN.UTF-8", steamLanguage: "schinese" },
  { match: /traditional chinese|tchinese/i, lang: "zh_TW.UTF-8", steamLanguage: "tchinese" },
  { match: /russian/i, lang: "ru_RU.UTF-8", steamLanguage: "russian" },
  { match: /polish/i, lang: "pl_PL.UTF-8", steamLanguage: "polish" },
  { match: /turkish/i, lang: "tr_TR.UTF-8", steamLanguage: "turkish" },
  { match: /arabic/i, lang: "ar_SA.UTF-8", steamLanguage: "arabic" },
];

export const resolveGameLanguageEnv = (
  preferredLanguage?: string | null
): ResolvedGameLanguageEnv | null => {
  if (!preferredLanguage || !preferredLanguage.trim()) return null;
  const trimmed = preferredLanguage.trim();
  for (const entry of LANGUAGE_MAP) {
    if (entry.match.test(trimmed)) {
      return { lang: entry.lang, steamLanguage: entry.steamLanguage };
    }
  }
  return {
    lang: "en_US.UTF-8",
    steamLanguage: trimmed.toLowerCase().replace(/\s+/g, ""),
  };
};
