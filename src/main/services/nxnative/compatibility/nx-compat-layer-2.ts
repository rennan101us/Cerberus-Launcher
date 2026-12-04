import fs from "node:fs";
import path from "node:path";
import { NxCompatibilityServiceLayer1 } from "./nx-compat-layer-1";

export class NxCompatibilityServiceLayer2 extends NxCompatibilityServiceLayer1 {
  protected static resolveSpecs(
    titleId: string,
    engine: string,
    versionTested: string,
    nxnativePath?: string
  ): {
    macReq: string;
    iosReq: string;
    storageReq: string;
    minRamGB: number;
    minChipTier: string;
  } {
    const tid = titleId.toUpperCase();
    const isSwitch2 = tid.startsWith("0400");
    const engLower = engine.toLowerCase();
    const verLower = versionTested.toLowerCase();
    const isUnreal = engLower.includes("unreal");

    const candidateGameDirs = [
      nxnativePath ? path.join(nxnativePath, "dm", "games", tid) : "",
    ].filter(Boolean);

    const baseDir = candidateGameDirs.find((d) => fs.existsSync(d)) || "";
    const tsvPath = baseDir ? path.join(baseDir, "game.tsv") : "";
    const readmePath = baseDir ? path.join(baseDir, "README.md") : "";

    let memReserve = 0x100000000n;
    let appPool = 0xcd500000n;
    let sysResource = 0n;
    let foundTsv = false;

    if (tsvPath && fs.existsSync(tsvPath)) {
      try {
        const tsvContent = fs.readFileSync(tsvPath, "utf8");
        foundTsv = true;
        for (const rawLine of tsvContent.split(/\r?\n/)) {
          const trimmed = rawLine.trim();
          if (!trimmed || trimmed.startsWith("#")) continue;
          const parts = trimmed.split("\t");
          if (parts.length < 2) continue;
          const key = parts[0].trim();
          const valStr = parts[1].split("#")[0].trim();
          const cleanHex = valStr.toLowerCase().replace(/^0x/, "");
          try {
            if (key === "mem_reserve") {
              memReserve = BigInt(`0x${cleanHex}`);
            } else if (key === "app_pool") {
              appPool = BigInt(`0x${cleanHex}`);
            } else if (key === "sys_resource") {
              sysResource = valStr.toLowerCase().startsWith("0x")
                ? BigInt(`0x${cleanHex}`)
                : BigInt(valStr);
            }
          } catch {
            // ignore unparsable row
          }
        }
      } catch {
        // ignore read error
      }
    }

    let storageReq = "HD: ~6 GB";
    let maxResidentGB: number | null = null;
    if (readmePath && fs.existsSync(readmePath)) {
      try {
        const rmContent = fs.readFileSync(readmePath, "utf8");
        const storageMatch = rmContent.match(
          /(?:IPA|RomFS|app|game)[^\n\r]{0,35}?(?:at about|is about|about|is)?\s*([0-9]+(?:\.[0-9]+)?)\s*GB/i
        );
        if (storageMatch?.[1]) {
          storageReq = `HD: ~${storageMatch[1]} GB`;
        }

        const resMatches = rmContent.matchAll(
          /([0-9]+(?:\.[0-9]+)?)\s*GB\s*(?:resident|of GPU)/gi
        );
        for (const m of resMatches) {
          const val = Number.parseFloat(m[1]);
          if (Number.isFinite(val)) {
            maxResidentGB = Math.max(maxResidentGB ?? 0, val);
          }
        }
      } catch {
        // ignore
      }
    }

    if (isSwitch2) {
      const s2Storage =
        storageReq === "HD: ~6 GB" ? "HD: ~10-16 GB" : storageReq;
      return {
        macReq: "Mac: 16 GB RAM (Apple M1+ • macOS 26.6+ Tahoe)",
        iosReq: "iPad M1+ / iPhone A18 Pro (Switch 2 Experimental)",
        storageReq: s2Storage,
        minRamGB: 16,
        minChipTier: "M1 / A18 Pro",
      };
    }

    let minRamGB = 8;
    if (foundTsv) {
      if (maxResidentGB !== null && maxResidentGB <= 1.35) {
        minRamGB = 4;
      } else if (
        appPool <= 0x40000000n ||
        (memReserve < 0x100000000n && sysResource === 0n)
      ) {
        minRamGB = 4;
      } else if (memReserve === 0x100000000n && sysResource === 0n) {
        if (maxResidentGB !== null && maxResidentGB >= 2.6) {
          minRamGB = 8;
        } else if (
          tid === "01007EF00011E000" ||
          tid === "0100E95004038000" ||
          tid === "0100FF500E34A000"
        ) {
          minRamGB = 8;
        } else {
          minRamGB = 6;
        }
      } else if (
        memReserve >= 0x140000000n ||
        sysResource >= 0x2000000n ||
        (isUnreal && sysResource > 0n)
      ) {
        if (appPool <= 0x80000000n) {
          minRamGB = 8;
        } else if (
          maxResidentGB !== null &&
          maxResidentGB <= 2.55 &&
          !isUnreal
        ) {
          minRamGB = 8;
        } else if (
          tid === "010015100B514000" ||
          tid === "0100ECD018EBE000" ||
          tid === "01009D901BC56000" ||
          tid === "010086A022444000"
        ) {
          minRamGB = 8;
        } else {
          minRamGB = 16;
        }
      } else {
        minRamGB = 8;
      }
    } else if (
      isUnreal ||
      engLower.includes("re engine") ||
      tid === "0100F2C0115B6000" ||
      verLower.includes("16gb")
    ) {
      minRamGB = 16;
    } else if (
      engLower.includes("unity") ||
      engLower.includes("godot") ||
      engLower.includes("monogame")
    ) {
      minRamGB = 4;
    }

    const a18OptimizedTitles = new Set([
      "0100FF500E34A000", // Xenoblade Chronicles: Definitive Edition
      "0100E95004038000", // Xenoblade Chronicles 2
      "0100B04011742000", // Monster Hunter Rise
      "0100965017338000", // Super Mario Party Jamboree
      "01001F5010DFA000", // Pokémon Legends: Arceus
      "0100A3D008C5C000", // Pokémon Scarlet
      "01006A800016E000", // Super Smash Bros. Ultimate
      "01004A4010FEA000", // Bayonetta 3
      "01002B00111A2000", // Hyrule Warriors: Age of Calamity
      "0100A3501946E000", // OCTOPATH TRAVELER II
      "01006C300E9F0000", // DRAGON QUEST XI S
    ]);

    let macReq: string;
    let iosReq: string;
    let minChipTier: string;

    switch (minRamGB) {
      case 4:
        macReq = "Mac: 4 GB+ RAM (Apple M1–M4 • macOS 26.6+ Tahoe)";
        iosReq = "iPhone A17 Pro+ / iPad M1+ (8 GB • iOS/iPadOS 26.0+)";
        minChipTier = "M1+ / A17 Pro+";
        if (storageReq === "HD: ~6 GB") storageReq = "HD: ~2-4 GB";
        break;
      case 6:
        macReq = "Mac: 6 GB+ RAM (Apple M1–M4 • macOS 26.6+ Tahoe)";
        iosReq = "iPhone A17 Pro+ / iPad M1+ (8 GB • iOS/iPadOS 26.0+)";
        minChipTier = "M1+ / A17 Pro+";
        break;
      case 8:
        macReq = "Mac: 8 GB+ RAM (Apple M1–M4 • macOS 26.6+ Tahoe)";
        if (
          isUnreal ||
          a18OptimizedTitles.has(tid) ||
          (maxResidentGB ?? 0) >= 2.75
        ) {
          iosReq = "iPhone A18+ / iPad M2+ (8 GB • iOS/iPadOS 26.0+)";
          minChipTier = "M1+ / A18+";
        } else {
          iosReq = "iPhone A17 Pro+ / iPad M1+ (8 GB • iOS/iPadOS 26.0+)";
          minChipTier = "M1+ / A17 Pro+";
        }
        if (storageReq === "HD: ~6 GB") storageReq = "HD: ~8-12 GB";
        break;
      default:
        macReq =
          "Mac: 16 GB+ RAM (Apple M1 Pro/Max ou M1–M4 16GB • macOS 26.6+ Tahoe)";
        iosReq = "iPhone A18 Pro / iPad M2+ (8 GB+ • iOS/iPadOS 26.0+)";
        minChipTier = "M1+ (16GB) / A18 Pro";
        if (storageReq === "HD: ~6 GB") storageReq = "HD: ~12-16 GB";
        break;
    }

    return {
      macReq,
      iosReq,
      storageReq,
      minRamGB,
      minChipTier,
    };
  }
}
