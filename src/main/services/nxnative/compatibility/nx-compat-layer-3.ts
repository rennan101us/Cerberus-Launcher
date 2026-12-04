import fs from "node:fs";
import path from "node:path";
import type { NxCompatibleGame } from "@types";
import { NxCompatibilityServiceLayer2 } from "./nx-compat-layer-2";
import type { AndroidCompatEntry, ArtworkEntry } from "./nx-compat-shared";

export class NxCompatibilityServiceLayer3 extends NxCompatibilityServiceLayer2 {
  public static parseNxnativeMarkdown(
    markdown: string,
    addedTimestamps: Record<string, number>,
    artworkDb: Record<string, ArtworkEntry>,
    nxnativePath?: string
  ): NxCompatibleGame[] {
    const items: NxCompatibleGame[] = [];
    const sortedTs = Object.values(addedTimestamps).sort((a, b) => b - a);
    const newThreshold =
      sortedTs.length >= 15 ? sortedTs[14] : sortedTs[sortedTs.length - 1] || 1;

    const regex =
      /^\|\s*\[([^\]]+)\]\(([^)]+)\)\s*\|\s*`?([0-9A-Fa-f]{16})`?\s*\|\s*([^|]+)\s*\|\s*([^|]+)\s*\|\s*([^|]+)\s*\|\s*([^|]+)\s*\|/gm;

    let match: RegExpExecArray | null;
    while ((match = regex.exec(markdown)) !== null) {
      const title = match[1].trim();
      const relPath = match[2].trim();
      const titleId = match[3].trim().toUpperCase();
      const versionTested = match[4].trim();
      const sdk = match[5].trim();
      const engine = match[6].trim();
      const graphicsApi = match[7].trim();

      const isSwitch2 = titleId.startsWith("0400");
      const verLower = versionTested.toLowerCase();
      const iosBlocked =
        verLower.includes("ios address space") ||
        verLower.includes("mac only") ||
        verLower.includes("mac-only");

      const specs = this.resolveSpecs(
        titleId,
        engine,
        versionTested,
        nxnativePath
      );
      const addedTs = addedTimestamps[titleId] || 0;
      const { art, coverUrl } = this.resolveArtworkCoverFromMap(
        titleId,
        artworkDb
      );

      const githubUrl =
        relPath.startsWith("http://") || relPath.startsWith("https://")
          ? relPath
          : `https://github.com/seedds/nxnative/blob/main/dm/games/${relPath}`;

      items.push({
        id: titleId,
        title,
        titleId,
        generation: isSwitch2 ? "switch2" : "switch1",
        versionTested,
        sdk,
        engine,
        graphicsApi,
        readmeRelPath: relPath,
        githubUrl,
        macReq: specs.macReq,
        iosReq: specs.iosReq,
        androidReq: "",
        androidGpuTier: "",
        storageReq: specs.storageReq,
        minRamGB: specs.minRamGB,
        minChipTier: specs.minChipTier,
        isNew: addedTs > 0 && addedTs >= newThreshold,
        addedTimestamp: addedTs,
        isMacSupported: true,
        isIosSupported: !isSwitch2 && !iosBlocked,
        isIpadOsSupported: !isSwitch2 && !iosBlocked,
        isAndroidSupported: false,
        coverUrl,
        genres: Array.isArray(art?.category) ? art.category : [],
        cloudSources: [],
      });
    }
    return items;
  }

  public static parseNx2AndroidMarkdown(
    markdown: string
  ): AndroidCompatEntry[] {
    let sectionText = markdown;
    const startIdx = markdown.indexOf("## Games");
    if (startIdx >= 0) {
      const tail = markdown.slice(startIdx + 8);
      const endIdx = tail.indexOf("\n## ");
      sectionText = endIdx >= 0 ? tail.slice(0, endIdx) : tail;
    }

    const pattern = /!\[[^\]]*\]\([^)]+\)<br>([^<\n]+)<br><sub>([^<]+)<\/sub>/g;
    const results: AndroidCompatEntry[] = [];
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(sectionText)) !== null) {
      const rawTitle = match[1].trim();
      const rawSub = match[2].replace(/`/g, "").trim();
      if (!rawTitle) continue;

      const subLower = rawSub.toLowerCase();
      let gpuTier = "Snapdragon 8 Gen 2/3 (Adreno 740/750)";
      if (
        subLower.includes("adreno 830") ||
        subLower.includes("snapdragon 8 elite")
      ) {
        gpuTier = "Snapdragon 8 Elite (Adreno 830)";
      } else if (
        subLower.includes("adreno 640") ||
        subLower.includes("adreno 6xx")
      ) {
        gpuTier = "Snapdragon Mid (Adreno 6xx/7xx)";
      } else if (subLower.includes("xclipse")) {
        gpuTier = "Exynos Xclipse (AMD RDNA)";
      }

      const parts = rawSub.split(" · ");
      const conciseVer = parts.slice(0, 2).join(" · ").trim() || "nx2android";

      results.push({
        title: rawTitle,
        versionSummary: conciseVer,
        gpuTier,
        androidReq: `Android: ${gpuTier}`,
      });
    }
    return results;
  }

  protected static loadLocalNx2AndroidTitleIdMap(
    nx2aPath: string
  ): Record<string, string> {
    const map: Record<string, string> = {};
    const gamesDir = path.join(nx2aPath, "nxnative", "dm", "games");
    if (!fs.existsSync(gamesDir)) return map;
    try {
      for (const dir of fs.readdirSync(gamesDir)) {
        const tid = dir.toUpperCase();
        if (tid.length !== 16) continue;
        const tsv = path.join(gamesDir, dir, "game.tsv");
        if (!fs.existsSync(tsv)) continue;
        const content = fs.readFileSync(tsv, "utf8");
        for (const line of content.split(/\r?\n/)) {
          if (line.startsWith("name\t")) {
            const rawName = line.slice(5).trim();
            const norm = this.strictAlphaNum(rawName);
            if (norm) map[norm] = tid;
            const ascii = rawName.replace(/[^A-Za-z0-9:\-' ]/g, " ").trim();
            const asciiNorm = this.strictAlphaNum(ascii);
            if (asciiNorm && !map[asciiNorm]) map[asciiNorm] = tid;
            break;
          }
        }
      }
    } catch {
      // ignore
    }
    return map;
  }
}
