import type { DownloadSource, NxCloudAvailableGame, NxCompatibleGame } from "@types";
import { scoreSwitchTitleMatch } from "../nx-core-parsers";
import { TITLE_ID_REGEX, KNOWN_SWITCH_HOSTS, FETCH_HEADERS } from "./nx-scraper-shared";

export class NxCloudScraperServiceLayer1 {
  public static get defaultUnderTheHoodSources(): DownloadSource[] {
    // Public builds ship with zero built-in ROM sources; users add their own sources locally.
    return [];
  }

  public static isLikelySwitchSourceUrl(urlString: string): boolean {
    const lower = urlString.trim().toLowerCase();
    if (lower.startsWith("magnet:")) return true;
    if (KNOWN_SWITCH_HOSTS.some((host) => lower.includes(host))) return true;
    if (
      lower.includes("switch") ||
      lower.includes("/roms") ||
      lower.includes("nsp") ||
      lower.includes("xci")
    ) {
      return !lower.endsWith(".json");
    }
    return false;
  }

  public static normalizeTitle(raw: string): string {
    return raw
      .toLowerCase()
      .replace(/\.(nsp|xci|nsz|nup|zip|7z|rar)$/i, "")
      .replace(/\[[^\]]+\]/g, "")
      .replace(/\([^)]+\)/g, "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/g, "");
  }

  protected static buildCompatIndexes(compatibleGames: NxCompatibleGame[]) {
    const byTid = new Map<string, NxCompatibleGame>();
    const byNorm = new Map<string, NxCompatibleGame>();
    for (const game of compatibleGames) {
      byTid.set(game.titleId.toUpperCase(), game);
      const norm = this.normalizeTitle(game.title);
      if (norm) byNorm.set(norm, game);
    }
    return { byTid, byNorm, list: compatibleGames };
  }

  protected static findBestCompatMatch(
    candidateText: string,
    byTid: Map<string, NxCompatibleGame>,
    byNorm: Map<string, NxCompatibleGame>,
    foundTid?: string | null
  ): NxCompatibleGame | undefined {
    if (foundTid) {
      const exactTid = byTid.get(foundTid.toUpperCase());
      if (exactTid) return exactTid;
    }
    if (!candidateText) return undefined;
    const norm = this.normalizeTitle(candidateText);
    if (norm && byNorm.has(norm)) {
      return byNorm.get(norm);
    }

    let best: NxCompatibleGame | undefined;
    let bestScore = 0;
    for (const game of byTid.values()) {
      const score = scoreSwitchTitleMatch(candidateText, game.title);
      if (score >= 0.72 && score > bestScore) {
        bestScore = score;
        best = game;
        if (score >= 0.99) break;
      }
    }
    return best;
  }

  protected static resolveDirectMagnet(
    magnet: string,
    source: DownloadSource,
    byTid: Map<string, NxCompatibleGame>,
    byNorm: Map<string, NxCompatibleGame>,
    matches: Record<string, NxCloudAvailableGame>
  ): void {
    const dnMatch = /dn=([^&]+)/i.exec(magnet);
    let displayName = source.name;
    if (dnMatch && dnMatch[1]) {
      try {
        displayName = decodeURIComponent(dnMatch[1].replace(/\+/g, " "));
      } catch {
        displayName = dnMatch[1];
      }
    }

    const tidMatch = TITLE_ID_REGEX.exec(`${displayName} ${magnet}`);
    const foundTid = tidMatch?.[1]?.toUpperCase();
    const target =
      (foundTid && byTid.get(foundTid)) ||
      byNorm.get(this.normalizeTitle(displayName));

    if (target) {
      matches[target.titleId] = {
        titleId: target.titleId,
        gameTitle: target.title,
        matchedVersion: target.versionTested,
        downloadURL: magnet,
        isTorrent: true,
        fileSizeFormatted: "",
        sourceId: source.id,
        sourceName: source.name,
      };
    }
  }

  protected static isMediaFireFolder(url: URL): boolean {
    return (
      url.hostname.includes("mediafire.com") &&
      url.pathname.includes("/folder/")
    );
  }

  protected static extractMediaFireFolderKey(url: URL): string | null {
    const parts = url.pathname.split("/").filter(Boolean);
    const idx = parts.indexOf("folder");
    return idx >= 0 && idx + 1 < parts.length ? parts[idx + 1] : null;
  }

  protected static async resolveMediaFireFolder(
    folderKey: string,
    source: DownloadSource,
    byTid: Map<string, NxCompatibleGame>,
    byNorm: Map<string, NxCompatibleGame>,
    matches: Record<string, NxCloudAvailableGame>
  ): Promise<void> {
    const apiUrl = `https://www.mediafire.com/api/1.4/folder/get_content.php?folder_key=${folderKey}&content_type=files&response_format=json`;
    const resp = await fetch(apiUrl, { headers: FETCH_HEADERS });
    if (!resp.ok) return;
    const json = (await resp.json()) as {
      response?: {
        folder_content?: {
          files?: Array<{
            filename?: string;
            quickkey?: string;
            size?: string;
            links?: { normal_download?: string };
          }>;
        };
      };
    };
    const files = json.response?.folder_content?.files || [];
    for (const file of files) {
      const filename = file.filename || "";
      if (!/\.(nsp|xci|nsz|nup|zip)$/i.test(filename)) continue;

      const downloadLink =
        file.links?.normal_download ||
        `https://www.mediafire.com/file/${file.quickkey || ""}/${filename}/file`;
      const bytes = Number.parseInt(file.size || "", 10);
      const sizeFormatted = Number.isFinite(bytes)
        ? `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
        : "";

      const tidMatch = TITLE_ID_REGEX.exec(filename);
      const target =
        (tidMatch?.[1] && byTid.get(tidMatch[1].toUpperCase())) ||
        byNorm.get(this.normalizeTitle(filename));

      if (target) {
        matches[target.titleId] = {
          titleId: target.titleId,
          gameTitle: target.title,
          matchedVersion: target.versionTested,
          downloadURL: downloadLink,
          isTorrent: false,
          fileSizeFormatted: sizeFormatted,
          sourceId: source.id,
          sourceName: source.name,
        };
      }
    }
  }

  protected static isGoogleDriveFile(url: URL): boolean {
    return (
      url.hostname.includes("drive.google.com") &&
      (url.pathname.includes("/file/d/") || url.searchParams.has("id"))
    );
  }

  protected static extractGoogleDriveFileId(url: URL): string | null {
    const m = /(?:\b\/file\/d\/|id=)([a-zA-Z0-9_-]{25,})/.exec(url.toString());
    return m?.[1] || url.searchParams.get("id");
  }

  protected static async resolveGoogleDriveFile(
    fileId: string,
    originalUrl: string,
    source: DownloadSource,
    byTid: Map<string, NxCompatibleGame>,
    byNorm: Map<string, NxCompatibleGame>,
    matches: Record<string, NxCloudAvailableGame>
  ): Promise<void> {
    const directUrl = `https://drive.google.com/uc?export=download&id=${fileId}&confirm=t`;
    const resp = await fetch(originalUrl, { headers: FETCH_HEADERS });
    if (!resp.ok) return;
    const html = await resp.text();
    const titleMatch = /<title>(.*?) - Google Drive<\/title>/i.exec(html);
    const filename = titleMatch?.[1]?.trim() || source.name;
    const tidMatch = TITLE_ID_REGEX.exec(filename);
    const target =
      (tidMatch?.[1] && byTid.get(tidMatch[1].toUpperCase())) ||
      byNorm.get(this.normalizeTitle(filename));

    if (target) {
      matches[target.titleId] = {
        titleId: target.titleId,
        gameTitle: target.title,
        matchedVersion: target.versionTested,
        downloadURL: directUrl,
        isTorrent: false,
        fileSizeFormatted: "",
        sourceId: source.id,
        sourceName: source.name,
      };
    }
  }

  protected static expandPortalUrls(url: URL): string[] {
    const urls: string[] = [];
    const addUrl = (u: string) => {
      if (!urls.includes(u)) urls.push(u);
    };
    addUrl(url.toString());

    addUrl(url.toString());
    return urls;
  }
}
