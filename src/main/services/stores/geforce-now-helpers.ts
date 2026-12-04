export const GFN_PLAY_URL = "https://play.geforcenow.com/";

export interface GeForceNowCatalogItem {
  id: number | string;
  title: string;
  steamUrl?: string;
  store?: string;
  publisher?: string;
  genres?: string[];
  status?: string;
  isFullyOptimized?: boolean;
}

export function extractSteamAppIdFromUrl(steamUrl?: string): string | null {
  if (!steamUrl) return null;
  const match = steamUrl.match(/store\.steampowered\.com\/app\/(\d+)/i);
  return match?.[1] ?? null;
}

export function buildGeForceNowLaunchUrl(objectId: string): string {
  const cleanId = String(objectId || "").trim();
  if (!cleanId) return GFN_PLAY_URL;
  return `https://play.geforcenow.com/games?game-id=${encodeURIComponent(cleanId)}&lang=en_US`;
}

export function isRealNvidiaAuthCookie(name: string, domain = ""): boolean {
  const lowerName = name.toLowerCase();
  const lowerDomain = domain.toLowerCase();
  const isNvidiaDomain =
    lowerDomain.includes("nvidia.com") ||
    lowerDomain.includes("geforcenow.com") ||
    lowerDomain.includes("nvidiagrid.net");

  if (!isNvidiaDomain) return false;

  return (
    lowerName.includes("auth") ||
    lowerName.includes("token") ||
    lowerName.includes("session") ||
    lowerName.includes("starfleet") ||
    lowerName.includes("sso") ||
    lowerName === "nv_sid" ||
    lowerName === "gfn_session" ||
    lowerName.startsWith("oidc")
  );
}
