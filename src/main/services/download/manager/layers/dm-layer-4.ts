import { getRangeDownloadedBytes } from "../../range-download-state";
import { DownloadError, resolveArchiveOrgFile } from "@shared";
import type { Download, DownloadFile } from "@types";
import { VikingFileApi, RootzApi, FileKeeperApi } from "../../../hosters";
import { RealDebridClient } from "../../real-debrid";
import path from "node:path";
import fs from "node:fs";
import { logger } from "../../../logger";
import { TorBoxClient } from "../../torbox";
import { selectTorBoxFiles } from "../../torbox-files";
import { PremiumizeClient } from "../../premiumize";
import { AllDebridClient } from "../../all-debrid";
import { isZipDownloadUrl } from "../../debrid-files";
import { assertMultipartHosterDownloadsEnabled } from "../../multipart-hoster-feature";
import { realDebridConnections } from "../download-manager-types";
import { DownloadManagerLayer3 } from "./dm-layer-3";

export class DownloadManagerLayer4 extends DownloadManagerLayer3 {
  protected static async getRealDebridDownloadOptions(
    download: Download,
    resumingFilename?: string
  ) {
    const resolved = await RealDebridClient.getDownloadEntriesWithTorrent(
      download.uri,
      download.fileIndices,
      download.realDebridTorrentId
    );
    if (resolved.torrentId) download.realDebridTorrentId = resolved.torrentId;
    const entries = resolved.entries;
    const first = entries?.[0];
    let downloadUrl: string | null = null;
    if (first) {
      const expectedSize = first.isArchive ? 0 : first.size;
      downloadUrl =
        first.preparedLink?.url ??
        (first.isLocked
          ? await RealDebridClient.unlockFile(
              first.url,
              first.sourcePath ?? first.path,
              expectedSize
            )
          : first.url);
    }
    if (!downloadUrl) throw new Error(DownloadError.NotCachedOnRealDebrid);
    const filename = this.resolveFilename(
      resumingFilename,
      download.uri,
      downloadUrl
    );
    return {
      ...this.buildDownloadOptions(
        downloadUrl,
        download.downloadPath,
        filename
      ),
      allowParallelRanges: !isZipDownloadUrl(downloadUrl, first?.path),
      parallelRangeConnections: realDebridConnections(first?.chunks),
      probeUnboundedRange: true,
      totalSize: entries?.reduce((sum, entry) => sum + entry.size, 0),
    };
  }

  protected static async getPremiumizeDownloadOptions(
    download: Download,
    resumingFilename?: string
  ) {
    const downloadUrl = await PremiumizeClient.getDownloadUrl(download.uri);
    if (!downloadUrl) throw new Error(DownloadError.NotCachedOnPremiumize);
    const filename = this.resolveFilename(
      resumingFilename,
      download.uri,
      downloadUrl
    );
    return this.buildDownloadOptions(
      downloadUrl,
      download.downloadPath,
      filename
    );
  }

  protected static async getAllDebridDownloadOptions(
    download: Download,
    resumingFilename?: string
  ) {
    const downloadInfo = await AllDebridClient.getDownloadInfo(download.uri);
    if (!downloadInfo?.url) throw new Error(DownloadError.NotCachedOnAllDebrid);
    const filename = resumingFilename
      ? this.sanitizeRelativePath(resumingFilename)
      : downloadInfo.filename
        ? this.sanitizeRelativePath(downloadInfo.filename)
        : this.resolveFilename(undefined, download.uri, downloadInfo.url);
    return this.buildDownloadOptions(
      downloadInfo.url,
      download.downloadPath,
      filename
    );
  }

  protected static getDebridOutputPath(
    download: Download,
    file: { index: number; path: string },
    fileCount: number
  ): string {
    if (fileCount !== 1 || !file.path.toLowerCase().endsWith(".zip"))
      return file.path;
    const filename = file.path.split(/[\\/]/).at(-1)!;
    // Keep existing partials at their original path; new single ZIPs need no wrapper folder.
    const previous = download.files?.find((item) => item.index === file.index);
    const existingPath = previous?.path ?? file.path;
    this.assertSafeBatchPath(download.downloadPath, existingPath);
    if (
      existingPath.split(/[\\/]/).at(-1) === filename &&
      getRangeDownloadedBytes(path.join(download.downloadPath, existingPath)) >
        0
    )
      return existingPath;
    return filename;
  }

  protected static readLocalFileProgress(
    downloadPath: string,
    files: { index: number; path: string; size?: number }[]
  ): DownloadFile[] {
    return files.map((file) => {
      this.assertSafeBatchPath(downloadPath, file.path);
      const localPath = path.join(downloadPath, file.path);
      const bytesDownloaded = getRangeDownloadedBytes(localPath);
      return {
        index: file.index,
        path: file.path,
        size: file.size ?? 0,
        bytesDownloaded,
        completed: fs.existsSync(localPath) && bytesDownloaded === file.size,
      };
    });
  }

  protected static async prepareTorBoxFiles(download: Download) {
    const manifest = await TorBoxClient.getDownloadFiles(download.uri);
    const selectedFiles = selectTorBoxFiles(manifest, download.fileIndices);
    const selected = selectedFiles.map((file) => ({
      ...file,
      path: this.getDebridOutputPath(
        download,
        { index: file.id, path: file.path },
        selectedFiles.length
      ),
    }));
    download.files = this.readLocalFileProgress(
      download.downloadPath,
      selected.map((file) => ({
        index: file.id,
        path: file.path,
        size: file.size,
      }))
    );
    return { manifest, selected };
  }

  protected static async getTorBoxDownloadOptions(download: Download) {
    const { manifest, selected } = await this.prepareTorBoxFiles(download);
    const firstFile = selected[0];
    const url =
      firstFile.size === 0
        ? "about:blank"
        : await TorBoxClient.requestLink(manifest.torrentId, firstFile.id);
    return {
      ...this.buildDownloadOptions(url, download.downloadPath, firstFile.path),
      totalSize: selected.reduce((sum, file) => sum + file.size, 0),
    };
  }

  protected static async getVikingFileDownloadOptions(
    download: Download,
    resumingFilename?: string
  ) {
    logger.log(
      `[DownloadManager] Processing VikingFile download for URI: ${download.uri}`
    );
    const resolved = await VikingFileApi.resolveDownload(download.uri);
    const filename = this.resolveFilename(
      resumingFilename,
      download.uri,
      resolved.url
    );
    return this.buildDownloadOptions(
      resolved.url,
      download.downloadPath,
      filename,
      resolved.headers
    );
  }

  protected static async getRootzDownloadOptions(
    download: Download,
    resumingFilename?: string
  ) {
    const downloadUrl = await RootzApi.getDownloadUrl(download.uri);
    const filename = this.resolveFilename(
      resumingFilename,
      download.uri,
      downloadUrl
    );
    return this.buildDownloadOptions(
      downloadUrl,
      download.downloadPath,
      filename
    );
  }

  protected static async getFileKeeperDownloadOptions(
    download: Download,
    resumingFilename?: string
  ) {
    if (Array.isArray(download.parts) && download.parts.length > 1) {
      await assertMultipartHosterDownloadsEnabled();
    }
    const resolved = await FileKeeperApi.resolveDownload(download.uri);
    const filename = this.resolveFilename(
      resumingFilename,
      download.uri,
      resolved.url
    );
    return this.buildDownloadOptions(
      resolved.url,
      download.downloadPath,
      filename,
      resolved.headers
    );
  }

  protected static async getArchiveOrgDownloadOptions(
    download: Download,
    resumingFilename?: string
  ) {
    const resolvedFile = resolveArchiveOrgFile(download.uri);
    if (!resolvedFile) throw new Error(DownloadError.ArchiveOrgInvalidFileUrl);

    return this.buildDownloadOptions(
      resolvedFile.url,
      download.downloadPath,
      resumingFilename ?? this.sanitizeFilename(resolvedFile.filename)
    );
  }
}
