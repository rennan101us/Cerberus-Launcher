import type { Game } from "@types";
import { downloadsSublevel, gamesShopAssetsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { getGameCatalogueIdentity } from "../../../../shared/library-catalogue";
import { hasLaunchableExecutable, launchGame } from "@main/helpers/launch-game";
import { isInstallerExecutableName } from "@main/helpers/find-game-installer";
import { HydraApi } from "@main/services/hydra-api";
import { getContextualEpicGame } from "@main/services/epic/import-visibility";
import { matchGameTitles } from "../tasks/prepare-game-intent";

const isInstalled = (game: Game) => Boolean(
  game.executablePath || game.switchPortedAppPath || game.installedSizeInBytes != null ||
  (game.shop === "launchbox" && game.discs?.length)
);

function executableFor(game: Game): string | undefined {
  if (game.shop === "launchbox" && game.discs?.length) return undefined;
  return [game.switchPortedAppPath, game.executablePath].find((file): file is string =>
    Boolean(file && !isInstallerExecutableName(file) && hasLaunchableExecutable(file))
  );
}

export async function findLibraryGameMatches(title: string, installedOnly = false) {
  const games: Array<{ id: string; game: Game; assetKey: string }> = [];
  const auth = HydraApi.getAuthContext();
  for await (const [id, stored] of gamesSublevel.iterator()) {
    const game = getContextualEpicGame(stored, auth);
    if (!game.isDeleted && (!installedOnly || isInstalled(game))) {
      const identity = getGameCatalogueIdentity(game);
      games.push({ id, game, assetKey: levelKeys.game(identity.shop, identity.objectId) });
    }
  }

  const assets = await gamesShopAssetsSublevel.getMany(games.map(({ assetKey }) => assetKey));
  const choices = games.flatMap(({ id, game }, index) => {
    const displayTitle = assets[index]?.title || game.title;
    const entry = {
      id, title: displayTitle, game, installed: isInstalled(game),
      catalogue: getGameCatalogueIdentity(game),
      detail: game.platform || game.shop,
    };
    return displayTitle === game.title ? [entry] : [{ ...entry, title: game.title }, entry];
  });
  const matches = Array.from(new Map(matchGameTitles(choices, title).map((choice) => [choice.id, choice])).values());
  const downloads = installedOnly ? [] : await downloadsSublevel.getMany(matches.map(({ id }) => id));
  return matches.map((choice, index) => ({
    ...choice, downloaded: downloads[index]?.status === "complete" || downloads[index]?.status === "seeding",
  }));
}

export async function isLibraryGamePlayable(gameKey: string): Promise<boolean> {
  const stored = await gamesSublevel.get(gameKey);
  const game = stored ? getContextualEpicGame(stored, HydraApi.getAuthContext()) : undefined;
  return Boolean(game && !game.isDeleted && executableFor(game));
}

export async function playLibraryGame(gameKey: string): Promise<void> {
  const stored = await gamesSublevel.get(gameKey);
  const game = stored ? getContextualEpicGame(stored, HydraApi.getAuthContext()) : undefined;
  const executablePath = game && !game.isDeleted ? executableFor(game) : undefined;
  if (!game || !executablePath) throw new Error("Game is unavailable");
  await launchGame({
    shop: game.shop, objectId: game.objectId, executablePath, launchOptions: game.launchOptions,
  });
}
