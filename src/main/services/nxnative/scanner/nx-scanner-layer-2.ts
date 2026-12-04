import fs from "node:fs";
import path from "node:path";
import type { NxPortedGame, NxRomFileItem, NxRomGame, SwitchGeneration } from "@types";
import { NxCompatibilityService } from "../nx-compatibility-service";
import { baseApplicationTitleId } from "../nx-core-parsers";
import { NxHubService } from "../nx-hub-service";
import { NxScannerServiceLayer1 } from "./nx-scanner-layer-1";
import { TID_BRACKET_RE, TID_LOOSE_RE, cleanGameTitle, readPlistJson, getDirSizeBytes, inspectNupMetadata } from "./nx-scanner-shared";

export class NxScannerServiceLayer2 extends NxScannerServiceLayer1 {
  public static async groupRomFiles(
    items: NxRomFileItem[],
    defaultGeneration: SwitchGeneration
  ): Promise<NxRomGame[]> {
    const groups = new Map<string, NxRomFileItem[]>();

    for (const item of items) {
      let tid = item.titleId;
      if (!tid) {
        const clean = cleanGameTitle(item.name);
        tid = await NxCompatibilityService.findTitleIdByName(clean);
      }

      const baseTid = tid
        ? (baseApplicationTitleId(tid) ?? tid.toUpperCase())
        : null;
      const key =
        baseTid ??
        `NAME:${NxCompatibilityService.strictAlphaNum(cleanGameTitle(item.name)) || item.path}`;

      const list = groups.get(key) || [];
      list.push({ ...item, titleId: tid });
      groups.set(key, list);
    }

    const romGames: NxRomGame[] = [];
    for (const [key, files] of groups.entries()) {
      const baseFile =
        files.find((f) => f.type === "base" || f.type === "switch2Dump") ||
        files[0];
      const titleId = key.startsWith("NAME:") ? null : key;
      const nupExtras = files.reduce(
        (acc, file) => {
          if (file.path.toLowerCase().endsWith(".nup")) {
            const meta = inspectNupMetadata(file.path);
            if (meta) {
              acc.updates += meta.updateCount;
              acc.dlcs += meta.dlcCount;
            }
          }
          return acc;
        },
        { updates: 0, dlcs: 0 }
      );
      const updateCount =
        files.filter((f) => f.type === "update").length + nupExtras.updates;
      const dlcCount =
        files.filter((f) => f.type === "dlc").length + nupExtras.dlcs;
      const totalSizeBytes = files.reduce((acc, f) => acc + f.sizeBytes, 0);

      const isSwitch2 =
        Boolean(titleId?.startsWith("0400")) ||
        baseFile.type === "switch2Dump" ||
        defaultGeneration === "switch2";
      const isNup = files.some((f) => f.path.toLowerCase().endsWith(".nup"));
      const isDumpFolder =
        fs.existsSync(baseFile.path) &&
        fs.statSync(baseFile.path).isDirectory();

      const folderPath = isDumpFolder
        ? baseFile.path
        : path.dirname(baseFile.path);
      const displayName = cleanGameTitle(baseFile.name) || baseFile.name;

      romGames.push({
        id:
          titleId ||
          `rom_${NxCompatibilityService.strictAlphaNum(displayName)}`,
        name: displayName,
        titleId,
        generation: isSwitch2 ? "switch2" : "switch1",
        folderPath,
        baseFilePath: baseFile.path,
        files,
        updateCount,
        dlcCount,
        totalSizeBytes,
        isNup,
        isDumpFolder,
      });
    }

    return romGames.sort((a, b) => a.name.localeCompare(b.name));
  }

  protected static async resolvePortTitleId(
    rawTitleId: string | null,
    bundleId: string | null,
    filename: string,
    gameName: string
  ): Promise<string | null> {
    let candidate = rawTitleId?.trim().toUpperCase() || null;
    if (!candidate && bundleId) {
      const m = TID_LOOSE_RE.exec(bundleId);
      if (m?.[1]) candidate = m[1].toUpperCase();
    }
    if (!candidate) {
      const m = TID_BRACKET_RE.exec(filename) || TID_LOOSE_RE.exec(filename);
      if (m?.[1]) candidate = m[1].toUpperCase();
    }
    if (!candidate) {
      candidate = await NxCompatibilityService.findTitleIdByName(gameName);
    }
    if (!candidate) return null;
    return baseApplicationTitleId(candidate) ?? candidate.toUpperCase();
  }

  protected static async parsePortedMacApp(
    appPath: string
  ): Promise<NxPortedGame | null> {
    const plistPath = path.join(appPath, "Contents", "Info.plist");
    const plist = readPlistJson(plistPath);
    const hasDmhost = fs.existsSync(
      path.join(appPath, "Contents", "MacOS", "dmhost")
    );
    const dmTitleId =
      typeof plist?.DMTitleID === "string" ? plist.DMTitleID.trim() : null;

    if (!hasDmhost && !dmTitleId) return null;

    const bundleId =
      typeof plist?.CFBundleIdentifier === "string"
        ? plist.CFBundleIdentifier
        : null;
    const version =
      typeof plist?.CFBundleShortVersionString === "string"
        ? plist.CFBundleShortVersionString
        : null;

    let name = path.basename(appPath, ".app");
    if (
      typeof plist?.CFBundleDisplayName === "string" &&
      plist.CFBundleDisplayName
    ) {
      name = plist.CFBundleDisplayName;
    } else if (typeof plist?.CFBundleName === "string" && plist.CFBundleName) {
      name = plist.CFBundleName;
    }

    const titleId = await this.resolvePortTitleId(
      dmTitleId,
      bundleId,
      path.basename(appPath),
      name
    );

    let mtime = Date.now();
    try {
      mtime = fs.statSync(appPath).mtimeMs;
    } catch {
      // ignore
    }

    const generation: SwitchGeneration = titleId?.startsWith("0400")
      ? "switch2"
      : "switch1";

    return {
      name,
      appPath,
      platform: "macApp",
      titleId,
      bundleId,
      version,
      sizeBytes: getDirSizeBytes(appPath, 1),
      generation,
      modificationDate: mtime,
    };
  }

  protected static async parseHubIpaGames(
    ipaPath: string
  ): Promise<NxPortedGame[]> {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(ipaPath);
      if (!stat.isFile()) return [];
    } catch {
      return [];
    }

    try {
      const library = await NxHubService.loadShellLibrary();
      if (!library?.games || library.games.length === 0) {
        return [];
      }

      const results: NxPortedGame[] = [];
      for (const g of library.games) {
        if (!g.titleID) continue;
        const tid = g.titleID.trim().toUpperCase();
        results.push({
          name: g.name || "NxN Launcher",
          appPath: ipaPath,
          platform: "ios",
          titleId: tid,
          bundleId: library.bundleID || "com.rennan.nxnative.hub",
          version: "1.0",
          sizeBytes: stat.size,
          generation: tid.startsWith("0400") ? "switch2" : "switch1",
          modificationDate: stat.mtimeMs,
        });
      }
      return results;
    } catch {
      return [];
    }
  }
}
