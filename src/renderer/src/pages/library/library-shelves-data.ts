export interface LibraryShelfGame {
  id: string;
  shop: string;
  title: string;
  favorite?: boolean;
  hasActiveSteamImport?: boolean;
  hasActiveEpicImport?: boolean;
  source?: string;
  executablePath?: string | null;
  switchPortedAppPath?: string | null;
  macOSCompatibility?: unknown;
  lastTimePlayed?: Date | string | null;
  playTimeInMilliseconds?: number | null;
}

export type LibraryShelfId =
  | "recently_played"
  | "favorites"
  | "mac_native"
  | "switch1"
  | "switch2"
  | "steam"
  | "epic"
  | "gog"
  | "xbox"
  | "luna"
  | "geforce_now"
  | "other";

export const DEFAULT_LIBRARY_SHELVES_ORDER: readonly LibraryShelfId[] = [
  "recently_played",
  "favorites",
  "mac_native",
  "switch1",
  "switch2",
  "steam",
  "epic",
  "gog",
  "xbox",
  "luna",
  "geforce_now",
  "other",
];

export interface LibraryShelfDefinition {
  id: LibraryShelfId;
  labelKey: string;
  defaultLabel: string;
  matches: (game: LibraryShelfGame) => boolean;
}

export const SHELF_DEFINITIONS: Record<LibraryShelfId, LibraryShelfDefinition> =
  {
    recently_played: {
      id: "recently_played",
      labelKey: "shelf_recently_played",
      defaultLabel: "Jogados Recentemente",
      matches: (game) => {
        if (game.lastTimePlayed) return true;
        if (
          typeof game.playTimeInMilliseconds === "number" &&
          game.playTimeInMilliseconds > 0
        ) {
          return true;
        }
        return false;
      },
    },
    favorites: {
      id: "favorites",
      labelKey: "shelf_favorites",
      defaultLabel: "Favoritos",
      matches: (game) => Boolean(game.favorite),
    },
    mac_native: {
      id: "mac_native",
      labelKey: "shelf_mac_native",
      defaultLabel: "Mac Native",
      matches: (game) => {
        if (
          game.shop === "switch1" ||
          game.shop === "switch2" ||
          Boolean(game.switchPortedAppPath)
        ) {
          return false;
        }

        if (game.shop === "mac_native") return true;

        if (
          game.executablePath &&
          game.executablePath.toLowerCase().endsWith(".app")
        ) {
          const lower = game.executablePath.toLowerCase();
          const titleLower = game.title.toLowerCase();
          const nonGameTools = [
            "crossover",
            "wine",
            "terminal",
            "xcode",
            "finder",
            "safari",
            "calculator",
            "notes",
            "system settings",
            "app store",
            "textedit",
            "preview",
            "automator",
            "activity monitor",
            "disk utility",
            "keychain access",
            "migration assistant",
            "installer",
            "uninstaller",
            "cerberus",
            "steam",
            "discord",
            "obsidian",
            "vscode",
            "visual studio",
            "docker",
            "iterm",
            "alacritty",
            "kitty",
            "slack",
            "telegram",
            "whatsapp",
          ];
          if (
            nonGameTools.some(
              (t) => lower.includes(t) || titleLower.includes(t)
            )
          ) {
            return false;
          }
          return true;
        }
        return false;
      },
    },
    switch1: {
      id: "switch1",
      labelKey: "shelf_switch1",
      defaultLabel: "Nintendo Switch 1",
      matches: (game) => game.shop === "switch1",
    },
    switch2: {
      id: "switch2",
      labelKey: "shelf_switch2",
      defaultLabel: "Nintendo Switch 2",
      matches: (game) => game.shop === "switch2",
    },
    steam: {
      id: "steam",
      labelKey: "shelf_steam",
      defaultLabel: "Steam",
      matches: (game) =>
        game.shop === "steam" ||
        Boolean(game.hasActiveSteamImport) ||
        Boolean(game.source === "steam"),
    },
    epic: {
      id: "epic",
      labelKey: "shelf_epic",
      defaultLabel: "Epic Games",
      matches: (game) =>
        game.shop === "epic" ||
        Boolean(game.hasActiveEpicImport) ||
        Boolean(game.source === "epic"),
    },
    gog: {
      id: "gog",
      labelKey: "shelf_gog",
      defaultLabel: "GOG Galaxy",
      matches: (game) => game.shop === "gog" || Boolean(game.source === "gog"),
    },
    xbox: {
      id: "xbox",
      labelKey: "shelf_xbox",
      defaultLabel: "Xbox Cloud Gaming",
      matches: (game) => game.shop === "xbox" || Boolean(game.source === "xbox"),
    },
    luna: {
      id: "luna",
      labelKey: "shelf_luna",
      defaultLabel: "Amazon Luna",
      matches: (game) => game.shop === "luna" || Boolean(game.source === "luna"),
    },
    geforce_now: {
      id: "geforce_now",
      labelKey: "shelf_geforce_now",
      defaultLabel: "NVIDIA GeForce NOW",
      matches: (game) =>
        game.shop === "geforce_now" || Boolean(game.source === "geforce_now"),
    },
    other: {
      id: "other",
      labelKey: "shelf_other",
      defaultLabel: "Outros jogos",
      matches: (game) =>
        !Object.values(SHELF_DEFINITIONS).some(
          ({ id, matches }) => id !== "other" && matches(game)
        ),
    },
  };

const STORAGE_KEY_ORDER = "cerberus_library_shelves_order";
const STORAGE_KEY_HIDDEN = "cerberus_library_shelves_hidden";

export function getStoredShelvesOrder(): LibraryShelfId[] {
  if (typeof localStorage === "undefined") {
    return [...DEFAULT_LIBRARY_SHELVES_ORDER];
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ORDER);
    if (!raw) return [...DEFAULT_LIBRARY_SHELVES_ORDER];
    const parsed = JSON.parse(raw) as LibraryShelfId[];
    if (!Array.isArray(parsed)) return [...DEFAULT_LIBRARY_SHELVES_ORDER];
    const valid = parsed.filter((id) => id in SHELF_DEFINITIONS);
    for (const defId of DEFAULT_LIBRARY_SHELVES_ORDER) {
      if (!valid.includes(defId)) valid.push(defId);
    }
    return valid;
  } catch {
    return [...DEFAULT_LIBRARY_SHELVES_ORDER];
  }
}

export function saveStoredShelvesOrder(order: LibraryShelfId[]): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY_ORDER, JSON.stringify(order));
  } catch {
    // ignore
  }
}

export function getStoredShelvesHidden(): LibraryShelfId[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HIDDEN);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LibraryShelfId[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id) => id in SHELF_DEFINITIONS);
  } catch {
    return [];
  }
}

export function saveStoredShelvesHidden(hidden: LibraryShelfId[]): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY_HIDDEN, JSON.stringify(hidden));
  } catch {
    // ignore
  }
}

export interface ComputedShelf<T = LibraryShelfGame> {
  id: LibraryShelfId;
  label: string;
  games: T[];
}

export function buildLibraryShelves<T extends LibraryShelfGame>(
  games: T[],
  order?: LibraryShelfId[],
  hidden?: LibraryShelfId[]
): ComputedShelf<T>[] {
  const effectiveOrder = order ?? getStoredShelvesOrder();
  const effectiveHidden = hidden ?? getStoredShelvesHidden();
  const hiddenSet = new Set(effectiveHidden);
  const shelves: ComputedShelf<T>[] = [];

  for (const shelfId of effectiveOrder) {
    if (hiddenSet.has(shelfId)) continue;
    const def = SHELF_DEFINITIONS[shelfId];
    if (!def) continue;

    let matchedGames = games.filter(def.matches);
    if (shelfId === "recently_played") {
      matchedGames = [...matchedGames].sort((a, b) => {
        const timeA = a.lastTimePlayed
          ? new Date(a.lastTimePlayed).getTime()
          : 0;
        const timeB = b.lastTimePlayed
          ? new Date(b.lastTimePlayed).getTime()
          : 0;
        if (timeA !== timeB) return timeB - timeA;
        return (
          (b.playTimeInMilliseconds ?? 0) - (a.playTimeInMilliseconds ?? 0)
        );
      });
    }

    if (matchedGames.length > 0) {
      shelves.push({
        id: shelfId,
        label: def.defaultLabel,
        games: matchedGames,
      });
    }
  }

  return shelves;
}
