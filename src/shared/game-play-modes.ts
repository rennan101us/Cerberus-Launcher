export interface GamePlayModes {
  singlePlayer: boolean;
  multiPlayer: boolean;
  onlineCoop: boolean;
  offlineCoop: boolean;
  pvpOnline: boolean;
  crossPlatform: boolean;
}

export interface SteamCategoryLike {
  id: number;
  description?: string;
}

export function extractPlayModesFromSteamCategories(
  categories?: SteamCategoryLike[] | null
): GamePlayModes {
  const result: GamePlayModes = {
    singlePlayer: false,
    multiPlayer: false,
    onlineCoop: false,
    offlineCoop: false,
    pvpOnline: false,
    crossPlatform: false,
  };

  if (!Array.isArray(categories)) return result;

  for (const cat of categories) {
    const id = Number(cat.id);
    const desc = (cat.description || "").toLowerCase();

    // Single-player (Steam id 2)
    if (
      id === 2 ||
      desc.includes("single-player") ||
      desc.includes("um jogador")
    ) {
      result.singlePlayer = true;
    }
    // Multi-player (Steam id 1)
    if (
      id === 1 ||
      desc.includes("multi-player") ||
      desc.includes("multijogador")
    ) {
      result.multiPlayer = true;
    }
    // Online Co-op (Steam id 38)
    if (
      id === 38 ||
      desc.includes("online co-op") ||
      desc.includes("cooperativo online")
    ) {
      result.onlineCoop = true;
      result.multiPlayer = true;
    }
    // Shared/Split Screen Co-op (Steam id 39, 24)
    if (
      id === 39 ||
      id === 24 ||
      desc.includes("split screen") ||
      desc.includes("ecrã dividido") ||
      desc.includes("cooperativo local")
    ) {
      result.offlineCoop = true;
      result.multiPlayer = true;
    }
    // Online PvP (Steam id 36)
    if (
      id === 36 ||
      desc.includes("online pvp") ||
      desc.includes("pvp online")
    ) {
      result.pvpOnline = true;
      result.multiPlayer = true;
    }
    // Cross-Platform (Steam id 27)
    if (
      id === 27 ||
      desc.includes("cross-platform") ||
      desc.includes("multiplataforma")
    ) {
      result.crossPlatform = true;
    }
    // Remote Play Together (Steam id 44)
    if (id === 44 || desc.includes("remote play together")) {
      result.multiPlayer = true;
      result.offlineCoop = true;
    }
    // LAN / Local Multi-Player (Steam id 47, 37)
    if (
      id === 47 ||
      id === 37 ||
      desc.includes("local multi-player") ||
      desc.includes("lan multi-player")
    ) {
      result.multiPlayer = true;
    }
    // LAN Co-op (Steam id 48)
    if (id === 48 || desc.includes("lan co-op")) {
      result.multiPlayer = true;
      result.offlineCoop = true;
    }
    // Generic PvP (Steam id 49)
    if (id === 49 || desc.includes("pvp")) {
      result.multiPlayer = true;
      result.pvpOnline = true;
    }
    // Generic Co-op (Steam id 9)
    if (id === 9) {
      result.multiPlayer = true;
      if (!result.onlineCoop && !result.offlineCoop) {
        result.onlineCoop = true;
      }
    }
  }

  return result;
}

export function hasMultiplayerMode(modes: GamePlayModes): boolean {
  return (
    modes.multiPlayer ||
    modes.onlineCoop ||
    modes.offlineCoop ||
    modes.pvpOnline
  );
}

export function isGameMultiplayer(
  shopDetails?: {
    categories?: SteamCategoryLike[] | null;
    genres?: { id?: string | number; name?: string }[] | null;
  } | null,
  game?: object | null
): boolean {
  if (shopDetails?.categories) {
    const modes = extractPlayModesFromSteamCategories(shopDetails.categories);
    if (hasMultiplayerMode(modes)) {
      return true;
    }
  }

  if (Array.isArray(shopDetails?.genres)) {
    for (const genre of shopDetails.genres) {
      const gName = (genre.name || "").toLowerCase();
      if (
        gName.includes("multiplayer") ||
        gName.includes("multi-player") ||
        gName.includes("multijogador") ||
        gName.includes("co-op") ||
        gName.includes("coop") ||
        gName.includes("mmo") ||
        gName.includes("massively multiplayer")
      ) {
        return true;
      }
    }
  }

  const rawGenres = (game as { genres?: unknown } | null | undefined)?.genres;
  if (Array.isArray(rawGenres)) {
    for (const g of rawGenres) {
      const gLower = String(g || "").toLowerCase();
      if (
        gLower.includes("multiplayer") ||
        gLower.includes("multi-player") ||
        gLower.includes("multijogador") ||
        gLower.includes("co-op") ||
        gLower.includes("coop") ||
        gLower.includes("mmo")
      ) {
        return true;
      }
    }
  }

  return false;
}

export function hasAnyPlayMode(modes: GamePlayModes): boolean {
  return (
    modes.singlePlayer ||
    modes.multiPlayer ||
    modes.onlineCoop ||
    modes.offlineCoop ||
    modes.pvpOnline ||
    modes.crossPlatform
  );
}
