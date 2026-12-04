import path from "node:path";
import fs from "node:fs/promises";
import { registerEvent } from "../../register-event";
import { gamesSublevel, downloadsSublevel, levelKeys } from "@main/level";
import { updateGameExecutablePath } from "@main/helpers/update-executable-path";
import { getDirectorySize } from "../../helpers/get-directory-size";
import type { GameShop } from "@types";
import { activeTransfers, validateGameExists, validateGameRoot, send, SteamCopyEngine } from "./transfer-game-files-part-1";
import type { GameWithExecutable } from "./transfer-game-files-part-1";

export async function validateDestination(
  gameRoot: string,
  _destParent: string,
  targetRoot: string
) {
  const normalizePath = (value: string) =>
    process.platform === "win32" ? value.toLowerCase() : value;

  const resolvedGameRoot = normalizePath(path.resolve(gameRoot));
  const resolvedTargetRoot = normalizePath(path.resolve(targetRoot));

  if (resolvedGameRoot === resolvedTargetRoot) {
    return { valid: false, error: "Game is already in this location" };
  }

  if (resolvedTargetRoot.startsWith(`${resolvedGameRoot}${path.sep}`)) {
    return { valid: false, error: "Destination is inside source folder" };
  }

  try {
    await fs.stat(targetRoot);
    return {
      valid: false,
      error: "Destination folder already exists",
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      return {
        valid: false,
        error: "Cannot access destination folder",
      };
    }
  }

  return { valid: true };
}

export async function checkDiskSpace(destParent: string, requiredSize: number) {
  try {
    if (typeof (fs as any).statfs === "function") {
      const stats = await (fs as any).statfs(destParent);
      const available = stats.bfree * stats.bsize;
      if (available < requiredSize) {
        return {
          hasSpace: false,
          error: "not_enough_space" as const,
          needed: requiredSize,
          available,
        };
      }
    }
  } catch {
    // Proceed without check if unavailable
  }

  return { hasSpace: true };
}

export async function updateDatabaseAfterTransfer(
  game: GameWithExecutable,
  gameKey: string,
  newExePath: string,
  gameSize: number,
  targetRoot: string
) {
  const installedSizeInBytes = game.installedSizeInBytes ?? gameSize;

  await gamesSublevel.put(gameKey, {
    ...updateGameExecutablePath(game, newExePath),
    installedSizeInBytes,
  });

  const download = await downloadsSublevel.get(gameKey).catch(() => null);
  if (download) {
    await downloadsSublevel
      .put(gameKey, {
        ...download,
        downloadPath: path.dirname(targetRoot),
        folderName: path.basename(targetRoot),
      })
      .catch(() => {});
  }
}

export async function cleanupOnError(id: string, targetRoot: string) {
  await fs.rm(targetRoot, { recursive: true, force: true }).catch(() => {});
  activeTransfers.delete(id);
}

registerEvent(
  "transferGameFiles",
  async (_event, shop: GameShop, objectId: string, destParent: string) => {
    const id = `${shop}:${objectId}`;
    activeTransfers.set(id, {
      cancelled: false,
      currentStreams: new Set(),
      pendingRejects: [],
    });

    // Validate game exists and has executable path
    const game = await validateGameExists(shop, objectId);
    if (!game) {
      activeTransfers.delete(id);
      return { ok: false, error: "Game not found or has no executable path" };
    }

    // Validate game root
    const rootValidation = await validateGameRoot(game);
    if (!rootValidation.valid) {
      activeTransfers.delete(id);
      return { ok: false, error: rootValidation.error };
    }
    const gameRoot: string = rootValidation.gameRoot;

    const folderName = path.basename(gameRoot);
    const targetRoot = path.join(destParent, folderName);

    // Validate destination
    const destValidation = await validateDestination(
      gameRoot,
      destParent,
      targetRoot
    );
    if (!destValidation.valid) {
      activeTransfers.delete(id);
      return { ok: false, error: destValidation.error };
    }

    // Send initial progress
    send("on-game-transfer-progress", shop, objectId, 0, {
      speed: 0,
      eta: 0,
      transferred: 0,
      total: 0,
    });

    const gameSize = await getDirectorySize(gameRoot);

    // Check disk space
    const spaceCheck = await checkDiskSpace(destParent, gameSize);
    if (!spaceCheck.hasSpace) {
      activeTransfers.delete(id);
      return {
        ok: false,
        error: spaceCheck.error,
        needed: spaceCheck.needed,
        available: spaceCheck.available,
      };
    }

    await fs.mkdir(destParent, { recursive: true });

    const engine = new SteamCopyEngine(id, shop, objectId, gameSize);

    try {
      await engine.moveGame(gameRoot, targetRoot);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      await cleanupOnError(id, targetRoot);

      if (msg === "cancelled") {
        send("on-game-transfer-cancelled", shop, objectId);
        return { ok: false, error: "Transfer cancelled" };
      }

      send("on-game-transfer-error", shop, objectId, msg);
      return { ok: false, error: msg };
    }

    const relExe = path.relative(gameRoot, game.executablePath);
    const newExePath = path.join(targetRoot, relExe);
    const gameKey = levelKeys.game(shop, objectId);

    try {
      await updateDatabaseAfterTransfer(
        game,
        gameKey,
        newExePath,
        gameSize,
        targetRoot
      );
    } catch {
      activeTransfers.delete(id);
      send(
        "on-game-transfer-error",
        shop,
        objectId,
        "Failed to update database"
      );
      return { ok: false, error: "Failed to update database" };
    }

    activeTransfers.delete(id);
    send("on-game-transfer-complete", shop, objectId, newExePath);
    return { ok: true, newExePath };
  }
);

registerEvent(
  "cancelGameTransfer",
  async (_e, shop: GameShop, objectId: string) => {
    const s = activeTransfers.get(`${shop}:${objectId}`);
    if (s) {
      s.cancelled = true;
      s.currentStreams.forEach((stream) => stream.destroy());
      s.currentStreams.clear();
      s.pendingRejects.forEach((reject) => reject(new Error("cancelled")));
      s.pendingRejects = [];
    }
  }
);
