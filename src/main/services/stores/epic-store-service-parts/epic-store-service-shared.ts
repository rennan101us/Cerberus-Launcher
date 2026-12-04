
export const EPIC_LAUNCHER_BASIC_AUTH =
  "Basic MzRhMDJjZjhmNDQxNGUyOWIxNTkyMTg3NmRhMzZmOWE6ZGFhZmJjY2M3Mzc3NDUwMzlkZmZlNTNkOTRmYzc2Y2Y=";

export const EPIC_OAUTH_TOKEN_URL =
  "https://account-public-service-prod.ol.epicgames.com/account/api/oauth/token";

export const EPIC_OAUTH_EXCHANGE_URL =
  "https://account-public-service-prod.ol.epicgames.com/account/api/oauth/exchange";

export interface LegendaryUserJson {
  account_id?: string;
  displayName?: string;
  access_token?: string;
  refresh_token?: string;
  expires_at?: string;
}

export interface LegendaryKeyImage {
  type?: string;
  url?: string;
}

export interface LegendaryGameItem {
  app_name?: string;
  app_title?: string;
  metadata?: {
    title?: string;
    description?: string;
    keyImages?: LegendaryKeyImage[];
    categories?: Array<{ path?: string }>;
    mainGameItem?: unknown;
  };
}

export interface LegendaryInstalledEntry {
  app_name?: string;
  executable?: string;
  install_path?: string;
  install_size?: number;
  title?: string;
}

export const pickKeyImage = (
  images: LegendaryKeyImage[] | undefined,
  preferredTypes: string[]
): string | null => {
  if (!Array.isArray(images)) return null;
  for (const preferred of preferredTypes) {
    const hit = images.find((img) => img?.type === preferred && img?.url);
    if (hit?.url) return hit.url;
  }
  return images.find((img) => img?.url)?.url ?? null;
};

export const isPlayableEpicItem = (item: LegendaryGameItem): boolean => {
  if (!item.app_name) return false;
  if (item.metadata?.mainGameItem) return false;
  const categories = item.metadata?.categories;
  if (Array.isArray(categories) && categories.length > 0) {
    const paths = categories.map((c) => c.path?.toLowerCase() ?? "");
    const hasGames = paths.some((p) => p === "games" || p.startsWith("games/"));
    const isEngineOnly = paths.some(
      (p) =>
        p === "ue" ||
        p === "engines" ||
        p === "plugins" ||
        p === "assets" ||
        p === "digitalextras"
    );
    if (isEngineOnly && !hasGames) return false;
  }
  return true;
};
