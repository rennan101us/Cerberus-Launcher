import { ASSETS_PATH } from "@main/constants";
import { getGameAssets } from "@main/events/catalogue/get-game-assets";
import { downloadsSublevel, gamesSublevel } from "@main/level";
import axios from "axios";
import fs from "node:fs";
import path from "node:path";
import pngToIco from "png-to-ico";
import sharp from "sharp";
import { getPathType } from "../extraction-path";
import { logger } from "../logger";
import { installPs4Pkg, Ps4PkgError } from "../ps4-pkg";
import { GameFilesManagerLayer1 } from "./gfm-layer-1";
import { findExtractedPs4Game } from "./gfm-shared";

export class GameFilesManagerLayer2 extends GameFilesManagerLayer1 {
  protected async extractPs4Pkgs(): Promise<boolean> {
    const download = await downloadsSublevel.get(this.gameKey);
    if (!download?.folderName || !(await this.isPs4Game())) return true;

    const sourcePath = path.join(download.downloadPath, download.folderName);
    if (!fs.existsSync(sourcePath)) return true;

    let currentPkg = sourcePath;
    const controller = new AbortController();
    GameFilesManagerLayer2.ps4Extractions.set(this.gameKey, controller);
    try {
      const pkgs = await this.collectPs4Pkgs(sourcePath);
      if (pkgs.length === 0) return true;

      const totalSize = pkgs.reduce((sum, pkg) => sum + pkg.size, 0) || 1;
      const gameDirectories = new Map<string, string>();
      // A PKG the download keeps (setting, or a torrent still seeding) stays.
      const deletePkg =
        (await this.shouldDeleteArchives(download)) && !download.shouldSeed;
      const searchRoot = fs.statSync(sourcePath).isDirectory()
        ? sourcePath
        : path.dirname(sourcePath);
      let doneSize = 0;
      this.updateExtractionProgress(0, true);

      for (const pkg of pkgs) {
        currentPkg = pkg.pkgPath;
        const install = () =>
          installPs4Pkg({
            pkgPath: pkg.pkgPath,
            gameDirectory:
              gameDirectories.get(pkg.titleId) ??
              findExtractedPs4Game(searchRoot, pkg.titleId),
            deletePkg,
            signal: controller.signal,
            onProgress: (fraction) =>
              this.updateExtractionProgress(
                (doneSize + fraction * pkg.size) / totalSize
              ),
          });

        if (pkg.kind === "game") {
          gameDirectories.set(pkg.titleId, (await install()).gameDirectory);
        } else {
          // An update that does not fit (wrong game, not newer) is kept, and
          // the game it came with still finishes extracting.
          await install().catch((error) => {
            if (
              error instanceof Ps4PkgError &&
              (error.code === "keys_unavailable" || error.code === "cancelled")
            ) {
              throw error;
            }
            logger.warn(
              `[GameFilesManager] Skipped PS4 update PKG ${pkg.pkgPath}`,
              error
            );
          });
        }
        doneSize += pkg.size;
        this.updateExtractionProgress(doneSize / totalSize, true);
      }

      const sourceWasPkg = (await getPathType(sourcePath)) === "missing";
      const extractedGame = gameDirectories.values().next().value;
      if (sourceWasPkg && extractedGame) {
        const current = await downloadsSublevel.get(this.gameKey);
        if (current) {
          await downloadsSublevel.put(this.gameKey, {
            ...current,
            folderName: path.relative(current.downloadPath, extractedGame),
          });
        }
      } else if (!deletePkg) {
        // The download still points at the kept PKG, which the disc scan
        // cannot use, so the extracted folders are linked as discs here.
        const { linkExtractedDisc } = await import(
          "@main/events/emulators/ps4-pkg-actions"
        );
        for (const [titleId, folder] of gameDirectories) {
          const pkg = pkgs.find((candidate) => candidate.titleId === titleId);
          if (pkg) {
            await linkExtractedDisc(
              this.shop,
              this.objectId,
              pkg.pkgPath,
              folder,
              titleId
            );
          }
        }
      }

      return true;
    } catch (error) {
      if (error instanceof Ps4PkgError && error.code === "cancelled") {
        await this.resetExtractingState();
        return false;
      }
      const keysUnavailable =
        error instanceof Ps4PkgError && error.code === "keys_unavailable";
      await this.setExtractionFailedState(
        error,
        currentPkg,
        keysUnavailable ? { reason: "pkg-keys-unavailable" } : null
      );
      return false;
    } finally {
      if (GameFilesManagerLayer2.ps4Extractions.get(this.gameKey) === controller) {
        GameFilesManagerLayer2.ps4Extractions.delete(this.gameKey);
      }
    }
  }

  protected quoteLinuxExecArg(value: string) {
    return `"${value.replaceAll('"', '\\"')}"`;
  }

  protected getShortcutArguments(deepLink: string) {
    const deepLinkArgument =
      process.platform === "linux"
        ? this.quoteLinuxExecArg(deepLink)
        : deepLink;

    if (process.defaultApp && process.argv.length >= 2) {
      const appEntry = path.resolve(process.argv[1]);
      const appEntryArgument =
        process.platform === "linux"
          ? this.quoteLinuxExecArg(appEntry)
          : appEntry;

      return `${appEntryArgument} ${deepLinkArgument}`;
    }

    return deepLinkArgument;
  }

  protected isValidIconUrl(url: string | null | undefined): url is string {
    return (
      !!url &&
      (url.startsWith("http://") ||
        url.startsWith("https://") ||
        url.startsWith("local:"))
    );
  }

  protected isIcoUrl(url: string): boolean {
    return url.toLowerCase().endsWith(".ico");
  }

  protected async downloadGameIcon(): Promise<string | null> {
    if (this.shop === "custom") {
      return null;
    }

    const iconDir = path.join(ASSETS_PATH, `${this.shop}-${this.objectId}`);
    const iconPath = path.join(iconDir, "icon.ico");

    try {
      if (fs.existsSync(iconPath)) {
        return iconPath;
      }
    } catch {
      // Ignore fs errors
    }

    const game = await gamesSublevel.get(this.gameKey);
    const assets = await getGameAssets(this.objectId, this.shop);

    const iconUrls = [
      assets?.iconUrl,
      game?.iconUrl,
      assets?.coverImageUrl,
    ].filter(this.isValidIconUrl);

    if (iconUrls.length === 0) {
      logger.warn(
        `[GameFilesManager] No valid icon URLs found for: ${this.objectId}`
      );
      return null;
    }

    fs.mkdirSync(iconDir, { recursive: true });

    for (const iconUrl of iconUrls) {
      try {
        logger.log(
          `[GameFilesManager] Trying to download icon from: ${iconUrl}`
        );
        let imageBuffer: Buffer;
        if (iconUrl.startsWith("local:")) {
          imageBuffer = await fs.promises.readFile(
            iconUrl.slice("local:".length)
          );
        } else {
          const response = await axios.get(iconUrl, {
            responseType: "arraybuffer",
          });
          imageBuffer = Buffer.from(response.data);
        }

        // If source is already ICO, use it directly
        if (this.isIcoUrl(iconUrl)) {
          fs.writeFileSync(iconPath, imageBuffer);
          logger.log(`[GameFilesManager] Copied ICO directly to: ${iconPath}`);
          return iconPath;
        }

        // Convert to square PNG (256x256 is standard for ICO), then to ICO
        const pngBuffer = await sharp(imageBuffer)
          .resize(256, 256, { fit: "cover" })
          .png()
          .toBuffer();
        const icoBuffer = await pngToIco(pngBuffer);
        fs.writeFileSync(iconPath, icoBuffer);

        logger.log(
          `[GameFilesManager] Successfully created icon at: ${iconPath}`
        );
        return iconPath;
      } catch (error) {
        logger.warn(
          `[GameFilesManager] Failed to convert icon from ${iconUrl}:`,
          error
        );
      }
    }

    logger.error(
      `[GameFilesManager] Failed to download/convert icon from any source: ${this.objectId}`
    );
    return null;
  }
}
