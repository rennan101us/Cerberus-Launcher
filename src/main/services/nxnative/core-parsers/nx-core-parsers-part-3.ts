import { TITLE_STOP_WORDS } from "./nx-core-parsers-part-2.js";

export const DISTINCTIVE_SEQUEL_TOKENS = new Set([
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "ii",
  "iii",
  "iv",
  "v",
  "vi",
  "vii",
  "viii",
  "ix",
  "x",
  "xi",
  "xii",
  "za",
  "z",
  "hd",
  "dx",
  "reimagined",
  "pokopia",
  "arceus",
  "scarlet",
  "violet",
  "sword",
  "shield",
  "ocarina",
  "awakening",
  "skyward",
  "breath",
  "tears",
  "echoes",
  "legends",
]);

export function stripTitleNoise(raw: string): string {
  return raw
    .replace(/\.(nsp|nsz|nzs|xci|xcz|nup|nca|app|ipa|apk|zip|7z|rar)$/i, "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/™|®|©/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function tokenizeSwitchTitle(raw: string): string[] {
  const cleaned = stripTitleNoise(raw)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!cleaned) return [];
  const rawTokens = cleaned.split(/\s+/).filter(Boolean);
  const filtered = rawTokens.filter(
    (tok) => !TITLE_STOP_WORDS.has(tok) || tok === "hd"
  );
  return filtered.length > 0 ? filtered : rawTokens;
}

export function scoreSwitchTitleMatch(
  query: string,
  candidate: string
): number {
  const qFolded = stripTitleNoise(query).replace(/[^a-z0-9]/g, "");
  const cFolded = stripTitleNoise(candidate).replace(/[^a-z0-9]/g, "");
  if (!qFolded || !cFolded) return 0;
  if (qFolded === cFolded) return 1.0;

  const qTokens = tokenizeSwitchTitle(query);
  const cTokens = tokenizeSwitchTitle(candidate);
  if (qTokens.length === 0 || cTokens.length === 0) return 0;

  const qSet = new Set(qTokens);
  const cSet = new Set(cTokens);

  // Reject mismatches on distinctive sequel numbers/subtitles (e.g. "ocarina" vs "breath", "2" vs none, "za" vs "pokopia")
  for (const tok of qSet) {
    if (
      (DISTINCTIVE_SEQUEL_TOKENS.has(tok) || /^\d+$/.test(tok)) &&
      !cSet.has(tok)
    ) {
      return 0;
    }
  }
  for (const tok of cSet) {
    if (
      (DISTINCTIVE_SEQUEL_TOKENS.has(tok) || /^\d+$/.test(tok)) &&
      !qSet.has(tok)
    ) {
      return 0;
    }
  }

  let overlap = 0;
  for (const tok of qSet) {
    if (cSet.has(tok)) overlap++;
  }
  if (overlap === 0) return 0;

  const minLen = Math.min(qSet.size, cSet.size);
  if (minLen >= 2 && overlap < 2) return 0;

  const dice = (2 * overlap) / (qSet.size + cSet.size);
  const coverage = overlap / Math.max(qSet.size, cSet.size);
  return Math.min(0.99, dice * 0.65 + coverage * 0.35);
}

export function getSwitchPortButtonState(params: {
  isSwitchGame: boolean;
  hasMacPort: boolean;
  hasIosPort: boolean;
}): {
  showPlay: boolean;
  showPrimaryPort: boolean;
  showSecondaryPort: boolean;
} {
  if (!params.isSwitchGame) {
    return {
      showPlay: false,
      showPrimaryPort: false,
      showSecondaryPort: false,
    };
  }
  if (!params.hasMacPort) {
    return {
      showPlay: false,
      showPrimaryPort: true,
      showSecondaryPort: false,
    };
  }
  return {
    showPlay: true,
    showPrimaryPort: false,
    showSecondaryPort: !params.hasIosPort,
  };
}

export function decodeHtmlEntitiesText(raw: string): string {
  return raw
    .replace(/&#0*39;/g, "'")
    .replace(/&#x0*27;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&rsquo;/gi, "'")
    .replace(/&lsquo;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&ndash;/gi, "-")
    .replace(/&mdash;/gi, "-")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0
        ? String.fromCodePoint(code)
        : " ";
    });
}

export function cleanPortalCardTitle(raw: string): string {
  const decoded = decodeHtmlEntitiesText(raw)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (
    !decoded ||
    /^(download(\s+now)?|read\s+more|view(\s+game)?)$/i.test(decoded)
  ) {
    return "";
  }
  return decoded
    .replace(
      /^(?:Final\s+Release|Early\s+Access|Pre-Release|Demo|Beta|Alpha|Full\s+Game|Updated)\s+/i,
      ""
    )
    .replace(
      /\s+(?:19|20)\d{2}(?:\s*[•·|-]\s*[\d.,]+\s*(?:MB|GB|KB|TB))?$/i,
      ""
    )
    .replace(/\s*[•·|-]\s*[\d.,]+\s*(?:MB|GB|KB|TB)$/i, "")
    .replace(
      /\s+(?:Nintendo\s+Switch(?:\s+2)?\s+)?(?:NSP|XCI|NSZ|NUP|ROM|ROMs)(?:\s+Download)?$/i,
      ""
    )
    .trim();
}
