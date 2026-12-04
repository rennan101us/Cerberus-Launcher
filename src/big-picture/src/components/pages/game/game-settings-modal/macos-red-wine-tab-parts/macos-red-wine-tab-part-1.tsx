import type { LibraryGame } from "@types";

export const GAME_MACOS_RED_WINE_PRIMARY_CONTROL_ID =
  "game-settings-macos-red-wine-primary-control";

export interface GameMacOsRedWineSettingsTabProps {
  game: LibraryGame;
}

export const ENV_PRESETS = [
  "MTL_HUD_ENABLED=1",
  "ROSETTA_ADVERTISE_AVX=1",
  "DXVK_HUD=fps",
  "WINEDEBUG=-all",
];

export function serializeEnvVars(env?: Record<string, string>): string {
  if (!env) return "";
  return Object.entries(env)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
}

export function parseEnvVars(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of text.split(/[\n]+/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    if (key) result[key] = val;
  }
  return result;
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
