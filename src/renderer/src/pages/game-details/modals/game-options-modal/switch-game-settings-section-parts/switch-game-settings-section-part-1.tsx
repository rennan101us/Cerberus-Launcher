import type { Game } from "@types";

export interface SwitchGameSettingsSectionProps {
  game: Game;
  onOpenPortModal?: () => void;
  onUpdateGame?: () => void | Promise<void>;
}

export const LANGUAGE_LABELS: Record<string, string> = {
  "pt-BR": "🇧🇷 Português (Brasil)",
  pt: "🇵🇹 Português",
  "en-US": "🇺🇸 American English",
  "en-GB": "🇬🇧 British English",
  "es-419": "🇲🇽 Español (LatAm)",
  es: "🇪🇸 Español",
  fr: "🇫🇷 Français",
  "fr-CA": "🇨🇦 Français (Canada)",
  de: "🇩🇪 Deutsch",
  it: "🇮🇹 Italiano",
  nl: "🇳🇱 Nederlands",
  ru: "🇷🇺 Русский",
  ja: "🇯🇵 日本語",
  ko: "🇰🇷 한국어",
  "zh-Hans": "🇨🇳 简体中文",
  "zh-Hant": "🇹🇼 繁體中文",
};
