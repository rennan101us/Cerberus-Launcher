import { readResourceIdentity, saveCompletedResourceIdentity } from "../../range-download-state";
import path from "node:path";
import fs from "node:fs";
import { isZipDownloadUrl } from "../../debrid-files";
import { getRangeSizeForRequestBudget } from "../../parallel-range-download";
import { type JsHttpDownloaderOptions } from "../../js-http-downloader";
import { TORBOX_MAX_PARALLEL_RANGES, realDebridConnections, type JsBatchEntry, type JsBatchState } from "../download-manager-types";
import { DownloadManagerLayer7 } from "./dm-layer-7";

export class DownloadManagerLayer8 extends DownloadManagerLayer7 {
  protected static getBatchDownloadOptions(
    batch: JsBatchState,
    entry: JsBatchEntry,
    url: string
  ): JsHttpDownloaderOptions {
    const torBoxParallel = batch.provider === "torBox" && !entry.isZip;
    const resourceId = this.getBatchResourceId(batch, entry);
    const filePath = path.join(batch.savePath, entry.filename);
    const options: JsHttpDownloaderOptions = {
      url,
      savePath: batch.savePath,
      headers: entry.headers,
      allowParallelRanges:
        batch.provider === "allDebrid" || batch.provider === "hoster"
          ? undefined
          : !entry.isZip &&
            (batch.provider === "torBox" ||
              (batch.provider === "realDebrid" &&
                !isZipDownloadUrl(url, entry.filename))),
      parallelRangeSize: torBoxParallel
        ? getRangeSizeForRequestBudget(
            entry.size ?? 0,
            TORBOX_MAX_PARALLEL_RANGES
          )
        : undefined,
      probeUnboundedRange: batch.provider === "realDebrid",
      parallelRangeConnections:
        batch.provider === "realDebrid"
          ? realDebridConnections(entry.chunks)
          : undefined,
      maxParallelRanges: torBoxParallel
        ? TORBOX_MAX_PARALLEL_RANGES
        : undefined,
      preserveFilename: true,
      // New hoster parts record their source before writing; legacy partials stay unidentified.
      requireResourceIdentity:
        (batch.provider === "realDebrid" &&
          (entry.isZip === true || readResourceIdentity(filePath) !== null)) ||
        (batch.provider === "hoster" &&
          (!fs.existsSync(filePath) ||
            readResourceIdentity(filePath) !== null)),
      resourceId,
      beforeComplete:
        batch.provider === "realDebrid" || batch.provider === "hoster"
          ? (completedPath) =>
              saveCompletedResourceIdentity(completedPath, resourceId)
          : undefined,
      expectedSize:
        (batch.provider === "torBox" || batch.provider === "realDebrid") &&
        !entry.isZip
          ? entry.size
          : undefined,
      requireRangeResume:
        batch.provider === "realDebrid" ||
        (!entry.isZip && batch.provider === "torBox"),
      // Verify saved bytes even for single-connection Real-Debrid files.
      verifyResumePrefix:
        batch.provider === "realDebrid" || Boolean(entry.isZip),
      filename:
        batch.provider === "torBox"
          ? entry.filename
          : this.sanitizeRelativePath(entry.filename),
    };
    options.refreshUrl = this.getBatchUrlRefresh(batch, entry, options);
    return options;
  }
}
