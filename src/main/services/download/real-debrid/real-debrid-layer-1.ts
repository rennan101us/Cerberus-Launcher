import axios, { AxiosInstance } from "axios";
import https from "node:https";
import { setTimeout as sleep } from "node:timers/promises";
import parseTorrent from "parse-torrent";
import { DownloadError } from "../../../../shared/constants.js";
import type { RealDebridAddMagnet, RealDebridTorrentInfo, RealDebridUnrestrictLink, RealDebridUser } from "@types";
import { toTorrentFilesResponse } from "../debrid-files.js";
import { hasRealDebridSelection, throwIfRealDebridTorrentFailed } from "../real-debrid-links.js";
import { getRealDebridFiles } from "../real-debrid-files.js";
import { REQUEST_TIMEOUT_MS, TORRENT_FILE_POLL_ATTEMPTS, TORRENT_FILE_POLL_DELAY_MS, TORRENT_LIST_PAGE_LIMIT } from "./real-debrid-shared";

export class RealDebridClientLayer1 {
  protected static instance: AxiosInstance;

  protected static readonly baseURL = "https://api.real-debrid.com/rest/1.0";

  protected static readonly torrentIdsByHash = new Map<string, string>();

  static authorize(apiToken: string) {
    this.torrentIdsByHash.clear();
    this.instance = axios.create({
      baseURL: this.baseURL,
      timeout: REQUEST_TIMEOUT_MS,
      headers: {
        Authorization: `Bearer ${apiToken}`,
      },
      httpsAgent: new https.Agent({ family: 4 }),
    });
  }

  static async addMagnet(magnet: string, signal?: AbortSignal) {
    const searchParams = new URLSearchParams({ magnet });

    const response = await this.instance.post<RealDebridAddMagnet>(
      "/torrents/addMagnet",
      searchParams.toString(),
      { signal }
    );

    return response.data;
  }

  static async getTorrentInfo(id: string, signal?: AbortSignal) {
    const response = await this.instance.get<RealDebridTorrentInfo>(
      `/torrents/info/${id}`,
      { signal }
    );
    return response.data;
  }

  static async getUser() {
    const response = await this.instance.get<RealDebridUser>(`/user`);
    return response.data;
  }

  protected static async selectFiles(
    id: string,
    fileIds: number[] | undefined,
    signal?: AbortSignal
  ) {
    const searchParams = new URLSearchParams({
      files: fileIds === undefined ? "all" : fileIds.join(","),
    });
    await this.instance.post(
      `/torrents/selectFiles/${id}`,
      searchParams.toString(),
      { signal }
    );
  }

  protected static async getAllTorrentsFromUser(signal?: AbortSignal) {
    const response = await this.instance.get<RealDebridTorrentInfo[]>(
      "/torrents",
      { signal, params: { limit: TORRENT_LIST_PAGE_LIMIT } }
    );

    return response.data;
  }

  static async getTorrentId(
    magnetUri: string,
    signal?: AbortSignal,
    unavailableIds?: ReadonlySet<string>
  ) {
    signal?.throwIfAborted();
    const { infoHash } = await parseTorrent(magnetUri);
    if (!infoHash) throw new Error("The magnet link has no torrent hash.");
    const cachedId = this.torrentIdsByHash.get(infoHash);
    if (cachedId && !unavailableIds?.has(cachedId)) return cachedId;

    const userTorrents = await this.getAllTorrentsFromUser(signal);
    const matches = userTorrents.filter(
      (torrent) =>
        torrent.hash?.toLowerCase() === infoHash.toLowerCase() &&
        !unavailableIds?.has(torrent.id) &&
        !["error", "dead", "virus", "magnet_error"].includes(torrent.status)
    );
    matches.sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0));
    const userTorrent =
      matches.find((torrent) => torrent.status === "downloaded") ?? matches[0];

    if (userTorrent) {
      this.torrentIdsByHash.set(infoHash, userTorrent.id);
      return userTorrent.id;
    }

    const torrent = await this.addMagnet(magnetUri, signal);
    this.torrentIdsByHash.set(infoHash, torrent.id);
    return torrent.id;
  }

  protected static assertTorrentFilePollRemaining(attempt: number) {
    if (attempt >= TORRENT_FILE_POLL_ATTEMPTS - 1)
      throw new Error(DownloadError.RealDebridTorrentNotReady);
  }

  protected static async pollTorrentFiles(
    uri: string,
    id: string,
    unavailableIds: Set<string>,
    signal?: AbortSignal,
    attempt = 0,
    allowEmptyFileSelection = false
  ): Promise<RealDebridTorrentInfo> {
    let info: RealDebridTorrentInfo;
    try {
      info = await this.getTorrentInfo(id, signal);
    } catch (error) {
      if (!axios.isAxiosError(error) || error.response?.status !== 404)
        throw error;
      const { infoHash } = await parseTorrent(uri);
      if (infoHash) this.torrentIdsByHash.delete(infoHash);
      unavailableIds.add(id);
      this.assertTorrentFilePollRemaining(attempt);
      const nextId = await this.getTorrentId(uri, signal, unavailableIds);
      return this.pollTorrentFiles(
        uri,
        nextId,
        unavailableIds,
        signal,
        attempt + 1,
        allowEmptyFileSelection
      );
    }
    signal?.throwIfAborted();
    throwIfRealDebridTorrentFailed(info);
    if (
      info.files?.length ||
      (allowEmptyFileSelection && info.status === "waiting_files_selection")
    )
      return info;
    this.assertTorrentFilePollRemaining(attempt);
    await sleep(TORRENT_FILE_POLL_DELAY_MS, undefined, { signal });
    return this.pollTorrentFiles(
      uri,
      id,
      unavailableIds,
      signal,
      attempt + 1,
      allowEmptyFileSelection
    );
  }

  protected static async getTorrentWithFiles(
    uri: string,
    preferredId?: string,
    signal?: AbortSignal,
    allowEmptyFileSelection = false
  ): Promise<RealDebridTorrentInfo> {
    signal?.throwIfAborted();
    const id = preferredId ?? (await this.getTorrentId(uri, signal));
    return this.pollTorrentFiles(
      uri,
      id,
      new Set(),
      signal,
      0,
      allowEmptyFileSelection
    );
  }

  static async getDownloadFiles(uri: string, signal?: AbortSignal) {
    const info = await this.getTorrentWithFiles(uri, undefined, signal);
    return toTorrentFilesResponse(info.filename, getRealDebridFiles(info));
  }

  static async unrestrictLink(link: string, signal?: AbortSignal) {
    const searchParams = new URLSearchParams({ link });

    const response = await this.instance.post<RealDebridUnrestrictLink>(
      "/unrestrict/link",
      searchParams.toString(),
      { signal }
    );

    return response.data;
  }

  protected static async getTorrentOrPending(
    uri: string,
    preferredId?: string,
    signal?: AbortSignal,
    allowEmptyFileSelection = false
  ) {
    try {
      const info = await this.getTorrentWithFiles(
        uri,
        preferredId,
        signal,
        allowEmptyFileSelection
      );
      return { torrentId: info.id, info };
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === DownloadError.RealDebridTorrentNotReady
      ) {
        return { torrentId: await this.getTorrentId(uri, signal), info: null };
      }
      throw error;
    }
  }

  protected static async restartTorrentForSelection(
    uri: string,
    info: RealDebridTorrentInfo,
    selectedIndices?: number[],
    signal?: AbortSignal
  ) {
    const canChangeSelection =
      info.status !== "waiting_files_selection" &&
      info.files.some((file) => file.selected);
    if (!canChangeSelection || hasRealDebridSelection(info, selectedIndices)) {
      return { torrentId: info.id, info };
    }

    const { infoHash } = await parseTorrent(uri);
    const torrent = await this.addMagnet(uri, signal);
    if (infoHash) this.torrentIdsByHash.set(infoHash, torrent.id);
    try {
      const nextInfo = await this.getTorrentWithFiles(uri, torrent.id, signal);
      return { torrentId: nextInfo.id, info: nextInfo };
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === DownloadError.RealDebridTorrentNotReady
      ) {
        return { torrentId: torrent.id, info: null };
      }
      throw error;
    }
  }
}
