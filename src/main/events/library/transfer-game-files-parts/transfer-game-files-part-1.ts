import path from "node:path";
import fs from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { gamesSublevel, levelKeys } from "@main/level";
import { findGameRootFromExe } from "../../helpers/find-game-root";
import { WindowManager } from "@main/services/window-manager";
import type { GameShop, LibraryGame } from "@types";

export function send(
  event: string,
  shop: GameShop,
  objectId: string,
  ...args: unknown[]
) {
  WindowManager.mainWindow?.webContents.send(event, shop, objectId, ...args);
}

export const activeTransfers = new Map<
  string,
  {
    cancelled: boolean;
    currentStreams: Set<{ destroy(): void }>;
    pendingRejects: Array<(error: Error) => void>;
  }
>();

export class SteamCopyEngine {
  private bytesCopied = 0;
  private readonly totalSize: number;
  private readonly startTime: number;
  private lastReportTime = 0;
  private readonly REPORT_INTERVAL = 100;
  private readonly BLOCK_SIZE = 1024 * 1024;
  private readonly CONCURRENCY = 8; //4 default - 8 performance/faster

  constructor(
    private readonly id: string,
    private readonly shop: GameShop,
    private readonly objectId: string,
    totalSize: number
  ) {
    this.totalSize = totalSize;
    this.startTime = Date.now();
  }

  private reportProgress() {
    const now = Date.now();
    if (now - this.lastReportTime < this.REPORT_INTERVAL) return;
    this.lastReportTime = now;

    const elapsedSec = (now - this.startTime) / 1000;
    const speedMBps =
      elapsedSec > 0 ? this.bytesCopied / elapsedSec / 1_048_576 : 0;
    const remaining = this.totalSize - this.bytesCopied;
    const etaSeconds = speedMBps > 0 ? remaining / (speedMBps * 1_048_576) : 0;
    const progress = this.bytesCopied / Math.max(this.totalSize, 1);

    send("on-game-transfer-progress", this.shop, this.objectId, progress, {
      speed: Math.max(0, speedMBps),
      eta: Math.ceil(etaSeconds),
      transferred: this.bytesCopied,
      total: this.totalSize,
    });
  }

  private addBytes(bytes: number) {
    this.bytesCopied += bytes;
    this.reportProgress();
  }

  async moveGame(src: string, dest: string): Promise<void> {
    await fs.mkdir(dest, { recursive: true });
    await this.copyDirectory(src, dest);
    await fs.rm(src, { recursive: true, force: true }).catch(() => {});
  }

  private async copyDirectory(srcDir: string, destDir: string): Promise<void> {
    const entries = await fs.readdir(srcDir, { withFileTypes: true });

    const files = entries.filter((e) => e.isFile());
    const dirs = entries.filter((e) => e.isDirectory());

    for (let i = 0; i < files.length; i += this.CONCURRENCY) {
      await this.checkCancelled();

      const batch = files.slice(i, i + this.CONCURRENCY);
      await Promise.all(
        batch.map((file) =>
          this.copyFileWithProgress(
            path.join(srcDir, file.name),
            path.join(destDir, file.name)
          )
        )
      );
    }

    for (const dir of dirs) {
      await this.checkCancelled();

      const srcPath = path.join(srcDir, dir.name);
      const destPath = path.join(destDir, dir.name);
      await fs.mkdir(destPath, { recursive: true });
      await this.copyDirectory(srcPath, destPath);
    }
  }

  private async checkCancelled(): Promise<void> {
    const state = activeTransfers.get(this.id);
    if (state?.cancelled) throw new Error("cancelled");
  }

  private copyFileWithProgress(
    srcFile: string,
    destFile: string
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const state = activeTransfers.get(this.id);

      if (!state || state.cancelled) {
        return reject(new Error("cancelled"));
      }

      state.pendingRejects.push(reject);

      const readStream = createReadStream(srcFile, {
        highWaterMark: this.BLOCK_SIZE,
      });
      const writeStream = createWriteStream(destFile);

      const streamRef = {
        destroy() {
          readStream.destroy();
          writeStream.destroy();
        },
      };
      state.currentStreams.add(streamRef);

      const cleanup = () => {
        const idx = state.pendingRejects.indexOf(reject);
        if (idx !== -1) state.pendingRejects.splice(idx, 1);
        state.currentStreams.delete(streamRef);
      };

      readStream.on("data", (chunk: string | Buffer) => {
        this.addBytes(Buffer.byteLength(chunk));
      });

      readStream.on("close", () => {
        if (!state.cancelled) return;
        cleanup();
        reject(new Error("cancelled"));
      });

      readStream.on("error", (err) => {
        cleanup();
        reject(err);
      });
      writeStream.on("error", (err) => {
        cleanup();
        reject(err);
      });
      writeStream.on("finish", () => {
        cleanup();
        resolve();
      });

      readStream.pipe(writeStream);
    });
  }
}

export interface GameWithExecutable extends LibraryGame {
  executablePath: string;
}

export async function validateGameExists(
  shop: GameShop,
  objectId: string
): Promise<GameWithExecutable | null> {
  const gameKey = levelKeys.game(shop, objectId);
  try {
    const game = (await gamesSublevel.get(gameKey)) as LibraryGame | undefined;
    if (game?.executablePath) {
      return game as GameWithExecutable;
    }
    return null;
  } catch {
    return null;
  }
}

export async function validateGameRoot(
  game: GameWithExecutable
): Promise<
  { valid: true; gameRoot: string } | { valid: false; error: string }
> {
  const gameRoot = await findGameRootFromExe(game.executablePath).catch(
    () => null
  );
  if (!gameRoot) {
    return { valid: false, error: "Cannot determine game root folder" };
  }

  return { valid: true, gameRoot };
}
