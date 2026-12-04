import fs from "node:fs";
import path from "node:path";
import type { NxCompatibleGame } from "@types";
import { nxCompatibilityCacheSublevel } from "@main/level";
import { AppLogHub } from "@main/services/app-log-hub";
import { NxPathsService } from "../nx-paths";
import { NxCompatibilityServiceLayer4 } from "./nx-compat-layer-4";
import { SEEDDS_README_URL, NX2ANDROID_README_URL } from "./nx-compat-shared";

export class NxCompatibilityServiceLayer5 extends NxCompatibilityServiceLayer4 {
  public static async refreshCompatibleGames(): Promise<{
    games: NxCompatibleGame[];
    isOnline: boolean;
    updatedAt: number;
  }> {
    const [nxRepo, nx2aRepo, artworkDb] = await Promise.all([
      NxPathsService.resolveNxnativePath(),
      NxPathsService.resolveNx2AndroidPath(),
      this.loadArtworkDatabase(),
    ]);

    const fetchText = async (url: string): Promise<string | null> => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const resp = await fetch(url, {
          signal: controller.signal,
          headers: { "Cache-Control": "no-cache" },
        });
        clearTimeout(timer);
        if (!resp.ok) return null;
        const txt = await resp.text();
        return txt.trim() ? txt : null;
      } catch {
        return null;
      }
    };

    const [seeddsRemote, nx2aRemote] = await Promise.all([
      fetchText(SEEDDS_README_URL),
      fetchText(NX2ANDROID_README_URL),
    ]);

    const isOnline = Boolean(seeddsRemote || nx2aRemote);
    const addedTimestamps = this.loadAddedTimestamps(nxRepo.path);

    let baseGames: NxCompatibleGame[] = [];
    if (seeddsRemote) {
      baseGames = this.parseNxnativeMarkdown(
        seeddsRemote,
        addedTimestamps,
        artworkDb,
        nxRepo.path
      );
    }

    // Merge local README games as fallback/supplement
    const localReadmeCandidates = [
      path.join(nxRepo.path, "dm", "games", "README.md"),
    ];
    for (const p of localReadmeCandidates) {
      if (fs.existsSync(p)) {
        const localText = fs.readFileSync(p, "utf8");
        const localGames = this.parseNxnativeMarkdown(
          localText,
          addedTimestamps,
          artworkDb,
          nxRepo.path
        );
        if (baseGames.length === 0) {
          baseGames = localGames;
        } else {
          const existingIds = new Set(
            baseGames.map((g) => g.titleId.toUpperCase())
          );
          for (const lg of localGames) {
            if (!existingIds.has(lg.titleId.toUpperCase())) {
              baseGames.push(lg);
            }
          }
        }
        break;
      }
    }

    let nx2aText = nx2aRemote;
    if (!nx2aText) {
      const localNx2aReadme = path.join(nx2aRepo.path, "README.md");
      if (fs.existsSync(localNx2aReadme)) {
        nx2aText = fs.readFileSync(localNx2aReadme, "utf8");
      }
    }

    const androidEntries = nx2aText
      ? this.parseNx2AndroidMarkdown(nx2aText)
      : [];
    const merged = this.mergeAndroidEntries(
      baseGames,
      androidEntries,
      nx2aRepo.path,
      artworkDb
    );

    const updatedAt = Date.now();
    this.cachedGames = merged;
    await nxCompatibilityCacheSublevel.put("master", {
      games: merged,
      updatedAt,
      isOnline,
    });

    AppLogHub.info(
      "nxnative",
      `Compatibilidade atualizada (${isOnline ? "GitHub online" : "local"}): ${merged.length} jogos (Switch 1: ${merged.filter((g) => g.generation === "switch1").length}, Switch 2: ${merged.filter((g) => g.generation === "switch2").length}).`
    );

    const enriched = await this.enrichWithCloudSources(merged);
    return { games: enriched, isOnline, updatedAt };
  }

  public static async getCompatibleGames(forceRefresh = false): Promise<{
    games: NxCompatibleGame[];
    isOnline: boolean;
    updatedAt: number;
  }> {
    if (!forceRefresh && this.cachedGames.length > 0) {
      const enriched = await this.enrichWithCloudSources(this.cachedGames);
      return { games: enriched, isOnline: true, updatedAt: Date.now() };
    }

    if (!forceRefresh) {
      try {
        const cached = await nxCompatibilityCacheSublevel.get("master");
        const hasUpdatedSpecsSchema = cached?.games?.some((g) =>
          g.macReq?.includes("macOS 26.6+")
        );
        if (cached && cached.games.length > 0 && hasUpdatedSpecsSchema) {
          this.cachedGames = cached.games;
          const enriched = await this.enrichWithCloudSources(cached.games);
          return {
            games: enriched,
            isOnline: cached.isOnline,
            updatedAt: cached.updatedAt,
          };
        }
      } catch {
        // cache miss
      }
    }

    return this.refreshCompatibleGames();
  }

  protected static async loadLocalGameTsvTitleMap(): Promise<
    Map<string, string>
  > {
    if (this.localTsvTitleMap) return this.localTsvTitleMap;
    const map = new Map<string, string>();
    const [nxRepo, nx2aRepo] = await Promise.all([
      NxPathsService.resolveNxnativePath(),
      NxPathsService.resolveNx2AndroidPath(),
    ]);
    const candidateDirs = [
      path.join(nxRepo.path, "dm", "games"),
      path.join(nx2aRepo.path, "nxnative", "dm", "games"),
    ];
    for (const gamesDir of candidateDirs) {
      if (!fs.existsSync(gamesDir)) continue;
      try {
        for (const dir of fs.readdirSync(gamesDir)) {
          const tid = dir.toUpperCase();
          if (!/^[0-9A-F]{16}$/.test(tid) || map.has(tid)) continue;
          const tsv = path.join(gamesDir, dir, "game.tsv");
          if (!fs.existsSync(tsv)) continue;
          const content = fs.readFileSync(tsv, "utf8");
          for (const line of content.split(/\r?\n/)) {
            if (line.startsWith("name\t")) {
              const rawName = line.slice(5).trim();
              if (rawName) map.set(tid, rawName);
              break;
            }
          }
        }
      } catch {
        // ignore directory error
      }
    }
    this.localTsvTitleMap = map;
    return map;
  }

  public static async resolveCanonicalTitle(
    titleId: string | null | undefined,
    fallbackName: string
  ): Promise<string> {
    const cleanTid = titleId?.trim().toUpperCase() || "";
    if (!/^[0-9A-F]{16}$/.test(cleanTid)) {
      return fallbackName;
    }

    const tsvMap = await this.loadLocalGameTsvTitleMap();
    const fromTsv = tsvMap.get(cleanTid);
    if (fromTsv) return fromTsv;

    const { games } = await this.getCompatibleGames(false);
    const fromCompat = games.find(
      (g) => g.titleId.toUpperCase() === cleanTid
    )?.title;
    if (fromCompat) return fromCompat;

    const artworkDb = await this.loadArtworkDatabase();
    const fromArt =
      artworkDb[cleanTid]?.name ||
      artworkDb[cleanTid.toLowerCase()]?.name ||
      null;
    if (fromArt && fromArt.trim()) return fromArt.trim();

    return fallbackName;
  }
}
