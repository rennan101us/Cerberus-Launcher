import type { CatalogueGameIdentity, LibraryGame, LibraryGamePresentation } from "@types";
import { getLibraryCollectionIds } from "../library-group-actions.js";
import { selectOperationalLibraryGame, getGameCatalogueIdentity, identityKey, storePriority, selectDownloadLibraryGame } from "./selectors.js";
import type { RunningGameIds } from "./selectors.js";

export const latestDate = (values: (Date | null)[]): Date | null =>
  values.reduce<Date | null>((latest, value) => {
    if (!value || Number.isNaN(new Date(value).getTime())) return latest;
    return !latest || new Date(value) > new Date(latest) ? value : latest;
  }, null);

export const earliestDate = (values: (Date | null | undefined)[]): Date | null =>
  values.reduce<Date | null>((earliest, value) => {
    if (!value || Number.isNaN(new Date(value).getTime())) return earliest;
    return !earliest || new Date(value) < new Date(earliest) ? value : earliest;
  }, null);

export const projectGroup = (
  members: LibraryGame[],
  runningIds: RunningGameIds
): LibraryGamePresentation => {
  const operationalGame = selectOperationalLibraryGame(members, runningIds);
  const candidates = members.map(getGameCatalogueIdentity);
  const catalogueGame =
    candidates.find((identity) => identity.shop === "steam") ?? candidates[0];
  const presentationGame =
    members.find(
      (member) => identityKey(member) === identityKey(catalogueGame)
    ) ??
    members.find(
      (member) =>
        identityKey(getGameCatalogueIdentity(member)) ===
        identityKey(catalogueGame)
    ) ??
    operationalGame;
  const availableShops = Array.from(
    new Set(members.flatMap((member) => member.availableShops ?? [member.shop]))
  ).sort((a, b) => storePriority(a) - storePriority(b));
  const customCandidates = [operationalGame, presentationGame, ...members];
  const custom = <
    K extends
      | "customIconUrl"
      | "customLogoImageUrl"
      | "customHeroImageUrl"
      | "customCoverImageUrl",
  >(
    field: K
  ) => customCandidates.find((member) => member[field])?.[field] ?? null;
  const sum = (
    field:
      | "playTimeInMilliseconds"
      | "steamPlayTimeInMilliseconds"
      | "epicPlayTimeInMilliseconds"
  ) =>
    members.reduce(
      (total, member) => total + Math.max(0, member[field] ?? 0),
      0
    );

  return {
    ...operationalGame,
    canonicalId:
      presentationGame.canonicalId ??
      members.find((member) => member.canonicalId)?.canonicalId,
    title: presentationGame.title,
    iconUrl: presentationGame.iconUrl,
    logoImageUrl: presentationGame.logoImageUrl,
    libraryHeroImageUrl: presentationGame.libraryHeroImageUrl,
    libraryImageUrl: presentationGame.libraryImageUrl,
    coverImageUrl: presentationGame.coverImageUrl,
    logoPosition: presentationGame.logoPosition,
    downloadSources: presentationGame.downloadSources,
    selectedArtworkTypes: presentationGame.selectedArtworkTypes,
    images: presentationGame.images,
    achievementCount: operationalGame.achievementCount,
    unlockedAchievementCount: operationalGame.unlockedAchievementCount,
    customIconUrl: custom("customIconUrl"),
    customLogoImageUrl: custom("customLogoImageUrl"),
    customHeroImageUrl: custom("customHeroImageUrl"),
    customCoverImageUrl: custom("customCoverImageUrl"),
    members,
    operationalGame,
    achievementGame: operationalGame,
    downloadGame: selectDownloadLibraryGame(members, operationalGame),
    catalogueGame,
    availableShops,
    playTimeInMilliseconds: sum("playTimeInMilliseconds"),
    steamPlayTimeInMilliseconds: sum("steamPlayTimeInMilliseconds"),
    epicPlayTimeInMilliseconds: sum("epicPlayTimeInMilliseconds"),
    hasActiveSteamImport: members.some((member) => member.hasActiveSteamImport),
    hasActiveEpicImport: members.some((member) => member.hasActiveEpicImport),
    favorite: members.some((member) => member.favorite),
    backlog: members.some((member) => member.backlog),
    isPinned: members.some((member) => member.isPinned),
    pinnedDate: latestDate(members.map((member) => member.pinnedDate ?? null)),
    isConcealed: members.every((member) => member.isConcealed),
    isHiddenFromOthers: members.some((member) => member.isHiddenFromOthers),
    collectionIds: Array.from(
      new Set(members.flatMap(getLibraryCollectionIds))
    ),
    lastTimePlayed: latestDate(members.map((member) => member.lastTimePlayed)),
    addedToLibraryAt: earliestDate(
      members.map((member) => member.addedToLibraryAt)
    ),
  };
};

export const groupLibraryGames = (
  games: readonly LibraryGame[],
  runningIds: RunningGameIds = []
): LibraryGamePresentation[] => {
  const groups = new Map<string, LibraryGame[]>();
  const seen = new Set<string>();
  const confirmedIdentities = new Map<string, Set<string>>();
  for (const game of games) {
    if (
      game.isDeleted ||
      !game.canonicalId ||
      (game.shop !== "steam" && game.shop !== "epic")
    )
      continue;
    const key = identityKey(getGameCatalogueIdentity(game));
    const canonicalIds = confirmedIdentities.get(key) ?? new Set<string>();
    canonicalIds.add(game.canonicalId);
    confirmedIdentities.set(key, canonicalIds);
  }
  for (const game of games) {
    const identity = identityKey(game);
    if (game.isDeleted || seen.has(identity)) continue;
    seen.add(identity);
    const confirmed = confirmedIdentities.get(identity);
    const canonicalId =
      game.canonicalId ??
      (confirmed?.size === 1 ? [...confirmed][0] : undefined);
    const groupKey =
      (game.shop === "steam" || game.shop === "epic") && canonicalId
        ? `catalogue:${canonicalId}`
        : identity;
    const group = groups.get(groupKey) ?? [];
    group.push(game);
    groups.set(groupKey, group);
  }
  return [...groups.values()].map((members) =>
    projectGroup(members, runningIds)
  );
};

export const findLibraryGamePresentation = (
  games: readonly LibraryGame[],
  identity: CatalogueGameIdentity,
  runningIds: RunningGameIds = []
): LibraryGamePresentation | undefined => {
  const groups = groupLibraryGames(games, runningIds);
  const owned = groups.find((group) =>
    group.members.some(
      (member) => identityKey(member) === identityKey(identity)
    )
  );
  if (owned) return owned;
  const matching = groups.filter(
    (group) => identityKey(group.catalogueGame) === identityKey(identity)
  );
  return matching.length === 1 ? matching[0] : undefined;
};
