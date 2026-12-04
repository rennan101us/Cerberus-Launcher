import type { LibraryGame } from "@types";
import { formatRelativeDate } from "../../../../../helpers";

export interface LibraryHeroProps {
  lastPlayedGames: LibraryGame[];
  onPrimaryAction?: (game: LibraryGame) => void;
  onOpenSettings?: (game: LibraryGame) => void;
  onToggleFavorite?: (game: LibraryGame) => Promise<void> | void;
  favoriteLoadingGameId?: string | null;
  onToggleBacklog?: (game: LibraryGame) => Promise<void> | void;
  backlogLoadingGameId?: string | null;
}

export const FEATURED_GAME_INTERVAL = 60000;

export function getLastPlayedLabel(
  lastTimePlayed: Date | string | null | undefined,
  language: string,
  t: (key: string, options?: Record<string, unknown>) => string
) {
  const relativeDate = formatRelativeDate(lastTimePlayed, {
    locale: language,
    fallback: t("recently_played_fallback", { ns: "big_picture" }),
  });

  return t("last_time_played", { period: relativeDate });
}
