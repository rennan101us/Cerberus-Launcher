import type { LibraryGame } from "@types";

export interface MacOsCrossOverSectionProps {
  game: LibraryGame;
  onUpdateGame?: () => void;
}

export const DEFAULT_BOTTLE_NAME = "Cerberus Bottle";

export const LEGACY_BOTTLE_NAMES = new Set(["Head Bottle", "Steam", "HydraGames"]);

export function normalizeBottleName(name?: string | null): string {
  const trimmed = name?.trim();
  if (!trimmed || LEGACY_BOTTLE_NAMES.has(trimmed)) {
    return DEFAULT_BOTTLE_NAME;
  }
  return trimmed;
}
