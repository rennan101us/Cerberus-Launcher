import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import type { NxPortedGame } from "@types";
import { NxCompatibilityService } from "../nx-compatibility-service";
import { baseApplicationTitleId, scoreSwitchTitleMatch } from "../nx-core-parsers";
import { NxScannerServiceLayer2 } from "./nx-scanner-layer-2";
import { cleanGameTitle, readPlistJson, readPlistJsonFromBuffer, computeIpaCompanionSizeBytes } from "./nx-scanner-shared";
import type { UnifiedSwitchGameBucket } from "./nx-scanner-shared";

export class NxScannerServiceLayer3 extends NxScannerServiceLayer2 {
  protected static async parsePortedIpa(
    ipaPath: string
  ): Promise<NxPortedGame | null> {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(ipaPath);
      if (!stat.isFile()) return null;
    } catch {
      return null;
    }

    let name = path.basename(ipaPath, ".ipa");
    let bundleId: string | null = null;
    let dmTitleId: string | null = null;
    let version: string | null = null;

    try {
      const plistBuf = execFileSync(
        "/usr/bin/unzip",
        ["-p", ipaPath, "Payload/*/Info.plist"],
        { timeout: 3000, maxBuffer: 2 * 1024 * 1024 }
      );
      const plist = readPlistJsonFromBuffer(plistBuf);
      if (plist) {
        if (
          typeof plist.CFBundleDisplayName === "string" &&
          plist.CFBundleDisplayName.trim()
        ) {
          name = plist.CFBundleDisplayName.trim();
        } else if (
          typeof plist.CFBundleName === "string" &&
          plist.CFBundleName.trim() &&
          plist.CFBundleName.trim() !== "DmIOS"
        ) {
          name = plist.CFBundleName.trim();
        }
        bundleId =
          typeof plist.CFBundleIdentifier === "string"
            ? plist.CFBundleIdentifier.trim()
            : null;
        dmTitleId =
          typeof plist.DMTitleID === "string" ? plist.DMTitleID.trim() : null;
        version =
          typeof plist.CFBundleShortVersionString === "string"
            ? plist.CFBundleShortVersionString.trim()
            : null;
      }
    } catch {
      // Fall back to filename metadata when Info.plist cannot be extracted
    }

    const titleId = await this.resolvePortTitleId(
      dmTitleId,
      bundleId,
      path.basename(ipaPath),
      name
    );
    const totalSize =
      stat.size + computeIpaCompanionSizeBytes(ipaPath, titleId);

    return {
      name,
      appPath: ipaPath,
      platform: "ios",
      titleId,
      bundleId:
        bundleId ?? (titleId ? `org.nxnative.${titleId.toLowerCase()}` : null),
      version,
      sizeBytes: totalSize,
      generation: titleId?.startsWith("0400") ? "switch2" : "switch1",
      modificationDate: stat.mtimeMs,
    };
  }

  protected static async parsePortedApk(
    apkPath: string
  ): Promise<NxPortedGame | null> {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(apkPath);
      if (!stat.isFile()) return null;
    } catch {
      return null;
    }

    const rawName = path.basename(apkPath, ".apk");
    const name = cleanGameTitle(rawName) || rawName;
    const titleId = await this.resolvePortTitleId(
      null,
      null,
      path.basename(apkPath),
      name
    );

    return {
      name,
      appPath: apkPath,
      platform: "android",
      titleId,
      bundleId: titleId ? `org.nx2android.${titleId.toLowerCase()}` : null,
      version: null,
      sizeBytes: stat.size,
      generation: titleId?.startsWith("0400") ? "switch2" : "switch1",
      modificationDate: stat.mtimeMs,
    };
  }

  public static async scanPortedOutputDirectory(
    outputDir: string
  ): Promise<NxPortedGame[]> {
    if (!outputDir || !fs.existsSync(outputDir)) return [];
    const ported: NxPortedGame[] = [];

    let entries: string[];
    try {
      entries = fs.readdirSync(outputDir);
    } catch {
      return [];
    }

    for (const entry of entries) {
      if (entry.startsWith(".") || entry.startsWith("._")) continue;
      if (entry === "NXNative.app" || entry === "NxNative_Launcher.app") {
        continue;
      }
      const fullPath = path.join(outputDir, entry);
      const ext = path.extname(entry).toLowerCase();

      if (ext === ".app") {
        const parsed = await this.parsePortedMacApp(fullPath);
        if (parsed) ported.push(parsed);
      } else if (ext === ".ipa") {
        const isHub =
          entry.toLowerCase() === "nxn launcher.ipa" ||
          entry.toLowerCase().includes("nxn launcher");
        if (isHub) {
          const hubGames = await this.parseHubIpaGames(fullPath);
          if (hubGames.length > 0) {
            ported.push(...hubGames);
          } else {
            const parsed = await this.parsePortedIpa(fullPath);
            if (parsed) ported.push(parsed);
          }
        } else {
          const parsed = await this.parsePortedIpa(fullPath);
          if (parsed) ported.push(parsed);
        }
      } else if (ext === ".apk") {
        const parsed = await this.parsePortedApk(fullPath);
        if (parsed) ported.push(parsed);
      }
    }

    return ported.sort((a, b) => b.modificationDate - a.modificationDate);
  }

  public static getSupportedLanguages(appPath: string): {
    supported: string[];
    defaultLanguage: string;
  } {
    const fallback = [
      "en-US",
      "pt-BR",
      "pt",
      "es-419",
      "es",
      "fr",
      "de",
      "it",
      "ja",
      "ko",
      "zh-Hans",
      "zh-Hant",
    ];
    if (!appPath || !fs.existsSync(appPath)) {
      return { supported: fallback, defaultLanguage: "en-US" };
    }
    const plist = readPlistJson(path.join(appPath, "Contents", "Info.plist"));
    const dmLang =
      typeof plist?.DMLanguage === "string" && plist.DMLanguage.trim()
        ? plist.DMLanguage.trim()
        : "en-US";
    const dmSupported = Array.isArray(plist?.DMSupportedLanguages)
      ? (plist.DMSupportedLanguages as unknown[]).filter(
          (x): x is string => typeof x === "string" && x.trim().length > 0
        )
      : [];

    const supported =
      dmSupported.length > 0
        ? dmSupported
        : Array.from(new Set([dmLang, ...fallback]));
    return { supported, defaultLanguage: dmLang };
  }

  protected static matchPortedArtifact(
    buckets: UnifiedSwitchGameBucket[],
    artifact: { titleId: string | null; name: string }
  ): UnifiedSwitchGameBucket | null {
    const normTid = artifact.titleId
      ? (baseApplicationTitleId(artifact.titleId) ??
        artifact.titleId.toUpperCase())
      : null;

    if (normTid) {
      const byTid = buckets.find((b) => b.titleId === normTid);
      if (byTid) return byTid;
    }

    const strictTarget = NxCompatibilityService.strictAlphaNum(artifact.name);
    if (strictTarget) {
      const byExact = buckets.find(
        (b) => NxCompatibilityService.strictAlphaNum(b.title) === strictTarget
      );
      if (byExact) return byExact;
    }

    let best: UnifiedSwitchGameBucket | null = null;
    let bestScore = 0;
    for (const bucket of buckets) {
      const score = scoreSwitchTitleMatch(artifact.name, bucket.title);
      if (score >= 0.78 && score > bestScore) {
        bestScore = score;
        best = bucket;
      }
    }
    return best;
  }
}
