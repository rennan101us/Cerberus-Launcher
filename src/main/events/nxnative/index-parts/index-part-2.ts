import fs from "node:fs";
import path from "node:path";
import type { NxRomGame } from "@types";
import { registerEvent } from "../../register-event";
import { downloadsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { NxPathsService } from "@main/services/nxnative/nx-paths";
import { NxScannerService } from "@main/services/nxnative/nx-scanner-service";
import { NxHubService } from "@main/services/nxnative/nx-hub-service";

registerEvent(
  "nxGetRomDetailsForGame",
  async (_e, shop: "switch1" | "switch2", objectId: string) => {
    const gameKey = levelKeys.game(shop, objectId);
    let game = await gamesSublevel.get(gameKey).catch(() => null);
    let roms = NxScannerService.getCachedRomGames();
    if (roms.length === 0) {
      const scan = await NxScannerService.scanAndSyncToLibrary();
      roms = scan.roms;
      game = (await gamesSublevel.get(gameKey).catch(() => null)) ?? game;
    }

    const tid = (game?.switchTitleId || objectId).toUpperCase();
    const normGameTitle = (game?.title || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");

    let matched: NxRomGame | null =
      roms.find((r) => r.titleId?.toUpperCase() === tid) ||
      roms.find(
        (r) => game?.switchRomPath && r.folderPath === game.switchRomPath
      ) ||
      (normGameTitle.length >= 4
        ? roms.find((r) => {
            const normRom = r.name
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "")
              .toLowerCase()
              .replace(/[^a-z0-9]/g, "");
            return (
              normRom === normGameTitle ||
              normRom.includes(normGameTitle) ||
              normGameTitle.includes(normRom)
            );
          }) || null
        : null);

    // If not found in cached ROMs, run a fresh scan (discovers /Volumes/Nintendo/Games)
    if (!matched) {
      const scan = await NxScannerService.scanAndSyncToLibrary();
      roms = scan.roms;
      game = (await gamesSublevel.get(gameKey).catch(() => null)) ?? game;
      matched =
        roms.find((r) => r.titleId?.toUpperCase() === tid) ||
        roms.find(
          (r) => game?.switchRomPath && r.folderPath === game.switchRomPath
        ) ||
        (normGameTitle.length >= 4
          ? roms.find((r) => {
              const normRom = r.name
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .toLowerCase()
                .replace(/[^a-z0-9]/g, "");
              return (
                normRom === normGameTitle ||
                normRom.includes(normGameTitle) ||
                normGameTitle.includes(normRom)
              );
            }) || null
          : null);
    }

    // Fallback: inspect download destination if downloaded or in progress
    if (!matched) {
      const dl = await downloadsSublevel.get(gameKey).catch(() => null);
      if (dl?.downloadPath) {
        const candidateDir = dl.folderName
          ? path.join(dl.downloadPath, dl.folderName)
          : dl.downloadPath;
        if (fs.existsSync(candidateDir)) {
          const isRomFile = /\.(nsp|nsz|xci|nup)$/i.test(candidateDir);
          const folder = isRomFile ? path.dirname(candidateDir) : candidateDir;
          const items = NxScannerService.scanRomDirectory(folder, shop);
          const found =
            items.find((i) => i.titleId?.toUpperCase() === tid) || items[0];
          if (found) {
            matched = {
              id: `${shop}_${found.titleId || tid}`,
              titleId: found.titleId || tid,
              name: found.name || game?.title || path.basename(candidateDir),
              generation: shop,
              folderPath: folder,
              baseFilePath: found.path,
              files: [found],
              updateCount: 0,
              dlcCount: 0,
              totalSizeBytes: found.sizeBytes,
              isNup: found.path.toLowerCase().endsWith(".nup"),
              isDumpFolder: false,
            };
          } else if (isRomFile) {
            const stat = fs.statSync(candidateDir);
            const fileItem = {
              path: candidateDir,
              name: path.basename(candidateDir),
              sizeBytes: stat.size,
              type: "base" as const,
              titleId: tid,
              versionString: "1.0.0",
            };
            matched = {
              id: `${shop}_${tid}`,
              titleId: tid,
              name: game?.title || path.basename(candidateDir),
              generation: shop,
              folderPath: folder,
              baseFilePath: candidateDir,
              files: [fileItem],
              updateCount: 0,
              dlcCount: 0,
              totalSizeBytes: stat.size,
              isNup: candidateDir.toLowerCase().endsWith(".nup"),
              isDumpFolder: false,
            };
          }
        }
      }
    }

    // Fallback: resolve existing <TitleID>_build, .ipa, .app, or MobileHub framework
    if (!matched) {
      const [outputDir, stagingDir, hubDirs] = await Promise.all([
        NxPathsService.getOutputDirectory(),
        NxPathsService.getStagingDirectory(),
        NxHubService.getHubDirectories(),
      ]);

      const candidateBuildDirs = [
        path.join(outputDir, `${tid}_build`),
        path.join(stagingDir, `${tid}_build`),
        path.join("/Volumes/Nintendo/Games/Switch 1", `${tid}_build`),
        path.join("/Volumes/Nintendo/Games", `${tid}_build`),
      ];
      const existingBuildDir =
        candidateBuildDirs.find((d) => fs.existsSync(d)) || null;

      let existingIpaPath =
        game?.switchPortedIpaPath && fs.existsSync(game.switchPortedIpaPath)
          ? game.switchPortedIpaPath
          : null;
      if (!existingIpaPath && fs.existsSync(outputDir)) {
        for (const entry of fs.readdirSync(outputDir)) {
          if (entry.startsWith("._") || !entry.toLowerCase().endsWith(".ipa")) {
            continue;
          }
          if (entry.toLowerCase() === "nxn launcher.ipa") continue;
          const normEntry = entry
            .slice(0, -4)
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "");
          if (
            entry.toUpperCase().includes(tid) ||
            (normGameTitle.length >= 4 &&
              (normEntry === normGameTitle ||
                normEntry.includes(normGameTitle) ||
                normGameTitle.includes(normEntry)))
          ) {
            existingIpaPath = path.join(outputDir, entry);
            break;
          }
        }
      }

      const existingAppPath =
        (game?.switchPortedAppPath &&
          fs.existsSync(game.switchPortedAppPath) &&
          game.switchPortedAppPath) ||
        (game?.executablePath &&
          fs.existsSync(game.executablePath) &&
          game.executablePath) ||
        null;

      const existingHubFwPath = path.join(
        hubDirs.frameworksDir,
        `DmGame${tid}.framework`
      );
      const hasHubFw = fs.existsSync(existingHubFwPath);

      const fallbackSource =
        (game?.switchRomPath &&
          fs.existsSync(game.switchRomPath) &&
          game.switchRomPath) ||
        existingBuildDir ||
        existingIpaPath ||
        existingAppPath ||
        (hasHubFw ? existingHubFwPath : null);

      if (fallbackSource) {
        let sizeBytes = game?.romSizeBytes || game?.installedSizeInBytes || 0;
        if (!sizeBytes) {
          try {
            const st = fs.statSync(fallbackSource);
            if (!st.isDirectory()) sizeBytes = st.size;
          } catch {
            // ignore
          }
        }
        matched = {
          id: tid,
          name: game?.title || tid,
          titleId: tid,
          baseFilePath: fallbackSource,
          folderPath: fallbackSource,
          files: [],
          updateCount: 0,
          dlcCount: 0,
          totalSizeBytes: sizeBytes,
          isNup: fallbackSource.toLowerCase().endsWith(".nup"),
          isDumpFolder: Boolean(
            existingBuildDir || existingIpaPath || hasHubFw || existingAppPath
          ),
          generation: shop,
        };
      }
    }

    return {
      rom: matched,
      game,
    };
  }
);
