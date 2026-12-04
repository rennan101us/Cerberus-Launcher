import fs from "node:fs";
import { registerEvent } from "../register-event";
import { GameShop } from "@types";
import { launchGame } from "@main/helpers";
import { isInstallerExecutableName } from "@main/helpers/find-game-installer";
import { updateGameExecutablePath } from "@main/helpers/update-executable-path";
import { gamesSublevel, levelKeys } from "@main/level";
import { BloodWineRuntimeService } from "@main/services/crossover";
import { updateGameRecord } from "@main/services/game-record-updater";
import { logger, WindowManager } from "@main/services";
import { openGameInstallerForGame } from "./open-game-installer";
import {
  parseEpicLaunchOptions,
  parseEpicManagedObjectId,
} from "../epic/managed-ipc-contract";
import { assertTrustedEpicSender } from "../epic/assert-trusted-sender";

const CLOUD_OR_MANAGED_SHOPS = new Set<GameShop>([
  "epic",
  "xbox",
  "luna",
  "geforce_now",
  "launchbox",
  "switch1",
  "switch2",
]);

const openGame = async (
  event: Electron.IpcMainInvokeEvent,
  shop: GameShop,
  objectId: string,
  executablePath: string,
  launchOptions?: string | null,
  epicOptions?: unknown
) => {
  if (shop === "epic" || epicOptions !== undefined) {
    assertTrustedEpicSender(event, true);
    if (shop !== "epic") throw new Error("epic-launch-invalid-store");
    objectId = parseEpicManagedObjectId(objectId);
  }

  // If the game has no valid executable (missing on disk or mistakenly bound to an installer),
  // clear the invalid executablePath and redirect directly to the installer when available.
  if (!CLOUD_OR_MANAGED_SHOPS.has(shop)) {
    const trimmedExe = executablePath?.trim() ?? "";
    const isInvalidExe =
      !trimmedExe ||
      isInstallerExecutableName(trimmedExe) ||
      !fs.existsSync(trimmedExe);

    if (isInvalidExe) {
      if (trimmedExe) {
        const gameKey = levelKeys.game(shop, objectId);
        await updateGameRecord(gameKey, (current) =>
          updateGameExecutablePath(current, null)
        ).catch(() => null);
        WindowManager.sendToAppWindows("on-library-batch-complete");
      }

      const installerResult = await openGameInstallerForGame(
        shop,
        objectId
      ).catch(() => "missing" as const);

      if (
        installerResult === "started" ||
        installerResult === "already-running" ||
        installerResult === "playable"
      ) {
        logger.info(
          `[OpenGame] Redirected play action for ${shop}:${objectId} to installer (${installerResult})`
        );
        return;
      }
    }
  }

  if (process.platform === "darwin") {
    const storedGame = await gamesSublevel
      .get(levelKeys.game(shop, objectId))
      .catch(() => null);
    const preferredRuntime = storedGame?.macOSCompatibility?.runtimeEngine;
    if (preferredRuntime === "bloodwine") {
      BloodWineRuntimeService.setRuntimeMode("bloodwine_standalone");
    } else if (preferredRuntime === "crossover") {
      BloodWineRuntimeService.setRuntimeMode("crossover");
    }
  }

  await launchGame({
    shop,
    objectId,
    executablePath,
    launchOptions,
    ...parseEpicLaunchOptions(epicOptions),
  });
};

registerEvent("openGame", openGame);
