import path from "node:path";
import { WindowManager } from "@main/services/window-manager";
import { IgdbService } from "@main/services/igdb-service";
import { NxPathsService } from "./nx-paths";
import { NxArtworkServiceLayer4 } from "./artwork/nx-artwork-layer-4";
import { ONLINE_NEGATIVE_TTL_MS } from "./artwork/nx-artwork-shared";
import type { ArtworkQuery } from "./artwork/nx-artwork-shared";
export * from "./artwork/nx-artwork-shared";

export class NxArtworkService extends NxArtworkServiceLayer4 {
  public static async ensureCoversForGames(
    games: ArtworkQuery[],
    concurrency = 4
  ): Promise<number> {
    if (!games.length) return 0;

    const appSupport = await NxPathsService.getAppSupportDirectory();
    const coversDir = path.join(appSupport, "covers");
    const online = await this.loadOnlineCache();
    const now = Date.now();

    const queue: Array<{ key: string; query: ArtworkQuery }> = [];
    const seenKeys = new Set<string>();

    for (const game of games) {
      const entry = await this.resolveEntryForQuery(game);
      const effectiveTid = await this.inferTitleIdForQuery(game, entry);
      const key = effectiveTid || this.resolveCanonicalKey(game);
      if (!key || seenKeys.has(key) || this.inFlightEnsures.has(key)) {
        continue;
      }

      const existingLocal = await this.findLocalCachedAsset(
        [key, game.title ? this.sanitizeKey(game.title) : ""].filter(Boolean),
        [""]
      );
      if (existingLocal) continue;

      const negUntil = online[key]?.negativeUntil ?? 0;
      if (negUntil > now) continue;

      seenKeys.add(key);
      this.inFlightEnsures.add(key);
      queue.push({
        key,
        query: { ...game, titleId: effectiveTid ?? game.titleId },
      });
    }

    if (!queue.length) return 0;

    let updatedCount = 0;
    let cursor = 0;
    const workerCount = Math.max(1, Math.min(concurrency, queue.length));

    const worker = async () => {
      while (cursor < queue.length) {
        const current = queue[cursor++];
        if (!current) break;
        const { key, query } = current;
        try {
          const entry = await this.resolveEntryForQuery(query);
          const coverCandidates: string[] = [];
          const heroCandidates: string[] = [];

          if (entry?.iconUrl) coverCandidates.push(entry.iconUrl);
          coverCandidates.push(...this.getGameTdbCandidateUrls(query.titleId));
          if (entry?.bannerUrl) heroCandidates.push(entry.bannerUrl);

          let localCoverPath: string | null = null;
          let onlineUrls: { coverUrl: string | null; heroUrl: string | null } =
            { coverUrl: null, heroUrl: null };

          // 1. Search IGDB FIRST for all Switch games (covers, heroes, icons)
          if (query.title) {
            const isSwitch2 =
              key.startsWith("0400") ||
              Boolean(query.titleId?.trim().toUpperCase().startsWith("0400"));
            const igdb = await IgdbService.fetchGameDetailsByTitle(
              query.title,
              isSwitch2 ? "switch2" : "switch1"
            ).catch(() => null);

            if (igdb?.coverUrl) {
              onlineUrls.coverUrl = igdb.coverUrl;
              localCoverPath = await this.downloadImageToFile(
                onlineUrls.coverUrl,
                path.join(coversDir, key)
              );
            }
            if (igdb?.heroUrl) {
              onlineUrls.heroUrl = igdb.heroUrl;
              heroCandidates.unshift(igdb.heroUrl);
            }
          }

          // 2. If IGDB didn't find cover/hero, fallback to Nintendo Europe, then Steam Store
          if (!localCoverPath && query.title) {
            const nintendoUrls = await this.queryNintendoEuropeArtwork(query.title);
            if (nintendoUrls.coverUrl) {
              onlineUrls.coverUrl = nintendoUrls.coverUrl;
              if (nintendoUrls.heroUrl) onlineUrls.heroUrl = nintendoUrls.heroUrl;
            } else {
              const steamUrls = await this.querySteamStoreArtwork(query.title);
              if (steamUrls.coverUrl) {
                onlineUrls.coverUrl = steamUrls.coverUrl;
                if (steamUrls.heroUrl) onlineUrls.heroUrl = steamUrls.heroUrl;
              }
            }

            if (onlineUrls.coverUrl) {
              localCoverPath = await this.downloadImageToFile(
                onlineUrls.coverUrl,
                path.join(coversDir, key)
              );
            }
            if (onlineUrls.heroUrl && !heroCandidates.includes(onlineUrls.heroUrl)) {
              heroCandidates.unshift(onlineUrls.heroUrl);
            }
          }

          // 3. If still no cover, fallback to GameTDB or entry icons
          if (!localCoverPath) {
            for (const url of coverCandidates) {
              localCoverPath = await this.downloadImageToFile(
                url,
                path.join(coversDir, key)
              );
              if (localCoverPath) break;
            }
          }

          let localHeroPath: string | null = null;
          for (const hUrl of heroCandidates) {
            localHeroPath = await this.downloadImageToFile(
              hUrl,
              path.join(coversDir, `${key}_hero`)
            );
            if (localHeroPath) break;
          }

          if (!localCoverPath) {
            localCoverPath = await this.extractIconFromBundles(key, query);
          }

          if (localCoverPath || localHeroPath || onlineUrls.coverUrl) {
            online[key] = {
              coverUrl: onlineUrls.coverUrl ?? entry?.iconUrl ?? null,
              heroUrl: onlineUrls.heroUrl ?? entry?.bannerUrl ?? null,
              localCoverPath,
              localHeroPath,
            };
            updatedCount++;
          } else {
            online[key] = {
              negativeUntil: Date.now() + ONLINE_NEGATIVE_TTL_MS,
            };
          }
        } catch {
          // Continue processing other titles
        } finally {
          this.inFlightEnsures.delete(key);
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    await this.saveOnlineCache();

    if (updatedCount > 0) {
      WindowManager.sendToAppWindows("on-nx-library-updated", {
        source: "artwork-cache",
        updatedCount,
      });
    }

    return updatedCount;
  }
}
