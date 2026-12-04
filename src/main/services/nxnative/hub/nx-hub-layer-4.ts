import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { NxPathsService } from "../nx-paths";
import { NxHubServiceLayer3 } from "./nx-hub-layer-3";
import { execFileAsync } from "./nx-hub-shared";

export class NxHubServiceLayer4 extends NxHubServiceLayer3 {
  protected static async locateRomfsImage(params: {
    titleId: string;
    gameTitle: string;
    stagingDir: string;
    outputDir: string;
    gameDirectory: string;
  }): Promise<string | null> {
    const tid = params.titleId.toUpperCase();
    const cleanName = params.gameTitle.replace(/\[[^\]]+\]/g, "").trim();
    const normTitle = cleanName
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    const candidates: string[] = [];

    const sourceParent =
      params.gameDirectory &&
      /\.(ipa|app|nsp|nsz|xci|nup)$/i.test(params.gameDirectory)
        ? path.dirname(params.gameDirectory)
        : params.gameDirectory;

    const searchRoots = Array.from(
      new Set(
        [
          params.stagingDir,
          sourceParent,
          params.outputDir,
          "/Volumes/Nintendo/Games",
          "/Volumes/Nintendo/Games/Switch 1",
        ].filter(Boolean)
      )
    );

    for (const root of searchRoots) {
      if (!root || !fs.existsSync(root)) continue;
      const buildDir = root.toUpperCase().endsWith(`${tid}_BUILD`)
        ? root
        : path.join(root, `${tid}_build`);
      const extractDir = path.join(buildDir, "extract");
      if (fs.existsSync(extractDir)) {
        try {
          const vers = fs
            .readdirSync(extractDir)
            .filter((v) => !v.startsWith("."));
          for (const v of vers) {
            candidates.push(path.join(extractDir, v, "RomFS.img"));
            candidates.push(path.join(extractDir, v, "romfs.img"));
          }
        } catch {
          // ignore
        }
      }
      candidates.push(path.join(buildDir, "RomFS.img"));
      candidates.push(path.join(buildDir, "romfs.img"));

      // Also inspect subdirectories of root (e.g. stagingDir/<gameName>/<tid>_build)
      try {
        const entries = fs.readdirSync(root, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
          const subDir = path.join(root, entry.name);
          const subBuild = path.join(subDir, `${tid}_build`);
          if (fs.existsSync(subBuild)) {
            candidates.push(path.join(subBuild, "RomFS.img"));
            candidates.push(path.join(subBuild, "romfs.img"));
            const subExtract = path.join(subBuild, "extract");
            if (fs.existsSync(subExtract)) {
              for (const v of fs.readdirSync(subExtract)) {
                candidates.push(path.join(subExtract, v, "RomFS.img"));
                candidates.push(path.join(subExtract, v, "romfs.img"));
              }
            }
          }
          candidates.push(path.join(subDir, "RomFS.img"));
          candidates.push(path.join(subDir, "romfs.img"));
        }
      } catch {
        // ignore
      }
      if (cleanName) {
        candidates.push(path.join(root, `${cleanName}.romfs.img`));
        candidates.push(
          path.join(
            root,
            `${cleanName}.app`,
            "Contents",
            "Resources",
            "romfs.img"
          )
        );
      }
      candidates.push(path.join(root, `${tid}.romfs.img`));

      // Fuzzy match *.romfs.img in root
      try {
        for (const entry of fs.readdirSync(root)) {
          if (
            entry.startsWith("._") ||
            !entry.toLowerCase().endsWith(".romfs.img")
          ) {
            continue;
          }
          const stemNorm = entry
            .slice(0, -".romfs.img".length)
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "");
          if (
            entry.toUpperCase().includes(tid) ||
            (normTitle.length >= 4 &&
              (stemNorm === normTitle ||
                stemNorm.includes(normTitle) ||
                normTitle.includes(stemNorm)))
          ) {
            candidates.push(path.join(root, entry));
          }
        }
      } catch {
        // ignore
      }
    }

    if (
      params.gameDirectory &&
      params.gameDirectory.toLowerCase().endsWith(".app")
    ) {
      candidates.push(
        path.join(params.gameDirectory, "Contents", "Resources", "romfs.img")
      );
    }

    for (const c of candidates) {
      try {
        if (fs.existsSync(c) && fs.statSync(c).size > 0) {
          return c;
        }
      } catch {
        // ignore
      }
    }

    // Fallback: if an .ipa exists, unpack Payload/*.app/romfs.img directly
    let ipaCandidate: string | null = null;
    if (
      params.gameDirectory &&
      params.gameDirectory.toLowerCase().endsWith(".ipa") &&
      fs.existsSync(params.gameDirectory)
    ) {
      ipaCandidate = params.gameDirectory;
    } else if (fs.existsSync(params.outputDir)) {
      for (const entry of fs.readdirSync(params.outputDir)) {
        if (entry.startsWith("._") || !entry.toLowerCase().endsWith(".ipa")) {
          continue;
        }
        const stemNorm = entry
          .slice(0, -4)
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");
        if (
          entry.toUpperCase().includes(tid) ||
          (normTitle.length >= 4 &&
            (stemNorm === normTitle ||
              stemNorm.includes(normTitle) ||
              normTitle.includes(stemNorm)))
        ) {
          ipaCandidate = path.join(params.outputDir, entry);
          break;
        }
      }
    }

    if (ipaCandidate && fs.existsSync(ipaCandidate)) {
      const targetRomfs = path.join(
        params.outputDir,
        `${cleanName || tid}.romfs.img`
      );
      const unpackTmpBase = await NxPathsService.getTempDirectory(
        params.stagingDir
      );
      const tmpUnpack = await fsp.mkdtemp(
        path.join(unpackTmpBase, "cerberus_romfs_unpack_")
      );
      try {
        await execFileAsync(
          "/usr/bin/unzip",
          [
            "-j",
            "-o",
            ipaCandidate,
            "Payload/*.app/romfs.img",
            "-d",
            tmpUnpack,
          ],
          { timeout: 180_000 }
        );
        const unpacked = path.join(tmpUnpack, "romfs.img");
        if (fs.existsSync(unpacked) && fs.statSync(unpacked).size > 0) {
          await fsp.rename(unpacked, targetRomfs);
          return targetRomfs;
        }
      } catch {
        // ignore unpack failure
      } finally {
        await fsp
          .rm(tmpUnpack, { recursive: true, force: true })
          .catch(() => {});
      }
    }

    return null;
  }
}
