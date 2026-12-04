import type { GameShop } from "./index";

export type GameModSource = "gamebanana" | "modrinth";

export interface GameModItem {
  id: string;
  source: GameModSource;
  name: string;
  author: string;
  summary: string;
  thumbnailUrl?: string | null;
  pageUrl: string;
  downloadUrl?: string | null;
  fileName?: string | null;
  fileSizeBytes?: number | null;
  version?: string | null;
  category?: string | null;
  downloadsCount?: number | null;
  installed: boolean;
  enabled: boolean;
  installPath?: string | null;
}

export interface GameModActionResult {
  ok: boolean;
  mod?: GameModItem;
  error?: string;
}

export interface GameModsSearchResult {
  shop: GameShop;
  objectId: string;
  mods: GameModItem[];
  installRoot: string | null;
}
