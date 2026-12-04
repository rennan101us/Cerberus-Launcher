import type { CatalogueGameIdentity, GameShop, LibraryCatalogueMetadata, LibraryGame, LibraryGamePresentation } from "@types";
import { getOfficialStoreMembers } from "../official-store-options.js";

export type RunningGameIds = readonly string[] | ReadonlySet<string>;

export const isLibraryGamePresentation = (
  game: LibraryGame
): game is LibraryGamePresentation =>
  "members" in game && Array.isArray(game.members) && "operationalGame" in game;

export const getLibraryOperationalGame = (game: LibraryGame): LibraryGame =>
  isLibraryGamePresentation(game) ? game.operationalGame : game;

export const getLibraryGameMembers = (game: LibraryGame): LibraryGame[] =>
  isLibraryGamePresentation(game) ? game.members : [game];

export const getGameCatalogueIdentity = (
  game: CatalogueGameIdentity & LibraryCatalogueMetadata
): CatalogueGameIdentity =>
  game.catalogueGame ?? { shop: game.shop, objectId: game.objectId };

export const mergeLibraryCatalogueMetadata = (
  local: LibraryCatalogueMetadata | undefined,
  remote: LibraryCatalogueMetadata
): LibraryCatalogueMetadata => ({
  canonicalId: remote.canonicalId ?? local?.canonicalId,
  catalogueGame: remote.catalogueGame ?? local?.catalogueGame,
  availableShops: remote.availableShops ?? local?.availableShops,
});

export const identityKey = ({ shop, objectId }: CatalogueGameIdentity) =>
  `${shop}:${objectId}`;

export const storePriority = (shop: GameShop) => (shop === "steam" ? 0 : 1);

export const selectOperationalLibraryGame = (
  games: readonly LibraryGame[],
  runningIds: RunningGameIds = []
): LibraryGame => {
  const running = new Set(runningIds);
  return [...games].sort(
    (a, b) =>
      Number(running.has(b.id) || running.has(identityKey(b))) -
        Number(running.has(a.id) || running.has(identityKey(a))) ||
      Number(Boolean(b.executablePath)) - Number(Boolean(a.executablePath)) ||
      storePriority(a.shop) - storePriority(b.shop) ||
      identityKey(a).localeCompare(identityKey(b))
  )[0];
};

export const isLibraryGameDownloading = (
  game:
    | { download?: { status?: string | null; extracting?: boolean } | null }
    | null
    | undefined
): boolean =>
  game?.download?.status === "active" ||
  game?.download?.status === "extracting" ||
  game?.download?.extracting === true;

export const downloadPriority = (game: LibraryGame) => {
  if (isLibraryGameDownloading(game)) return 3;
  if (game.download?.queued || game.download?.status === "waiting") return 2;
  if (game.download?.status === "paused" || game.download?.status === "error")
    return 1;
  return 0;
};

export const selectDownloadLibraryGame = (
  games: readonly LibraryGame[],
  operationalGame: LibraryGame
): LibraryGame =>
  [...games]
    .filter((game) => downloadPriority(game) > 0)
    .sort(
      (a, b) =>
        downloadPriority(b) - downloadPriority(a) ||
        Number(identityKey(b) === identityKey(operationalGame)) -
          Number(identityKey(a) === identityKey(operationalGame)) ||
        storePriority(a.shop) - storePriority(b.shop) ||
        identityKey(a).localeCompare(identityKey(b))
    )[0] ?? operationalGame;

export type RemoveFilesTarget =
  | { kind: "hydra"; game: LibraryGame }
  | { kind: "steam"; game: LibraryGame; appId: string };

export const STEAM_APP_ID_PATTERN = /^[1-9]\d{0,9}$/;

export const isValidSteamAppId = (appId: string) =>
  STEAM_APP_ID_PATTERN.test(appId);

export const isSameRemoveFilesTarget = (
  target: RemoveFilesTarget,
  other: RemoveFilesTarget
): boolean => {
  if (target.kind !== other.kind) return false;

  if (target.kind === "hydra" && other.kind === "hydra") {
    return (
      target.game.shop === other.game.shop &&
      target.game.objectId === other.game.objectId
    );
  }

  if (target.kind === "steam" && other.kind === "steam") {
    return target.appId === other.appId;
  }

  return false;
};

export const getRemoveFilesTarget = (
  game: LibraryGame,
  steamUninstallAvailable: boolean,
  isSteamLibraryExecutable = false
): RemoveFilesTarget | null => {
  const members = getLibraryGameMembers(game);
  const operationalGame = getLibraryOperationalGame(game);
  const preferredDownloadGame = selectDownloadLibraryGame(
    members,
    operationalGame
  );

  const hydraMember =
    (preferredDownloadGame.download?.downloadPath
      ? preferredDownloadGame
      : undefined) ??
    members.find((member) => Boolean(member.download?.downloadPath));

  if (hydraMember) {
    return { kind: "hydra", game: hydraMember };
  }

  if (members.some((member) => member.download)) return null;

  if (!steamUninstallAvailable) return null;

  const steamMember = getOfficialStoreMembers(members).steam;

  if (
    !steamMember ||
    !isSteamLibraryExecutable ||
    !isValidSteamAppId(steamMember.objectId)
  ) {
    return null;
  }

  return {
    kind: "steam",
    game: steamMember,
    appId: steamMember.objectId,
  };
};
