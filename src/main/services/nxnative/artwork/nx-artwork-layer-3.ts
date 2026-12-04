import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { IgdbService } from "@main/services/igdb-service";
import { baseApplicationTitleId, normalizeSwitchTitle } from "../nx-core-parsers";
import { NxPathsService } from "../nx-paths";
import { NxArtworkServiceLayer2 } from "./nx-artwork-layer-2";
import { IMAGE_EXTS, MIN_VALID_IMAGE_BYTES } from "./nx-artwork-shared";
import type { ArtworkQuery } from "./nx-artwork-shared";

export class NxArtworkServiceLayer3 extends NxArtworkServiceLayer2 {
  public static async resolveCoversForBatch(
    games: Array<{ titleId: string; title: string }>
  ): Promise<Map<string, string | null>> {
    const results = new Map<string, string | null>();
    if (!games.length) return results;

    const [dirs, online, artworkDb] = await Promise.all([
      NxPathsService.getArtworkSearchDirectories(),
      this.loadOnlineCache(),
      this.loadArtworkDatabase(),
    ]);

    const diskByStem = new Map<string, string>();
    const validExts = new Set<string>(IMAGE_EXTS);
    const subdirs = ["covers", "artwork", "banners", ""];

    for (const dir of dirs) {
      for (const sub of subdirs) {
        const baseDir = sub ? path.join(dir, sub) : dir;
        if (!fs.existsSync(baseDir)) continue;
        try {
          for (const entry of fs.readdirSync(baseDir)) {
            const ext = path.extname(entry).toLowerCase();
            if (!validExts.has(ext)) continue;
            const stem = path.basename(entry, ext).toUpperCase();
            if (stem.endsWith("_HERO") || stem.endsWith("_BANNER")) continue;
            const fullPath = path.join(baseDir, entry);
            if (!diskByStem.has(stem) && this.isUsableFile(fullPath)) {
              diskByStem.set(stem, fullPath);
            }
          }
        } catch {
          // ignore unreadable dir
        }
      }
    }

    for (const game of games) {
      const upperTid = game.titleId.trim().toUpperCase();
      const baseTid = baseApplicationTitleId(upperTid) ?? upperTid;
      const sanitizedTitle = game.title
        ? this.sanitizeKey(game.title).toUpperCase()
        : "";
      const keys = [baseTid, upperTid, sanitizedTitle].filter(Boolean);

      let resolved: string | null = null;
      for (const key of keys) {
        const diskPath = diskByStem.get(key);
        if (diskPath) {
          resolved = this.toLocalUrl(diskPath);
          break;
        }
      }

      if (!resolved) {
        for (const key of keys) {
          const rec = online[key] ?? online[key.toLowerCase()];
          if (rec?.localCoverPath && this.isUsableFile(rec.localCoverPath)) {
            resolved = this.toLocalUrl(rec.localCoverPath);
            break;
          }
        }
      }

      if (!resolved) {
        const dbEntry =
          artworkDb.byTid.get(baseTid) ??
          artworkDb.byTid.get(upperTid) ??
          (game.title
            ? artworkDb.byFoldedName.get(normalizeSwitchTitle(game.title))
            : undefined);
        if (dbEntry?.iconUrl) resolved = dbEntry.iconUrl;
        else if (dbEntry?.bannerUrl) resolved = dbEntry.bannerUrl;
      }

      if (!resolved) {
        for (const key of keys) {
          const rec = online[key] ?? online[key.toLowerCase()];
          if (rec?.coverUrl) {
            resolved = rec.coverUrl;
            break;
          }
        }
      }

      if (!resolved) {
        const tdb = this.getGameTdbCandidateUrls(baseTid);
        if (tdb.length > 0) resolved = tdb[0];
      }

      results.set(upperTid, resolved);
    }

    return results;
  }

  public static async resolveHeroForGame(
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

    const diskHero =
      (await this.findLocalCachedAsset(keyCandidates, ["_hero", "_banner"])) ??
      (await this.findLocalCachedAsset(
        keyCandidates,
        [""],
        ["artwork", "banners"]
      ));
    if (diskHero) {
      return this.toLocalUrl(diskHero);
    }

    const online = await this.loadOnlineCache();
    for (const k of keyCandidates) {
      const rec = online[k];
      if (rec?.localHeroPath && this.isUsableFile(rec.localHeroPath)) {
        return this.toLocalUrl(rec.localHeroPath);
      }
    }

    const bundleHero = this.findBundleResourceAsset(
      query.switchPortedAppPath,
      "hero"
    );
    if (bundleHero) return this.toLocalUrl(bundleHero);

    // Prioritize IGDB for high-fidelity wide hero banners
    if (query.title) {
      const isSwitch2 =
        keyCandidates.some((k) => k.startsWith("0400")) || false;
      const igdb = await IgdbService.fetchGameDetailsByTitle(
        query.title,
        isSwitch2 ? "switch2" : "switch1"
      ).catch(() => null);
      if (igdb?.heroUrl) return igdb.heroUrl;
    }

    if (entry?.bannerUrl) return entry.bannerUrl;

    for (const k of keyCandidates) {
      const rec = online[k];
      if (rec?.heroUrl) return rec.heroUrl;
    }

    return this.resolveCoverForGame(query);
  }

  protected static detectImageExtension(
    buffer: Buffer,
    contentType: string | null,
    url: string
  ): ".jpg" | ".png" | ".webp" | null {
    if (buffer.length < MIN_VALID_IMAGE_BYTES) return null;
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return ".jpg";
    }
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    ) {
      return ".png";
    }
    if (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    ) {
      return ".webp";
    }
    const lowerCt = (contentType || "").toLowerCase();
    if (lowerCt.includes("image/jpeg") || lowerCt.includes("image/jpg")) {
      return ".jpg";
    }
    if (lowerCt.includes("image/png")) return ".png";
    if (lowerCt.includes("image/webp")) return ".webp";
    if (lowerCt.startsWith("image/") && /\.png(\?|$)/i.test(url)) return ".png";
    if (lowerCt.startsWith("image/")) return ".jpg";
    return null;
  }

  protected static async downloadImageToFile(
    url: string,
    targetBasePath: string
  ): Promise<string | null> {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "CerberusLauncher/1.0 NxArtwork",
          Accept: "image/*,*/*;q=0.8",
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      const ext = this.detectImageExtension(
        buf,
        res.headers.get("content-type"),
        url
      );
      if (!ext) return null;
      await fsp.mkdir(path.dirname(targetBasePath), { recursive: true });
      const outPath = `${targetBasePath}${ext}`;
      await fsp.writeFile(outPath, buf);
      return outPath;
    } catch {
      return null;
    }
  }
}
