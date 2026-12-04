import { AxiosError } from "axios";
import { Downloader, DownloadError } from "@shared";

export type DownloadErrorResult = { ok: false; error?: string };

export const KNOWN_DOWNLOAD_ERRORS = new Set<string>(Object.values(DownloadError));

export const HYDRA_UNLOCK_DOWNLOADERS = new Set<Downloader>([]);

export const handleHydraUnlockError = (
  err: AxiosError,
  downloader: Downloader
): DownloadErrorResult | null => {
  if (!HYDRA_UNLOCK_DOWNLOADERS.has(downloader)) return null;

  const status = err.response?.status;
  const data = err.response?.data;
  const message =
    typeof data === "string"
      ? data
      : (data as { message?: unknown } | undefined)?.message;

  if (status === 429 && downloader === Downloader.VikingFile) {
    return { ok: false, error: DownloadError.VikingFileQuotaExceeded };
  }

  if (
    status === 400 &&
    downloader === Downloader.VikingFile &&
    typeof message === "string"
  ) {
    return { ok: false, error: DownloadError.VikingFileSubscriptionRequired };
  }

  if (status === 401) {
    return { ok: false, error: DownloadError.HosterUnlockLoginRequired };
  }

  if (status === 404) {
    return { ok: false, error: DownloadError.HosterUnlockFileNotFound };
  }

  if (status === 502) {
    return { ok: false, error: DownloadError.HosterUnlockUnavailable };
  }

  return null;
};

export const handleAxiosError = (
  err: AxiosError,
  downloader: Downloader
): DownloadErrorResult | null => {
  const rpcErrorCode = (err.response?.data as { error?: string } | undefined)
    ?.error;

  if (downloader === Downloader.Torrent) {
    if (rpcErrorCode === "invalid_magnet") {
      return { ok: false, error: DownloadError.InvalidMagnet };
    }

    if (rpcErrorCode === "metadata_timeout") {
      return { ok: false, error: DownloadError.TorrentMetadataTimeout };
    }

    if (rpcErrorCode === "metadata_incomplete") {
      return { ok: false, error: DownloadError.TorrentMetadataIncomplete };
    }

    if (rpcErrorCode === "empty_selection") {
      return { ok: false, error: DownloadError.TorrentNoFilesSelected };
    }

    if (rpcErrorCode === "invalid_file_indices") {
      return { ok: false, error: DownloadError.TorrentInvalidFileSelection };
    }

    if (rpcErrorCode === "too_many_files") {
      return { ok: false, error: DownloadError.TorrentTooManyFiles };
    }

    if (rpcErrorCode === "invalid_trackers") {
      return { ok: false, error: DownloadError.TorrentInvalidTrackers };
    }

    if (rpcErrorCode) {
      return { ok: false, error: DownloadError.TorrentFilesUnavailable };
    }
  }

  if (err.response?.status === 429 && downloader === Downloader.Gofile) {
    return { ok: false, error: DownloadError.GofileQuotaExceeded };
  }

  if (err.response?.status === 403 && downloader === Downloader.RealDebrid) {
    return { ok: false, error: DownloadError.RealDebridAccountNotAuthorized };
  }

  if (
    (err.response?.status === 401 || err.response?.status === 403) &&
    downloader === Downloader.Premiumize
  ) {
    return { ok: false, error: DownloadError.PremiumizeAccountNotAuthorized };
  }

  if (
    (err.response?.status === 401 || err.response?.status === 403) &&
    downloader === Downloader.AllDebrid
  ) {
    return { ok: false, error: DownloadError.AllDebridAccountNotAuthorized };
  }

  if (err.response?.status === 429 && downloader === Downloader.Premiumize) {
    return { ok: false, error: DownloadError.PremiumizeRateLimitExceeded };
  }

  if (err.response?.status === 429 && downloader === Downloader.AllDebrid) {
    return { ok: false, error: DownloadError.AllDebridRateLimitExceeded };
  }

  if (err.response?.status === 503 && downloader === Downloader.Premiumize) {
    return { ok: false, error: DownloadError.PremiumizeUnavailable };
  }

  if (err.response?.status === 503 && downloader === Downloader.AllDebrid) {
    return { ok: false, error: DownloadError.AllDebridUnavailable };
  }

  const hydraUnlockResult = handleHydraUnlockError(err, downloader);
  if (hydraUnlockResult) return hydraUnlockResult;

  if (downloader === Downloader.TorBox) {
    const status = err.response?.status;

    if (status === 401 || status === 403) {
      return { ok: false, error: DownloadError.TorBoxAccountNotAuthorized };
    }

    if (status === 429) {
      return { ok: false, error: DownloadError.TorBoxRateLimitExceeded };
    }

    if (status === 503) {
      return { ok: false, error: DownloadError.TorBoxUnavailable };
    }

    const detail = (err.response?.data as { detail?: unknown } | undefined)
      ?.detail;

    if (typeof detail === "string" && detail.length > 0) {
      return { ok: false, error: detail };
    }
  }

  return null;
};

export const NETWORK_ERROR_CODES = new Set([
  "EAI_AGAIN",
  "ECONNABORTED",
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "EPIPE",
  "ETIMEDOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_SOCKET",
]);

export const TLS_ERROR_CODE_PREFIXES = [
  "CERT_",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "ERR_TLS_",
  "SELF_SIGNED_CERT",
  "UNABLE_TO_",
];

export const MAX_CAUSE_DEPTH = 5;

export const stringifyUnknownError = (err: unknown): string => {
  if (typeof err === "string") return err;
  if (typeof err === "number" || typeof err === "boolean") return `${err}`;
  if (err === null) return "null";
  if (err === undefined) return "undefined";

  try {
    return JSON.stringify(err) ?? "unknown error";
  } catch {
    return "unknown error";
  }
};

export const describeErrorCause = (err: unknown): string => {
  const parts: string[] = [];

  let current = err;

  for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth++) {
    if (!(current instanceof Error)) break;

    const code = (current as Error & { code?: unknown }).code;
    parts.push(
      typeof code === "string"
        ? `${current.name}(${code}): ${current.message}`
        : `${current.name}: ${current.message}`
    );

    current = current.cause;
  }

  return parts.join(" <- ") || stringifyUnknownError(err);
};

export const findErrorCode = (err: unknown): string | null => {
  let current = err;

  for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth++) {
    if (!(current instanceof Error)) return null;

    const code = (current as Error & { code?: unknown }).code;
    if (typeof code === "string") return code;

    current = current.cause;
  }

  return null;
};
