export type LibraryCategory =
  | "all"
  | "mac"
  | "windows"
  | "steam"
  | "epic"
  | "gog"
  | "switch1"
  | "switch2"
  | "xbox"
  | "luna"
  | "geforce_now";

export type LibrarySource =
  | "hydra"
  | "steam"
  | "epic"
  | "gog"
  | "xbox"
  | "luna"
  | "geforce_now";

export const LIBRARY_CATEGORIES: readonly LibraryCategory[] = [
  "all",
  "mac",
  "windows",
  "steam",
  "epic",
  "gog",
  "switch1",
  "switch2",
  "xbox",
  "luna",
  "geforce_now",
];

export const LIBRARY_SOURCES: readonly LibrarySource[] = [
  "hydra",
  "steam",
  "epic",
  "gog",
  "xbox",
  "luna",
  "geforce_now",
];

export const LEGACY_STEAM_LIBRARY_CATEGORY = "steam_library";

export interface LibraryCategoryGame {
  shop: string;
  isDeleted?: boolean;
  hasActiveSteamImport?: boolean;
  hasActiveEpicImport?: boolean;
  canonicalId?: string | null;
  catalogueGame?: { shop: string; objectId: string };
  availableShops?: string[];
  members?: LibraryCategoryGame[];
  executablePath?: string | null;
  switchPortedAppPath?: string | null;
}

export interface LibraryFilterGame extends LibraryCategoryGame {
  platform?: string | null;
}

export interface LibraryGameFilters {
  category: LibraryCategory;
  sources: string[];
  platforms: string[];
}

export interface ProfileLibraryFilter {
  shops: string[];
}

export const isLibraryCategory = (value: unknown): value is LibraryCategory =>
  LIBRARY_CATEGORIES.includes(value as LibraryCategory);

export const isLibrarySource = (value: unknown): value is LibrarySource =>
  LIBRARY_SOURCES.includes(value as LibrarySource);

export const parseStoredLibrarySources = (
  value: string | null
): LibrarySource[] => {
  if (!value) return [];

  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];

    const sources = LIBRARY_SOURCES.filter((source) => parsed.includes(source));
    const isAllLegacy =
      sources.length === 3 &&
      sources.includes("hydra") &&
      sources.includes("steam") &&
      sources.includes("epic") &&
      !parsed.includes("xbox") &&
      !parsed.includes("luna");

    if (isAllLegacy) return [];

    return sources.length > 0 && sources.length < LIBRARY_SOURCES.length
      ? sources
      : [];
  } catch {
    return [];
  }
};

export const resolveStoredLibraryCategory = (
  value: string | null
): { category: LibraryCategory; sources: LibrarySource[] | null } => {
  if (value === LEGACY_STEAM_LIBRARY_CATEGORY) {
    return { category: "windows", sources: ["steam"] };
  }
  if (value === "pc") {
    return { category: "windows", sources: null };
  }
  if (value === "classics") {
    return { category: "all", sources: null };
  }

  return { category: isLibraryCategory(value) ? value : "all", sources: null };
};

export const readStoredLibraryFilters = (
  storage: Pick<Storage, "getItem" | "setItem">,
  categoryKey: string,
  sourcesKey: string
): { category: LibraryCategory; sources: LibrarySource[] } => {
  const rawStoredCategory = storage.getItem(categoryKey);
  const { category, sources } = resolveStoredLibraryCategory(rawStoredCategory);

  if (sources) {
    storage.setItem(categoryKey, category);
    storage.setItem(sourcesKey, JSON.stringify(sources));
    return { category, sources };
  }

  if (rawStoredCategory === "pc" || rawStoredCategory === "classics") {
    storage.setItem(categoryKey, category);
  }

  return {
    category,
    sources: parseStoredLibrarySources(storage.getItem(sourcesKey)),
  };
};

export const isSteamLibraryGame = (game: LibraryCategoryGame) =>
  game.hasActiveSteamImport === true;

export const isClassicsGame = (game: LibraryCategoryGame) =>
  game.shop === "launchbox";

export const isSwitchGame = (game: LibraryCategoryGame) =>
  game.shop === "switch1" || game.shop === "switch2";

export const isXboxGame = (game: LibraryCategoryGame) => game.shop === "xbox";

export const isLunaGame = (game: LibraryCategoryGame) => game.shop === "luna";

export const isGeForceNowGame = (game: LibraryCategoryGame) =>
  game.shop === "geforce_now";

export const isCloudGame = (game: LibraryCategoryGame) =>
  isXboxGame(game) || isLunaGame(game) || isGeForceNowGame(game);

export const isMacGame = (game: LibraryCategoryGame) =>
  Boolean(game.switchPortedAppPath) ||
  ((game.shop === "mac_native" ||
    Boolean(
      game.executablePath && game.executablePath.toLowerCase().endsWith(".app")
    )) &&
    game.shop !== "switch1" &&
    game.shop !== "switch2" &&
    !isCloudGame(game));

export const isWindowsGame = (game: LibraryCategoryGame) =>
  !isMacGame(game) &&
  !isClassicsGame(game) &&
  !isSwitchGame(game) &&
  !isCloudGame(game);

export const getLibraryGameSource = (
  game: LibraryCategoryGame
): LibrarySource => {
  if (game.shop === "xbox") return "xbox";
  if (game.shop === "luna") return "luna";
  if (game.shop === "geforce_now") return "geforce_now";
  if (game.shop === "gog") return "gog";
  if (game.shop === "epic" && game.hasActiveEpicImport) return "epic";
  if (isSteamLibraryGame(game)) return "steam";
  return "hydra";
};

export const hasSteamLibraryGames = (games: LibraryCategoryGame[]) =>
  games.some(isSteamLibraryGame);

export const getAvailableLibrarySources = (
  games: LibraryCategoryGame[]
): LibrarySource[] => {
  const sources = new Set<LibrarySource>(["hydra"]);
  for (const game of games) {
    for (const member of game.members ?? [game]) {
      sources.add(getLibraryGameSource(member));
    }
  }

  return LIBRARY_SOURCES.filter((source) => sources.has(source));
};

export const getLibraryFilterOptions = (
  games: LibraryFilterGame[],
  category: LibraryCategory = "all"
) => {
  const categoryGames = filterLibraryGamesByCategory(games, category);
  return {
    hasImportedGames: hasImportedLibraryGames(categoryGames),
    sources: filterLibrarySourcesByCategory(
      getAvailableLibrarySources(categoryGames),
      category
    ),
    platforms: Array.from(
      new Set(
        categoryGames.flatMap((game) =>
          isClassicsGame(game) && game.platform ? [game.platform] : []
        )
      )
    ).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })),
  };
};

export const shouldShowSteamLibraryBadge = (
  game: LibraryCategoryGame,
  hideSteamLibraryBadges = false
) => !hideSteamLibraryBadges && isSteamLibraryGame(game);

export const categoryShowsSources = (category: LibraryCategory) =>
  category === "all" ||
  category === "windows" ||
  category === "xbox" ||
  category === "luna" ||
  category === "geforce_now";

export const categoryShowsPlatforms = (_category: LibraryCategory) => false;

export const filterLibrarySourcesByCategory = <T extends string>(
  sources: T[],
  category: LibraryCategory
): T[] => {
  switch (category) {
    case "all":
      return sources;
    case "windows":
      return sources.filter(
        (source) =>
          source !== "xbox" && source !== "luna" && source !== "geforce_now"
      );
    case "xbox":
    case "luna":
    case "geforce_now":
      return sources.filter((source) => source === category);
    default:
      return [];
  }
};

export const filterLibraryGamesByCategory = <T extends LibraryCategoryGame>(
  games: T[],
  category: LibraryCategory
): T[] => {
  if (category === "mac") {
    return games.filter(isMacGame);
  }

  if (category === "windows") {
    return games.filter(isWindowsGame);
  }

  if (category === "xbox") {
    return games.filter(isXboxGame);
  }

  if (category === "luna") {
    return games.filter(isLunaGame);
  }

  if (category === "geforce_now") {
    return games.filter(isGeForceNowGame);
  }

  if (category === "steam") {
    return games.filter((game) =>
      (game.members ?? [game]).some(
        (member) =>
          member.shop === "steam" || getLibraryGameSource(member) === "steam"
      )
    );
  }

  if (category === "epic") {
    return games.filter((game) =>
      (game.members ?? [game]).some(
        (member) =>
          member.shop === "epic" || getLibraryGameSource(member) === "epic"
      )
    );
  }

  if (category === "gog") {
    return games.filter((game) =>
      (game.members ?? [game]).some(
        (member) =>
          member.shop === "gog" || getLibraryGameSource(member) === "gog"
      )
    );
  }

  if (category === "switch1") {
    return games.filter((game) =>
      (game.members ?? [game]).some((member) => member.shop === "switch1")
    );
  }

  if (category === "switch2") {
    return games.filter((game) =>
      (game.members ?? [game]).some((member) => member.shop === "switch2")
    );
  }

  return games;
};

export const filterLibraryGames = <T extends LibraryFilterGame>(
  games: T[],
  { category, sources, platforms }: LibraryGameFilters
): T[] => {
  const categoryGames = filterLibraryGamesByCategory(games, category);
  const selectedSources = new Set(
    filterLibrarySourcesByCategory(sources, category)
  );
  const selectedPlatforms = new Set(
    categoryShowsPlatforms(category) ? platforms : []
  );

  if (selectedSources.size === 0 && selectedPlatforms.size === 0) {
    return categoryGames;
  }

  return categoryGames.filter((game) => {
    if (isClassicsGame(game)) {
      return (
        selectedPlatforms.size === 0 ||
        Boolean(game.platform && selectedPlatforms.has(game.platform))
      );
    }

    return (
      selectedSources.size === 0 ||
      (game.members ?? [game]).some((member) =>
        selectedSources.has(getLibraryGameSource(member))
      )
    );
  });
};

export const getProfileLibraryFilter = (
  platform: LibraryCategory
): ProfileLibraryFilter => {
  if (platform === "mac") {
    return { shops: ["switch1", "switch2"] };
  }

  if (platform === "windows") {
    return { shops: ["steam", "epic"] };
  }

  return { shops: ["steam", "epic", "launchbox"] };
};

export type SidebarCombinedFilter =
  | "cerberus"
  | "mac"
  | "windows"
  | "xbox"
  | "gog"
  | "luna"
  | "geforce_now"
  | "steam"
  | "epic";

export const matchesSidebarCombinedFilter = (
  game: LibraryCategoryGame,
  filter: SidebarCombinedFilter
): boolean => {
  if (filter === "cerberus") {
    return getLibraryGameSource(game) === "hydra";
  }
  if (filter === "mac") {
    return isMacGame(game);
  }
  if (filter === "windows") {
    return isWindowsGame(game);
  }
  if (filter === "xbox") {
    return isXboxGame(game) || game.shop === "xbox";
  }
  if (filter === "gog") {
    return game.shop === "gog" || getLibraryGameSource(game) === "gog";
  }
  if (filter === "luna") {
    return isLunaGame(game) || game.shop === "luna";
  }
  if (filter === "geforce_now") {
    return isGeForceNowGame(game) || game.shop === "geforce_now";
  }
  if (filter === "steam") {
    return isSteamLibraryGame(game) || game.shop === "steam";
  }
  if (filter === "epic") {
    return (
      (game.shop === "epic" && Boolean(game.hasActiveEpicImport)) ||
      getLibraryGameSource(game) === "epic"
    );
  }
  return false;
};

export const appendProfileLibraryFilterParams = (
  params: URLSearchParams,
  filter: ProfileLibraryFilter
) => {
  filter.shops.forEach((shop) => params.append("shop", shop));
};

export const shouldShowEpicLibraryBadge = (
  game: LibraryCategoryGame,
  hide = false
) => !hide && game.shop === "epic" && game.hasActiveEpicImport === true;

export const hasImportedLibraryGames = (games: LibraryCategoryGame[]) =>
  games.some((game) =>
    (game.members ?? [game]).some(
      (member) =>
        isSteamLibraryGame(member) ||
        (member.shop === "epic" && member.hasActiveEpicImport) ||
        member.shop === "gog" ||
        member.shop === "xbox" ||
        member.shop === "luna" ||
        member.shop === "geforce_now"
    )
  );

export const getLibraryPresentationImportSources = (
  game: LibraryCategoryGame
) => {
  const activeMembers = (game.members ?? [game]).filter(
    (member) => !member.isDeleted
  );
  return {
    steam: activeMembers.some((member) => member.hasActiveSteamImport === true),
    epic: activeMembers.some((member) => member.hasActiveEpicImport === true),
  };
};

export const getLibraryPresentationBadgeSource = (
  game: LibraryCategoryGame
): "steam" | "epic" | null => {
  const activeMembers = (game.members ?? [game]).filter(
    (member) => !member.isDeleted
  );
  if (activeMembers.some((member) => member.hasActiveSteamImport === true))
    return "steam";
  return activeMembers.some((member) => member.hasActiveEpicImport === true)
    ? "epic"
    : null;
};
