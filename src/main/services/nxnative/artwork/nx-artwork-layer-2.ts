import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { IgdbService } from "@main/services/igdb-service";
import { baseApplicationTitleId, normalizeSwitchTitle, scoreSwitchTitleMatch } from "../nx-core-parsers";
import { NxPathsService } from "../nx-paths";
import { NxArtworkServiceLayer1 } from "./nx-artwork-layer-1";
import { execFileAsync, MIN_VALID_IMAGE_BYTES, GAME_TDB_VERIFIED_IDS } from "./nx-artwork-shared";
import type { ArtworkQuery, ParsedArtworkEntry } from "./nx-artwork-shared";

export class NxArtworkServiceLayer2 extends NxArtworkServiceLayer1 {
  protected static async resolveEntryForQuery(
    query: ArtworkQuery
  ): Promise<ParsedArtworkEntry | null> {
    const db = await this.loadArtworkDatabase();
    const rawTid = query.titleId?.trim().toUpperCase();
    const baseTid = rawTid ? (baseApplicationTitleId(rawTid) ?? rawTid) : null;

    if (baseTid && db.byTid.has(baseTid)) {
      return db.byTid.get(baseTid) ?? null;
    }
    if (rawTid && db.byTid.has(rawTid)) {
      return db.byTid.get(rawTid) ?? null;
    }

    const title = query.title?.trim();
    if (!title) return null;

    const folded = normalizeSwitchTitle(title);
    if (folded && db.byFoldedName.has(folded)) {
      return db.byFoldedName.get(folded) ?? null;
    }

    let best: ParsedArtworkEntry | null = null;
    let bestScore = 0;
    for (const entry of db.entries) {
      const score = scoreSwitchTitleMatch(title, entry.name);
      if (score >= 0.78 && score > bestScore) {
        bestScore = score;
        best = entry;
        if (score >= 0.99) break;
      }
    }
    return best;
  }

  public static getGameTdbCandidateUrls(titleId?: string | null): string[] {
    if (!titleId) return [];
    const upper = titleId.trim().toUpperCase();
    const baseTid = baseApplicationTitleId(upper) ?? upper;
    const codes =
      GAME_TDB_VERIFIED_IDS[baseTid] ?? GAME_TDB_VERIFIED_IDS[upper];
    if (!codes?.length) return [];
    const urls: string[] = [];
    for (const code of codes) {
      urls.push(`https://art.gametdb.com/switch/coverHQ/US/${code}.jpg`);
      urls.push(`https://art.gametdb.com/switch/coverHQ/EN/${code}.jpg`);
      urls.push(`https://art.gametdb.com/switch/cover/US/${code}.jpg`);
      urls.push(`https://art.gametdb.com/switch/coverM/US/${code}.jpg`);
    }
    return urls;
  }

  protected static async extractIconFromBundles(
    cacheKey: string,
    query: ArtworkQuery
  ): Promise<string | null> {
    const appSupport = await NxPathsService.getAppSupportDirectory();
    const coversDir = path.join(appSupport, "covers");
    const targetPng = path.join(coversDir, `${cacheKey}_icon.png`);
    if (this.isUsableFile(targetPng)) return targetPng;

    if (query.switchPortedAppPath) {
      const resourcesDir = path.join(
        query.switchPortedAppPath,
        "Contents",
        "Resources"
      );
      if (fs.existsSync(resourcesDir)) {
        const directIcns = path.join(resourcesDir, "AppIcon.icns");
        let icnsPath = fs.existsSync(directIcns) ? directIcns : null;
        if (!icnsPath) {
          try {
            const firstIcns = fs
              .readdirSync(resourcesDir)
              .find((entry) => entry.toLowerCase().endsWith(".icns"));
            if (firstIcns) icnsPath = path.join(resourcesDir, firstIcns);
          } catch {
            // Ignore unreadable Resources directory
          }
        }
        if (icnsPath) {
          try {
            await fsp.mkdir(coversDir, { recursive: true });
            await execFileAsync(
              "/usr/bin/sips",
              ["-s", "format", "png", icnsPath, "--out", targetPng],
              { timeout: 5000 }
            );
            if (this.isUsableFile(targetPng)) return targetPng;
          } catch {
            // Fall through to IPA check
          }
        }
      }
    }

    if (query.switchPortedIpaPath && fs.existsSync(query.switchPortedIpaPath)) {
      try {
        const { stdout } = await execFileAsync(
          "/usr/bin/unzip",
          ["-Z1", query.switchPortedIpaPath],
          { timeout: 6000, maxBuffer: 2 * 1024 * 1024 }
        );
        const iconEntries = stdout
          .split(/\r?\n/)
          .filter((entry) =>
            /^Payload\/[^/]+\.app\/.*AppIcon.*\.png$/i.test(entry)
          )
          .sort((a, b) => b.length - a.length);
        const bestEntry = iconEntries[0];
        if (bestEntry) {
          const { stdout: pngBuf } = await execFileAsync(
            "/usr/bin/unzip",
            ["-p", query.switchPortedIpaPath, bestEntry],
            { timeout: 6000, encoding: "buffer", maxBuffer: 8 * 1024 * 1024 }
          );
          if (pngBuf.length > MIN_VALID_IMAGE_BYTES) {
            await fsp.mkdir(coversDir, { recursive: true });
            await fsp.writeFile(targetPng, pngBuf);
            return targetPng;
          }
        }
      } catch {
        // Non-fatal
      }
    }

    return null;
  }

  protected static async inferTitleIdForQuery(
    query: ArtworkQuery,
    entry: ParsedArtworkEntry | null
  ): Promise<string | null> {
    if (query.titleId) {
      const upper = query.titleId.trim().toUpperCase();
      return baseApplicationTitleId(upper) ?? upper;
    }
    if (entry?.titleId) return entry.titleId;
    const title = query.title?.trim();
    if (!title) return null;
    const folded = normalizeSwitchTitle(title);
    if (!folded) return null;
    const normMap = await this.loadNormTitleIndex();
    if (normMap.has(folded)) return normMap.get(folded) ?? null;
    return null;
  }

  public static async resolveCoverForGame(
    query: ArtworkQuery
  ): Promise<string | null> {
    const entry = await this.resolveEntryForQuery(query);
    const effectiveTid = await this.inferTitleIdForQuery(query, entry);
    const keyCandidates = Array.from(
      new Set(
        [
          effectiveTid,
          query.titleId?.trim().toUpperCase(),
          query.title ? this.sanitizeKey(query.title) : null,
          query.objectId ? this.sanitizeKey(query.objectId) : null,
        ].filter((v): v is string => Boolean(v))
      )
    );

    const diskCover = await this.findLocalCachedAsset(keyCandidates, [""]);
    if (diskCover) return this.toLocalUrl(diskCover);

    const online = await this.loadOnlineCache();
    for (const k of keyCandidates) {
      const rec = online[k];
      if (rec?.localCoverPath && this.isUsableFile(rec.localCoverPath)) {
        return this.toLocalUrl(rec.localCoverPath);
      }
    }

    const bundleCover = this.findBundleResourceAsset(
      query.switchPortedAppPath,
      "cover"
    );
    if (bundleCover) return this.toLocalUrl(bundleCover);

    // Prioritize IGDB for high-fidelity official box covers
    if (query.title) {
      const isSwitch2 =
        keyCandidates.some((k) => k.startsWith("0400")) || false;
      const igdb = await IgdbService.fetchGameDetailsByTitle(
        query.title,
        isSwitch2 ? "switch2" : "switch1"
      ).catch(() => null);
      if (igdb?.coverUrl) return igdb.coverUrl;
    }

    if (entry?.iconUrl) return entry.iconUrl;
    if (entry?.bannerUrl) return entry.bannerUrl;

    for (const k of keyCandidates) {
      const rec = online[k];
      if (rec?.coverUrl) return rec.coverUrl;
    }

    const canonicalKey = keyCandidates[0] ?? this.resolveCanonicalKey(query);
    if (canonicalKey) {
      const cachedExtractedIcon = await this.findLocalCachedAsset(
        keyCandidates,
        ["_icon"]
      );
      if (cachedExtractedIcon) return this.toLocalUrl(cachedExtractedIcon);
      const extracted = await this.extractIconFromBundles(canonicalKey, query);
      if (extracted) return this.toLocalUrl(extracted);
    }

    const gametdbUrls = this.getGameTdbCandidateUrls(effectiveTid);
    if (gametdbUrls.length > 0) return gametdbUrls[0];

    return null;
  }
}
