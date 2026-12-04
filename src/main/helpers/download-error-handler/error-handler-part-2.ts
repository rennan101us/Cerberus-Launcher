import { AxiosError } from "axios";
import { GOFILE_UNEXPECTED_RESPONSE_MESSAGE } from "@main/services/hosters/gofile-errors";
import { Downloader, DownloadError, SubscriptionRequiredError, UserNotLoggedInError } from "@shared";
import { findErrorCode, TLS_ERROR_CODE_PREFIXES, NETWORK_ERROR_CODES, handleAxiosError, HYDRA_UNLOCK_DOWNLOADERS, KNOWN_DOWNLOAD_ERRORS } from "./error-handler-part-1";
import type { DownloadErrorResult } from "./error-handler-part-1";

export const handleNetworkError = (err: unknown): DownloadErrorResult | null => {
  const code = findErrorCode(err);
  if (!code) return null;

  if (TLS_ERROR_CODE_PREFIXES.some((prefix) => code.startsWith(prefix))) {
    return { ok: false, error: DownloadError.NetworkCertificateRejected };
  }

  if (NETWORK_ERROR_CODES.has(code)) {
    return { ok: false, error: DownloadError.NetworkUnreachable };
  }

  return null;
};

export const HOST_NAMES: Partial<Record<Downloader, string>> = {
  [Downloader.FuckingFast]: "FuckingFast",
};

export const GOFILE_FILE_GONE_PATTERNS = [
  "content not found",
  "has expired",
  "no file links found",
  "failed to validate download url: 404",
  "failed to validate download url: 410",
];

export const handleHostSpecificError = (
  message: string,
  downloader: Downloader
): DownloadErrorResult | null => {
  if (
    downloader === Downloader.Gofile &&
    (message.includes("RATE_LIMIT:") || message.includes("error-rateLimit"))
  ) {
    return { ok: false, error: DownloadError.GofileQuotaExceeded };
  }

  if (downloader === Downloader.Gofile) {
    const normalizedMessage = message.toLowerCase();

    if (
      GOFILE_FILE_GONE_PATTERNS.some((pattern) =>
        normalizedMessage.includes(pattern)
      )
    ) {
      return { ok: false, error: DownloadError.HosterUnlockFileNotFound };
    }

    if (
      normalizedMessage.includes(
        GOFILE_UNEXPECTED_RESPONSE_MESSAGE.toLowerCase()
      )
    ) {
      return { ok: false, error: DownloadError.HosterUnlockUnavailable };
    }
  }

  const hostName = HOST_NAMES[downloader];
  if (!hostName) return null;

  if (message.includes("Rate limit")) {
    return { ok: false, error: `${hostName}: Rate limit exceeded` };
  }

  if (message.includes("not found") || message.includes("deleted")) {
    return { ok: false, error: `${hostName}: File not found` };
  }

  return null;
};

export const mapTorrentErrorCode = (code: string): DownloadErrorResult | null => {
  if (code === "invalid_magnet") {
    return { ok: false, error: DownloadError.InvalidMagnet };
  }

  if (code === "metadata_timeout") {
    return { ok: false, error: DownloadError.TorrentMetadataTimeout };
  }

  if (code === "metadata_incomplete") {
    return { ok: false, error: DownloadError.TorrentMetadataIncomplete };
  }

  if (code === "empty_selection") {
    return { ok: false, error: DownloadError.TorrentNoFilesSelected };
  }

  if (code === "invalid_file_indices") {
    return { ok: false, error: DownloadError.TorrentInvalidFileSelection };
  }

  if (code === "too_many_files") {
    return { ok: false, error: DownloadError.TorrentTooManyFiles };
  }

  if (code === "invalid_trackers") {
    return { ok: false, error: DownloadError.TorrentInvalidTrackers };
  }

  return null;
};

export const handleThrownError = (
  err: Error,
  downloader: Downloader
): DownloadErrorResult => {
  if (downloader === Downloader.Torrent) {
    const mapped = mapTorrentErrorCode(err.message);
    if (mapped) return mapped;
  }

  return (
    handleHostSpecificError(err.message, downloader) ??
    handleNetworkError(err) ?? { ok: false, error: err.message }
  );
};

export const handleDownloadError = (
  err: unknown,
  downloader: Downloader
): DownloadErrorResult => {
  if (err instanceof AxiosError) {
    const result = handleAxiosError(err, downloader);
    if (result) return result;
  }

  if (
    err instanceof SubscriptionRequiredError &&
    downloader === Downloader.VikingFile
  ) {
    return { ok: false, error: DownloadError.VikingFileSubscriptionRequired };
  }

  if (
    err instanceof UserNotLoggedInError &&
    HYDRA_UNLOCK_DOWNLOADERS.has(downloader)
  ) {
    return { ok: false, error: DownloadError.HosterUnlockLoginRequired };
  }

  if (err instanceof Error) return handleThrownError(err, downloader);

  return { ok: false };
};

export const isKnownDownloadError = (err: unknown) => {
  return err instanceof Error && KNOWN_DOWNLOAD_ERRORS.has(err.message);
};
