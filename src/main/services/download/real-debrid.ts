import type { RealDebridTorrentInfo } from "@types";
import { assertRealDebridFileLink, selectDebridFiles } from "./debrid-files.js";
import { canUseRealDebridArchiveLink, hasRealDebridSelection, isRealDebridArchiveCandidate, waitForRealDebridLinks } from "./real-debrid-links.js";
import { getRealDebridFiles } from "./real-debrid-files.js";
import { RealDebridClientLayer1 } from "./real-debrid/real-debrid-layer-1";
import { RealDebridDownloadEntry } from "./real-debrid/real-debrid-shared";
export * from "./real-debrid/real-debrid-shared";

export class RealDebridClient extends RealDebridClientLayer1 {
  protected static async getArchiveEntry(
    info: RealDebridTorrentInfo,
    selectedIndices?: number[],
    signal?: AbortSignal
  ): Promise<RealDebridDownloadEntry> {
    const unlocked = await this.unrestrictLink(info.links[0], signal);
    if (
      !canUseRealDebridArchiveLink(info, unlocked.filename, selectedIndices)
    ) {
      throw new Error("Real-Debrid returned an invalid torrent archive.");
    }
    const [file] = getRealDebridFiles({
      ...info,
      files: [
        {
          id: 0,
          path: `/${unlocked.filename}`,
          bytes: unlocked.filesize,
          selected: 1,
        },
      ],
    });
    const selection = info.files
      .filter((file) => file.selected)
      .map((file) => file.id)
      .sort((a, b) => a - b)
      .join(",");
    return {
      ...file,
      url: info.links[0],
      isLocked: true,
      isArchive: true,
      chunks: unlocked.chunks,
      preparedLink: { url: unlocked.download, resolvedAt: Date.now() },
      resourceId: `realDebrid:${info.hash.toLowerCase()}:archive:${selection}`,
    };
  }

  static async getDownloadEntriesWithTorrent(
    uri: string,
    selectedIndices?: number[],
    preferredId?: string,
    signal?: AbortSignal
  ): Promise<{
    torrentId: string | null;
    entries: RealDebridDownloadEntry[] | null;
  }> {
    signal?.throwIfAborted();
    if (!uri.startsWith("magnet:")) {
      const unlocked = await this.unrestrictLink(uri, signal);
      return {
        torrentId: null,
        entries: [
          {
            index: 0,
            path: unlocked.filename,
            size: unlocked.filesize,
            url: unlocked.download,
            isLocked: false,
            chunks: unlocked.chunks,
          },
        ],
      };
    }

    const initial = await this.getTorrentOrPending(
      uri,
      preferredId,
      signal,
      selectedIndices === undefined
    );
    if (!initial.info) return { torrentId: initial.torrentId, entries: null };
    if (!initial.info.files?.length) {
      await this.selectFiles(initial.info.id, undefined, signal);
      return { torrentId: initial.info.id, entries: null };
    }
    const requestedFiles = selectDebridFiles(
      getRealDebridFiles(initial.info),
      selectedIndices
    );
    if (requestedFiles.every((file) => file.size === 0)) {
      return {
        torrentId: initial.info.id,
        entries: requestedFiles.map((file) => ({
          ...file,
          url: "about:blank",
          isLocked: false,
        })),
      };
    }
    const selectedTorrent = await this.restartTorrentForSelection(
      uri,
      initial.info,
      selectedIndices,
      signal
    );
    if (!selectedTorrent.info) {
      return { torrentId: selectedTorrent.torrentId, entries: null };
    }
    const info = selectedTorrent.info;

    const files = getRealDebridFiles(info).map((file, index) => ({
      ...file,
      selected: Boolean(info.files[index].selected),
    }));
    const requested = selectDebridFiles(files, selectedIndices);

    if (info.status === "waiting_files_selection") {
      await this.selectFiles(
        info.id,
        selectedIndices === undefined
          ? undefined
          : requested.map((file) => file.index),
        signal
      );
    }

    const ready = await waitForRealDebridLinks(
      () => this.getTorrentInfo(info.id, signal),
      undefined,
      info.status === "downloaded" ? info : undefined,
      signal,
      true
    );
    if (
      !ready ||
      !hasRealDebridSelection(
        ready.info,
        requested.map((file) => file.index)
      )
    ) {
      return { torrentId: info.id, entries: null };
    }
    if (isRealDebridArchiveCandidate(ready.info)) {
      return {
        torrentId: info.id,
        entries: [
          await this.getArchiveEntry(ready.info, selectedIndices, signal),
        ],
      };
    }

    const normalized = getRealDebridFiles(ready.info);
    const entries = ready.selectedFiles.map((file, index) => ({
      ...normalized.find((entry) => entry.index === file.id)!,
      url: ready.info.links[index],
      isLocked: true,
    }));
    return {
      torrentId: info.id,
      entries: selectDebridFiles(entries, selectedIndices),
    };
  }

  static async getDownloadEntries(
    uri: string,
    selectedIndices?: number[],
    signal?: AbortSignal
  ): Promise<RealDebridDownloadEntry[] | null> {
    return (
      await this.getDownloadEntriesWithTorrent(
        uri,
        selectedIndices,
        undefined,
        signal
      )
    ).entries;
  }

  static async unlockFileWithDetails(
    link: string,
    expectedPath: string,
    expectedSize: number,
    signal?: AbortSignal
  ) {
    const file = await this.unrestrictLink(link, signal);
    assertRealDebridFileLink(
      expectedPath,
      expectedSize,
      file.filename,
      file.filesize
    );
    return { url: file.download, chunks: file.chunks };
  }

  static async unlockFile(
    link: string,
    expectedPath: string,
    expectedSize: number,
    signal?: AbortSignal
  ) {
    return (
      await this.unlockFileWithDetails(link, expectedPath, expectedSize, signal)
    ).url;
  }

  public static async getDownloadUrl(uri: string, signal?: AbortSignal) {
    const entries = await this.getDownloadEntries(uri, undefined, signal);
    const first = entries?.[0];
    if (!first) return null;
    if (first.preparedLink) return first.preparedLink.url;
    if (!first.isLocked) return first.url;
    return this.unlockFile(
      first.url,
      first.sourcePath ?? first.path,
      first.isArchive ? 0 : first.size,
      signal
    );
  }
}
