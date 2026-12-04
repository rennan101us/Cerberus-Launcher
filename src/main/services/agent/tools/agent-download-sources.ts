import { randomUUID } from "node:crypto";
import type { CatalogueGameIdentity, Download, GameRepack, MacNativeDownloadOption, UserPreferences } from "@types";
import { Downloader, filterDownloadableRepacks, getDownloadersForUri, getRepackUriParts, parseBytes } from "@shared";
import { db, downloadSourcesSublevel, downloadsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { getMultipartDownloadParts } from "@main/helpers/download-game-helper";
import { isMultipartHosterDownloadsEnabled } from "@main/services/download/multipart-hoster-feature";
import { getDownloadsPath } from "@main/events/helpers/get-downloads-path";
import { DownloadOrchestrator } from "@main/services/download-orchestrator";
import { HydraApi } from "@main/services/hydra-api";
import { MacNativeCatalogueService } from "@main/services/mac-native/mac-native-catalogue-service";
import { logger } from "@main/services/logger";
import { WindowManager } from "@main/services/window-manager";
import { normalizeGameTitle as normalizeTitle } from "../tasks/prepare-game-intent";

export interface DownloadSourceCandidate {
  id: string;
  sourceName: string;
  releaseTitle: string;
  gameTitle: string;
  fileSize: string | null;
  downloader: Downloader;
  uri: string;
  parts?: string[];
  shop: "steam" | "epic" | "gog" | "mac_native";
  nativeOption?: MacNativeDownloadOption;
  objectId: string;
  extract: boolean;
}

export interface CatalogueDownloadGame {
  shop: DownloadSourceCandidate["shop"] | "switch1" | "switch2";
  objectId: string;
  title: string;
}

const realDebridEnabled = async () => Boolean((await db.get<string, UserPreferences | null>(
  levelKeys.userPreferences, { valueEncoding: "json" }
))?.realDebridApiToken);

function availableDownloader(uri: string, realDebrid: boolean): Downloader | undefined {
  if (uri.startsWith("magnet:")) {
    const hash = new URLSearchParams(uri.slice("magnet:".length).replace(/^\?/, "")).get("xt");
    return /^urn:btih:(?:[a-f0-9]{40}|[a-z2-7]{32})$/i.test(hash ?? "")
      ? Downloader.Torrent : undefined;
  }
  try {
    const url = new URL(uri);
    if (url.protocol !== "https:" || url.username || url.password) return undefined;
    return getDownloadersForUri(uri).find((value) => realDebrid || value !== Downloader.RealDebrid);
  } catch {
    return undefined;
  }
}

type PcDownloadGame = CatalogueDownloadGame & { shop: "steam" | "epic" | "gog" };

function downloadGame(identity: CatalogueGameIdentity, title: string): PcDownloadGame | undefined {
  const { shop, objectId } = identity;
  return (shop === "steam" || shop === "epic" || shop === "gog") && objectId
    ? { shop, objectId, title } : undefined;
}

export async function queryCatalogueDownloadSources(
  title: string,
  extract: boolean,
  isExtra: (title: string) => boolean,
  linkedIdentity?: CatalogueGameIdentity,
  signal?: AbortSignal
): Promise<{ game?: CatalogueDownloadGame; candidates: DownloadSourceCandidate[] }> {
  const [sources, multipartEnabled, hasRealDebrid] = await Promise.all([
    downloadSourcesSublevel.values().all(), isMultipartHosterDownloadsEnabled(), realDebridEnabled(),
  ]);
  const downloadSourceIds = sources.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).map(({ id }) => id);
  const linked = linkedIdentity && downloadGame(linkedIdentity, title);
  const games = new Map<string, PcDownloadGame>();
  const add = (game?: PcDownloadGame) => {
    if (game) games.set(`${game.shop}:${game.objectId}`, game);
  };
  add(linked);
  const { edges } = await HydraApi.post<{
    edges: Array<CatalogueGameIdentity & { title: string; catalogueGame?: CatalogueGameIdentity }>;
  }>("/catalogue/search", { title, take: 12, skip: 0, downloadSourceIds },
    { needsAuth: false, timeout: 5000, signal }).catch((error) => {
    if (linked) return { edges: [] };
    throw error;
  });
  signal?.throwIfAborted();
  for (const entry of edges ?? []) {
    if (!entry.title || isExtra(entry.title) || normalizeTitle(entry.title) !== normalizeTitle(title)) continue;
    add(downloadGame(entry.catalogueGame ?? entry, entry.title));
    add(downloadGame(entry, entry.title));
  }
  const game = games.values().next().value;
  const candidates: DownloadSourceCandidate[] = [];
  const seen = new Set<string>();
  for (const target of Array.from(games.values()).slice(0, 3)) {
    const repacks = await HydraApi.get<Array<GameRepack & { repacker?: string }>>(
      `/games/${target.shop}/${target.objectId}/download-sources`,
      { take: 100, skip: 0, downloadSourceIds }, { needsAuth: false, timeout: 5000, signal }
    ).catch(() => []);
    signal?.throwIfAborted();
    for (const repack of filterDownloadableRepacks(repacks, multipartEnabled)) {
      if (!repack.title || isExtra(repack.title)) continue;
      for (const uri of repack.uris) {
        const parts = getRepackUriParts(repack, uri);
        if (seen.has(uri) || [uri, ...(parts ?? [])].some((part) => repack.unavailableUris?.includes(part))) continue;
        const downloader = availableDownloader(uri, hasRealDebrid);
        if (downloader === undefined || parts?.some((part) => availableDownloader(part, hasRealDebrid) !== downloader)) continue;
        seen.add(uri);
        const host = downloader === Downloader.Torrent ? "Torrent" : new URL(uri).hostname;
        const source = repack.downloadSourceName || repack.repacker;
        candidates.push({
          id: randomUUID(), sourceName: source ? `${source} · ${host}` : host,
          releaseTitle: repack.title, gameTitle: target.title, fileSize: repack.fileSize,
          downloader, uri, parts, shop: target.shop, objectId: target.objectId, extract,
        });
        if (candidates.length >= 6) return { game, candidates };
      }
    }
  }
  return { game, candidates };
}

export async function queryPlatformDownloadSources(
  title: string,
  tab: "mac-native" | "switch1" | "switch2",
  extract: boolean
): Promise<{ game?: CatalogueDownloadGame; candidates: DownloadSourceCandidate[] }> {
  if (tab !== "mac-native") {
    const { NxCompatibilityService } = await import("@main/services/nxnative/nx-compatibility-service");
    const { games } = await NxCompatibilityService.getCompatibleGames(false);
    const match = games.find((game) =>
      game.generation === tab && normalizeTitle(game.title) === normalizeTitle(title));
    return { game: match ? { shop: tab, objectId: match.titleId, title: match.title } : undefined, candidates: [] };
  }

  const items = await MacNativeCatalogueService.searchLive(title);
  const match = items.find((item) => normalizeTitle(item.title) === normalizeTitle(title));
  if (!match) return { candidates: [] };
  const { options } = await MacNativeCatalogueService.resolveDownloadOptions(match.objectId);
  const game = { shop: "mac_native" as const, objectId: match.objectId, title: match.title };
  const candidates = options.filter((option) => {
    try {
      const link = new URL(option.url);
      return !link.username && !link.password &&
        (option.isTorrent && link.protocol === "magnet:" ||
          link.protocol === "https:" && !/^(?:[^.]+\.)*mega\.nz$/i.test(link.hostname));
    } catch {
      return false;
    }
  }).slice(0, 6).map((option) => ({
    ...game, nativeOption: option, gameTitle: game.title, id: randomUUID(),
    uri: option.url, fileSize: option.fileSize, sourceName: `${option.sourceLabel} · ${option.hoster}`,
    releaseTitle: option.title, downloader: option.isTorrent ? Downloader.Torrent : Downloader.DirectHttp,
    extract,
  }));
  return { game, candidates };
}

export type AgentDownloadResult =
  | { state: "queued" | "downloading" | "finished" | "existing" | "awaiting" }
  | { state: "failed" | "expired" };

export async function queueCatalogueDownload(candidate: DownloadSourceCandidate, signal?: AbortSignal): Promise<AgentDownloadResult> {
  const { shop, objectId, uri, downloader } = candidate;
  const gameKey = levelKeys.game(shop, objectId);
  try {
    const existing = await downloadsSublevel.get(gameKey);
    signal?.throwIfAborted();
    if (existing && existing.status !== "removed") {
      WindowManager.focusMainWindowAndNavigate("/downloads");
      return { state: "existing" };
    }

    if (candidate.nativeOption && shop === "mac_native") {
      const result = await MacNativeCatalogueService.startDownload({
        objectId, title: candidate.gameTitle, option: candidate.nativeOption, fromAgent: true, signal,
      });
      if (!result.ok) return { state: "failed" };
      const receipt = await downloadsSublevel.get(gameKey);
      return finishQueueReceipt(receipt, result.timestamp, candidate.gameTitle, signal);
    }

    const hasRealDebrid = downloader === Downloader.RealDebrid && await realDebridEnabled();
    if ([uri, ...(candidate.parts ?? [])].some((part) => availableDownloader(part, hasRealDebrid) !== downloader)) {
      return { state: "failed" };
    }

    const download: Download = {
      shop, objectId, uri, downloader, downloadPath: await getDownloadsPath(),
      parts: await getMultipartDownloadParts(uri, candidate.parts, downloader),
      status: "paused", progress: 0, bytesDownloaded: 0, folderName: null,
      fileSize: parseBytes(candidate.fileSize), shouldSeed: false, timestamp: Date.now(),
      queued: false, extracting: false, automaticallyExtract: candidate.extract,
      automaticallyDeleteArchiveFiles: false,
    };
    await DownloadOrchestrator.validateDownloadOrMarkPending(download);

    const game = await gamesSublevel.get(gameKey);
    signal?.throwIfAborted();
    if (!game || game.isDeleted) {
      await gamesSublevel.put(gameKey, game ? { ...game, isDeleted: false } : {
        title: candidate.gameTitle, shop, objectId, isDeleted: false, iconUrl: null,
        libraryHeroImageUrl: null, logoImageUrl: null, playTimeInMilliseconds: 0,
        lastTimePlayed: null, addedToLibraryAt: new Date(), remoteId: null, source: "hydra",
      });
    }

    signal?.throwIfAborted();
    if (download.awaitingDebrid) {
      await DownloadOrchestrator.saveAwaitingDebridDownload(download, () => !signal?.aborted);
    } else {
      await DownloadOrchestrator.startPreparedDownload(download, () => !signal?.aborted, undefined, {
        replaceRemoved: true,
      });
    }

    const receipt = await downloadsSublevel.get(gameKey);
    return receipt?.uri === uri ? finishQueueReceipt(receipt, download.timestamp, candidate.gameTitle, signal) : { state: "failed" };
  } catch (error) {
    logger.warn("[Cerberus] Could not queue catalogue download", error);
    return { state: "failed" };
  }
}


async function finishQueueReceipt(
  receipt: Download | undefined,
  timestamp: number | undefined,
  title: string,
  signal?: AbortSignal
): Promise<AgentDownloadResult> {
  if (!receipt || timestamp === undefined || receipt.timestamp !== timestamp) return { state: "failed" };
  const state = receipt.status === "complete" || receipt.status === "seeding" ? "finished"
    : receipt.status === "active" ? "downloading"
      : receipt.awaitingDebrid ? "awaiting"
        : receipt.status === "paused" && receipt.queued ? "queued"
          : "failed";
  if (state !== "failed") {
    if (state !== "finished") {
      const { trackAgentDownload, cancelTrackedAgentDownload } = await import("../tasks/cancel-agent-download");
      trackAgentDownload(receipt, title);
      if (signal?.aborted) {
        await cancelTrackedAgentDownload(receipt);
        return { state: "failed" };
      }
    }
    if (!signal?.aborted) WindowManager.focusMainWindowAndNavigate("/downloads");
  }
  return { state };
}
