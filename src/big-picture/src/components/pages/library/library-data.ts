import type { LibraryGame } from "@types";
import { getDisplayedPlayTimeInMilliseconds } from "@shared";

export const BUILTIN_LIBRARY_TABS = [
  "all",
  "favorites",
  "backlog",
  "windows",
  "mac",
  "switch1",
  "switch2",
  "xbox",
  "luna",
  "geforce_now",
  "gog",
  "classics",
] as const;
export type BuiltinLibraryTab = (typeof BUILTIN_LIBRARY_TABS)[number];

export function isBuiltinLibraryTab(value: string): value is BuiltinLibraryTab {
  return (BUILTIN_LIBRARY_TABS as readonly string[]).includes(value);
}

/** Built-ins or `/profile/games/collections` id — discriminate with `isBuiltinLibraryTab` */
export type LibraryFilterTab = string;
export type LibraryViewMode = "grid" | "list" | "shelves";
export type LibrarySortOption =
  | "last_played"
  | "playtime"
  | "title_asc"
  | "title_desc"
  | "added_desc"
  | "added_asc";
export type LibrarySecondaryFilter =
  | "all_games"
  | "installed"
  | "not_installed"
  | "never_played"
  | "shop_steam"
  | "shop_epic"
  | "shop_gog"
  | "shop_launchbox"
  | "shop_switch1"
  | "shop_switch2"
  | "shop_mac_native"
  | "shop_luna"
  | "shop_geforce_now"
  | "shop_custom";

export const LIBRARY_VIEW_MODE_STORAGE_KEY =
  "hydra:big-picture:library-view-mode";
export const LIBRARY_SORT_BY_STORAGE_KEY = "hydra:big-picture:library-sort-by";
export const LIBRARY_SECONDARY_FILTER_STORAGE_KEY =
  "hydra:big-picture:library-filter-by";
export const LIBRARY_TAB_STORAGE_KEY = "hydra:big-picture:library-tab";

export interface LibraryFilterCounts {
  all: number;
  favorites: number;
  backlog: number;
  windows: number;
  mac: number;
  switch1: number;
  switch2: number;
  xbox: number;
  luna: number;
  geforce_now: number;
  gog: number;
  classics: number;
}

export const LAST_PLAYED_GAMES_COUNT = 3;
const TITLE_COMPARE_OPTIONS = { sensitivity: "base" } as const;

function compareTitles(a: LibraryGame, b: LibraryGame) {
  return a.title.localeCompare(b.title, undefined, TITLE_COMPARE_OPTIONS);
}

function getDateTimestamp(value?: Date | string | null) {
  if (!value) return null;

  const timestamp = new Date(value).getTime();

  return Number.isNaN(timestamp) ? null : timestamp;
}

export function sortByLastPlayed(a: LibraryGame, b: LibraryGame) {
  const aLastPlayed = getDateTimestamp(a.lastTimePlayed);
  const bLastPlayed = getDateTimestamp(b.lastTimePlayed);

  if (aLastPlayed !== null && bLastPlayed !== null) {
    const lastPlayedDifference = bLastPlayed - aLastPlayed;
    if (lastPlayedDifference !== 0) return lastPlayedDifference;
  }

  if (aLastPlayed !== null) return -1;
  if (bLastPlayed !== null) return 1;

  return compareTitles(a, b);
}

export function isCompletedGame(game: LibraryGame) {
  const achievementCount = game.achievementCount ?? 0;

  return (
    achievementCount > 0 &&
    (game.unlockedAchievementCount ?? 0) >= achievementCount
  );
}

export function getGameCollectionIds(game: LibraryGame): string[] {
  if (Array.isArray(game.collectionIds)) {
    return game.collectionIds;
  }

  const legacyCollectionId = (game as { collectionId?: string | null })
    .collectionId;

  return legacyCollectionId ? [legacyCollectionId] : [];
}

export function countGamesInCollection(
  library: LibraryGame[],
  collectionId: string
) {
  return library.filter((game) =>
    getGameCollectionIds(game).includes(collectionId)
  ).length;
}

export function matchesSearchQuery(game: LibraryGame, searchQuery: string) {
  const normalizedQuery = searchQuery.trim().toLowerCase();
  if (!normalizedQuery) return true;

  const titleLower = game.title.toLowerCase();
  let queryIndex = 0;

  for (
    let titleIndex = 0;
    titleIndex < titleLower.length && queryIndex < normalizedQuery.length;
    titleIndex++
  ) {
    if (titleLower[titleIndex] === normalizedQuery[queryIndex]) queryIndex++;
  }

  return queryIndex === normalizedQuery.length;
}

export function filterLibraryByTab(
  library: LibraryGame[],
  selectedTab: LibraryFilterTab
) {
  if (selectedTab === "all") return library;
  if (selectedTab === "favorites") return library.filter((game) => game.favorite);
  if (selectedTab === "backlog") return library.filter((game) => game.backlog);
  if (selectedTab === "windows") {
    return library.filter(
      (game) =>
        game.shop === "steam" || game.shop === "epic" || game.shop === "custom"
    );
  }
  if (selectedTab === "mac") return library.filter((game) => game.shop === "mac_native");
  if (selectedTab === "switch1") return library.filter((game) => game.shop === "switch1");
  if (selectedTab === "switch2") return library.filter((game) => game.shop === "switch2");
  if (selectedTab === "xbox") return library.filter((game) => game.shop === "xbox");
  if (selectedTab === "luna") return library.filter((game) => game.shop === "luna");
  if (selectedTab === "geforce_now") {
    return library.filter((game) => game.shop === "geforce_now");
  }
  if (selectedTab === "gog") return library.filter((game) => game.shop === "gog");
  if (selectedTab === "classics") return library.filter((game) => game.shop === "launchbox");

  return library.filter((game) =>
    getGameCollectionIds(game).includes(selectedTab)
  );
}

export function getLibraryFilterCounts(
  library: LibraryGame[]
): LibraryFilterCounts {
  return {
    all: library.length,
    favorites: library.filter((game) => game.favorite).length,
    backlog: library.filter((game) => game.backlog).length,
    windows: library.filter(
      (game) =>
        game.shop === "steam" || game.shop === "epic" || game.shop === "custom"
    ).length,
    mac: library.filter((game) => game.shop === "mac_native").length,
    switch1: library.filter((game) => game.shop === "switch1").length,
    switch2: library.filter((game) => game.shop === "switch2").length,
    xbox: library.filter((game) => game.shop === "xbox").length,
    luna: library.filter((game) => game.shop === "luna").length,
    geforce_now: library.filter((game) => game.shop === "geforce_now").length,
    gog: library.filter((game) => game.shop === "gog").length,
    classics: library.filter((game) => game.shop === "launchbox").length,
  };
}

export function getLastPlayedGames(library: LibraryGame[]) {
  return library
    .filter((game) => game.lastTimePlayed != null)
    .slice(0, LAST_PLAYED_GAMES_COUNT);
}

export function isLibraryGamePlayable(game: LibraryGame) {
  if (
    game.shop === "xbox" ||
    game.shop === "luna" ||
    game.shop === "geforce_now"
  ) {
    return true;
  }

  if (game.shop === "launchbox") {
    return (game.discs?.length ?? 0) > 0;
  }

  if (game.shop === "switch1" || game.shop === "switch2") {
    return Boolean(
      game.switchPortedAppPath || game.executablePath || game.switchRomPath
    );
  }

  return Boolean(game.executablePath || game.switchPortedAppPath);
}

export function filterLibraryBySecondaryFilter(
  library: LibraryGame[],
  selectedFilter: LibrarySecondaryFilter
) {
  if (selectedFilter === "installed") {
    return library.filter(isLibraryGamePlayable);
  }

  if (selectedFilter === "not_installed") {
    return library.filter((game) => !isLibraryGamePlayable(game));
  }

  if (selectedFilter === "never_played") {
    return library.filter(
      (game) => getDisplayedPlayTimeInMilliseconds(game) <= 0
    );
  }

  if (selectedFilter === "shop_steam") {
    return library.filter((game) => game.shop === "steam");
  }

  if (selectedFilter === "shop_epic") {
    return library.filter((game) => game.shop === "epic");
  }

  if (selectedFilter === "shop_gog") {
    return library.filter((game) => game.shop === "gog");
  }

  if (selectedFilter === "shop_launchbox") {
    return library.filter((game) => game.shop === "launchbox");
  }

  if (selectedFilter === "shop_switch1") {
    return library.filter((game) => game.shop === "switch1");
  }

  if (selectedFilter === "shop_switch2") {
    return library.filter((game) => game.shop === "switch2");
  }

  if (selectedFilter === "shop_mac_native") {
    return library.filter((game) => game.shop === "mac_native");
  }

  if (selectedFilter === "shop_luna") {
    return library.filter((game) => game.shop === "luna");
  }

  if (selectedFilter === "shop_geforce_now") {
    return library.filter((game) => game.shop === "geforce_now");
  }

  if (selectedFilter === "shop_custom") {
    return library.filter((game) => game.shop === "custom");
  }

  return library;
}

export function sortLibraryGames(
  library: LibraryGame[],
  sortBy: LibrarySortOption
) {
  return [...library].sort((a, b) => {
    if (sortBy === "last_played") {
      return sortByLastPlayed(a, b);
    }

    if (sortBy === "playtime") {
      const playtimeDifference =
        getDisplayedPlayTimeInMilliseconds(b) -
        getDisplayedPlayTimeInMilliseconds(a);

      return playtimeDifference !== 0
        ? playtimeDifference
        : compareTitles(a, b);
    }

    if (sortBy === "title_asc") {
      return compareTitles(a, b);
    }

    if (sortBy === "title_desc") {
      return compareTitles(b, a);
    }

    if (sortBy === "added_desc" || sortBy === "added_asc") {
      const aAddedAt = getDateTimestamp(a.addedToLibraryAt);
      const bAddedAt = getDateTimestamp(b.addedToLibraryAt);

      if (aAddedAt !== null && bAddedAt !== null) {
        const addedDifference =
          sortBy === "added_desc" ? bAddedAt - aAddedAt : aAddedAt - bAddedAt;

        return addedDifference !== 0 ? addedDifference : compareTitles(a, b);
      }

      if (aAddedAt !== null) return -1;
      if (bAddedAt !== null) return 1;

      return compareTitles(a, b);
    }

    return compareTitles(a, b);
  });
}

export function getHeroPlaytimeLabel(playTimeInMilliseconds?: number | null) {
  if (!playTimeInMilliseconds) return "0h";

  const totalHours = Math.max(
    1,
    Math.round(playTimeInMilliseconds / 3_600_000)
  );

  return `${totalHours}h`;
}

export function isLibraryViewMode(
  value: string | null | undefined
): value is LibraryViewMode {
  return value === "grid" || value === "list" || value === "shelves";
}

export function isLibrarySortOption(
  value: string | null | undefined
): value is LibrarySortOption {
  return (
    value === "last_played" ||
    value === "playtime" ||
    value === "title_asc" ||
    value === "title_desc" ||
    value === "added_desc" ||
    value === "added_asc"
  );
}

export function isLibrarySecondaryFilter(
  value: string | null | undefined
): value is LibrarySecondaryFilter {
  return (
    value === "all_games" ||
    value === "installed" ||
    value === "not_installed" ||
    value === "never_played" ||
    value === "shop_steam" ||
    value === "shop_epic" ||
    value === "shop_gog" ||
    value === "shop_launchbox" ||
    value === "shop_switch1" ||
    value === "shop_switch2" ||
    value === "shop_mac_native" ||
    value === "shop_custom"
  );
}
