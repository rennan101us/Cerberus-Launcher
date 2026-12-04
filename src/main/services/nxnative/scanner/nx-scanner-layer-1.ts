import fs from "node:fs";
import path from "node:path";
import type { NxPortedGame, NxRomFileItem, NxRomGame, SwitchGeneration } from "@types";
import { ALLOWED_ROM_EXTS, SKIPPED_DIRS, TID_BRACKET_RE, TID_LOOSE_RE, VERSION_RE, getDirSizeBytes, extractTitleIdFromPFS0, inspectNupMetadata, extractProgramIdFromNpdm } from "./nx-scanner-shared";

export class NxScannerServiceLayer1 {
  protected static cachedRomGames: NxRomGame[] = [];

  protected static cachedPortedGames: NxPortedGame[] = [];

  public static getCachedRomGames(): NxRomGame[] {
    return this.cachedRomGames;
  }

  public static getCachedPortedGames(): NxPortedGame[] {
    return this.cachedPortedGames;
  }

  protected static inspectRomFile(
    filePath: string,
    sizeBytes: number,
    defaultGeneration: SwitchGeneration
  ): NxRomFileItem | null {
    const filename = path.basename(filePath);
    if (filename.startsWith("._")) return null;
    const ext = path.extname(filename).toLowerCase();
    if (!ALLOWED_ROM_EXTS.has(ext)) return null;

    const tidFromName =
      (TID_BRACKET_RE.exec(filename) ||
        TID_LOOSE_RE.exec(filename))?.[1]?.toUpperCase() || null;
    const nupMeta = ext === ".nup" ? inspectNupMetadata(filePath) : null;
    const pfs0Tid =
      !tidFromName && ext !== ".nup" ? extractTitleIdFromPFS0(filePath) : null;
    const titleId = tidFromName ?? nupMeta?.titleId ?? pfs0Tid ?? null;

    const verMatch = VERSION_RE.exec(filename);
    const versionString = verMatch ? `v${verMatch[1] || verMatch[2]}` : null;

    const lower = filename.toLowerCase();
    const parentLower = path.basename(path.dirname(filePath)).toLowerCase();

    let type: NxRomFileItem["type"] = "base";
    if (ext === ".nup") {
      type =
        titleId?.startsWith("0400") ||
        defaultGeneration === "switch2" ||
        lower.includes("switch 2") ||
        lower.includes("switch2")
          ? "switch2Dump"
          : "base";
    } else if (titleId) {
      const low = Number.parseInt(titleId.slice(-3), 16);
      if (low === 0x000) type = "base";
      else if (low === 0x800) type = "update";
      else type = "dlc";
    } else if (lower.includes("dlc") || parentLower.includes("dlc")) {
      type = "dlc";
    } else if (
      lower.includes("update") ||
      lower.includes("patch") ||
      parentLower.includes("update")
    ) {
      type = "update";
    } else {
      type = defaultGeneration === "switch2" ? "switch2Dump" : "base";
    }

    return {
      path: filePath,
      name: filename,
      sizeBytes,
      type,
      titleId,
      versionString,
    };
  }

  public static scanRomDirectory(
    dirPath: string,
    defaultGeneration: SwitchGeneration
  ): NxRomFileItem[] {
    if (!dirPath || !fs.existsSync(dirPath)) return [];
    const results: NxRomFileItem[] = [];

    const resolveDumpNpdm = (d: string): string | null => {
      const baseNpdm = path.join(d, "base", "exefs", "main.npdm");
      if (fs.existsSync(baseNpdm)) return baseNpdm;
      const flatNpdm = path.join(d, "exefs", "main.npdm");
      if (fs.existsSync(flatNpdm)) return flatNpdm;
      return null;
    };

    const walk = (current: string, depth: number) => {
      if (depth > 5) return;
      let stat: fs.Stats;
      try {
        stat = fs.statSync(current);
      } catch {
        return;
      }

      if (!stat.isDirectory()) {
        const item = this.inspectRomFile(current, stat.size, defaultGeneration);
        if (item) results.push(item);
        return;
      }

      const npdmPath = resolveDumpNpdm(current);
      if (npdmPath) {
        const name = path.basename(current);
        const npdmTid = extractProgramIdFromNpdm(npdmPath);
        const nameTid =
          (TID_BRACKET_RE.exec(name) ||
            TID_LOOSE_RE.exec(name))?.[1]?.toUpperCase() || null;
        results.push({
          path: current,
          name,
          sizeBytes: getDirSizeBytes(current, 0),
          type: "switch2Dump",
          titleId: npdmTid ?? nameTid,
          versionString: null,
        });
        return;
      }

      let entries: string[];
      try {
        entries = fs.readdirSync(current);
      } catch {
        return;
      }

      for (const entry of entries) {
        if (entry.startsWith(".") || entry.startsWith("._")) continue;
        const full = path.join(current, entry);
        let childStat: fs.Stats;
        try {
          childStat = fs.statSync(full);
        } catch {
          continue;
        }
        if (childStat.isDirectory()) {
          const lower = entry.toLowerCase();
          if (
            SKIPPED_DIRS.has(lower) ||
            lower.endsWith("_build") ||
            lower.endsWith("-work") ||
            lower.endsWith("_survey") ||
            lower.endsWith(".app") ||
            lower.endsWith(".framework") ||
            lower.startsWith("patched_")
          ) {
            continue;
          }
          walk(full, depth + 1);
        } else {
          const item = this.inspectRomFile(
            full,
            childStat.size,
            defaultGeneration
          );
          if (item) results.push(item);
        }
      }
    };

    walk(dirPath, 0);
    return results;
  }
}
