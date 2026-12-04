import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import type { NxCompatibleGame } from "@types";
import { NxArtworkService } from "../nx-artwork-service";
import { extractArtworkUrls } from "../nx-core-parsers";
import { NxPathsService } from "../nx-paths";
import { FALLBACK_RECENT_TIMESTAMPS } from "./nx-compat-shared";
import type { ArtworkEntry } from "./nx-compat-shared";

export class NxCompatibilityServiceLayer1 {
  protected static cachedGames: NxCompatibleGame[] = [];

  protected static artworkDb: Record<string, ArtworkEntry> | null = null;

  protected static localTsvTitleMap: Map<string, string> | null = null;

  protected static verifiedSteamAppIdCache = new Map<string, string | null>();

  public static strictAlphaNum(raw: string): string {
    return raw
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
  }

  protected static stripRegionalSuffix(title: string): string {
    return title
      .replace(
        /(,?\s*(Asian|Japanese|Chinese)\s+release|\s*\((Asian|Japan|Japanese|Chinese)(\s+release)?\))/gi,
        ""
      )
      .trim();
  }

  protected static async loadArtworkDatabase(): Promise<
    Record<string, ArtworkEntry>
  > {
    if (this.artworkDb) return this.artworkDb;
    const searchDirs = await NxPathsService.getArtworkSearchDirectories();
    const nxRepo = await NxPathsService.resolveNxnativePath();
    const candidates: string[] = [];
    for (const dir of searchDirs) {
      candidates.push(path.join(dir, "switch_titles_artwork.json"));
      candidates.push(path.join(dir, "artwork", "switch_titles_artwork.json"));
      candidates.push(path.join(dir, "covers", "switch_titles_artwork.json"));
    }
    candidates.push(
      path.join(nxRepo.path, "docs", "images", "switch_titles_artwork.json")
    );
    for (const filePath of candidates) {
      if (fs.existsSync(filePath)) {
        try {
          const parsed = JSON.parse(
            fs.readFileSync(filePath, "utf8")
          ) as Record<string, ArtworkEntry>;
          this.artworkDb = parsed;
          return parsed;
        } catch {
          // ignore corrupted file
        }
      }
    }
    this.artworkDb = {};
    return this.artworkDb;
  }

  protected static resolveArtworkCoverFromMap(
    titleId: string,
    artworkDb: Record<string, ArtworkEntry>
  ): { art: ArtworkEntry | undefined; coverUrl: string | null } {
    const art =
      artworkDb[titleId] ||
      artworkDb[titleId.toUpperCase()] ||
      artworkDb[titleId.toLowerCase()];
    const urls = extractArtworkUrls(art as Record<string, unknown> | undefined);
    const gameTdbFallback =
      NxArtworkService.getGameTdbCandidateUrls(titleId)[0] ?? null;
    return {
      art,
      coverUrl: urls.icon || urls.banner || gameTdbFallback,
    };
  }

  protected static loadAddedTimestamps(
    nxnativePath: string
  ): Record<string, number> {
    const result: Record<string, number> = { ...FALLBACK_RECENT_TIMESTAMPS };
    if (!nxnativePath || !fs.existsSync(path.join(nxnativePath, ".git"))) {
      return result;
    }

    try {
      const output = execFileSync(
        "/usr/bin/git",
        [
          "-C",
          nxnativePath,
          "log",
          "--diff-filter=A",
          "--name-only",
          "--format=TS:%ct",
          "--",
          "dm/games/*/game.tsv",
        ],
        { encoding: "utf8", timeout: 5000, maxBuffer: 5 * 1024 * 1024 }
      );
      let currentTs = 0;
      for (const rawLine of output.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (line.startsWith("TS:")) {
          currentTs = Number.parseInt(line.slice(3), 10) || 0;
        } else if (
          line.startsWith("dm/games/") &&
          line.endsWith("/game.tsv") &&
          currentTs > 0
        ) {
          const parts = line.split("/");
          if (parts.length >= 3) {
            const tid = parts[2].toUpperCase();
            if (!result[tid] || currentTs > result[tid]) {
              result[tid] = currentTs;
            }
          }
        }
      }
    } catch {
      // Fallback timestamps remain active
    }
    return result;
  }
}
