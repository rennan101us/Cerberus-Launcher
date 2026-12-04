import { promises as fs } from "node:fs";
import path from "node:path";
import { logger } from "@main/services/logger";
import { resolveSniffTarget } from "../sniff-disc-platform";
import { readChdLeadingData } from "../chd-reader";
import { readCsoLeadingData } from "../cso-reader";
import { normalize } from "../sku-normalize";
import { parseParamSfo } from "../param-sfo";
import { extractTitleIdFromIso } from "../verified-ps3-iso-title-id";
import { BOOT_SKU_RE, ISO_FILENAME_SKU_RE, TAIL_BYTES, scanBuffersForRawSku } from "../sku-scan";

export const scanBuffersForSku = (chunks: Buffer[]): string | null => {
  const raw = scanBuffersForRawSku(chunks);
  return raw ? normalize(raw) : null;
};

export const CHUNK_SIZE = 1024 * 1024;

export const SCAN_LIMIT = 64 * 1024 * 1024;

export const extractChdSku = async (filePath: string): Promise<string | null> => {
  const data = await readChdLeadingData(filePath);
  if (!data) {
    logger.log("[extract-sku] chd not decodable", { filePath });
    return null;
  }
  const sku = scanBuffersForSku(data.chunks);
  logger.log("[extract-sku] chd scan", {
    filePath,
    chunks: data.chunks.length,
    sku,
  });
  return sku;
};

export const extractCsoSku = async (filePath: string): Promise<string | null> => {
  const data = await readCsoLeadingData(filePath);
  if (!data) {
    logger.log("[extract-sku] cso not decodable", { filePath });
    return null;
  }
  const sku = scanBuffersForSku(data.chunks);
  logger.log("[extract-sku] cso scan", {
    filePath,
    chunks: data.chunks.length,
    sku,
  });
  return sku;
};

export const scanTargetForSku = async (target: string): Promise<string | null> => {
  let fh: import("node:fs/promises").FileHandle | null = null;
  try {
    fh = await fs.open(target, "r");
    const stat = await fh.stat();
    logger.log("[extract-sku] opened", {
      target,
      sizeBytes: stat.size,
      scanLimitBytes: SCAN_LIMIT,
    });

    const buf = Buffer.alloc(CHUNK_SIZE);
    let offset = 0;
    let tail = "";
    let isoFallback: { sku: string; offset: number } | null = null;

    while (offset < SCAN_LIMIT) {
      const { bytesRead } = await fh.read(buf, 0, CHUNK_SIZE, offset);
      if (bytesRead === 0) break;

      const text = tail + buf.subarray(0, bytesRead).toString("latin1");

      const match = BOOT_SKU_RE.exec(text);
      if (match) {
        const sku = normalize(match[1]);
        logger.log("[extract-sku] matched (BOOT)", {
          target,
          rawMatch: match[0],
          captured: match[1],
          normalized: sku,
          offset,
        });
        return sku;
      }

      if (isoFallback === null) {
        const fileMatch = ISO_FILENAME_SKU_RE.exec(text);
        if (fileMatch) {
          const captured = `${fileMatch[1]}_${fileMatch[2]}.${fileMatch[3]}`;
          isoFallback = {
            sku: normalize(captured),
            offset: offset + (fileMatch.index ?? 0) - tail.length,
          };
        }
      }

      tail = text.slice(-TAIL_BYTES);
      offset += bytesRead;
    }

    if (isoFallback) {
      logger.log("[extract-sku] matched (ISO filename fallback)", {
        target,
        sku: isoFallback.sku,
        offset: isoFallback.offset,
      });
      return isoFallback.sku;
    }

    logger.log("[extract-sku] no match in scan window", {
      target,
      scannedBytes: offset,
    });
    return null;
  } catch (err) {
    logger.log("[extract-sku] error", { target, error: String(err) });
    return null;
  } finally {
    await fh?.close();
  }
};

export const extractPs12Sku = async (filePath: string): Promise<string | null> => {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".chd")) {
    return extractChdSku(filePath);
  }
  if (lower.endsWith(".cso")) {
    return extractCsoSku(filePath);
  }

  const target = await resolveSniffTarget(filePath);
  logger.log("[extract-sku] start", { filePath, target });
  if (!target) {
    logger.log("[extract-sku] no sniff target (unsupported format)", {
      filePath,
    });
    return null;
  }

  const targetExists = await fs
    .access(target)
    .then(() => true)
    .catch(() => false);
  if (!targetExists) {
    logger.warn("[extract-sku] sniff target missing on disk", {
      filePath,
      target,
    });
    return null;
  }

  return scanTargetForSku(target);
};

export const ISO_SFO_READ_CAP = 1024 * 1024;

export const PKG_MAGIC = 0x7f504b47;

export const extractTitleIdFromPkg = async (
  pkgPath: string
): Promise<string | null> => {
  let fh: import("node:fs/promises").FileHandle | null = null;
  try {
    fh = await fs.open(pkgPath, "r");
    const head = Buffer.alloc(0x80);
    const { bytesRead } = await fh.read(head, 0, 0x80, 0);
    if (bytesRead < 0x54) {
      logger.log("[extract-sku] pkg too short", { pkgPath, bytesRead });
      return null;
    }
    const magic = head.readUInt32BE(0);
    if (magic !== PKG_MAGIC) {
      logger.log("[extract-sku] pkg bad magic", {
        pkgPath,
        magic: magic.toString(16),
      });
      return null;
    }

    const contentId = head.subarray(0x30, 0x30 + 36).toString("latin1");
    logger.log("[extract-sku] pkg contentId", { pkgPath, contentId });
    const m = contentId.match(/[A-Z]{4}\d{5}/);
    if (m) return normalize(m[0]);

    const wider = head.subarray(0, bytesRead).toString("latin1");
    const w = wider.match(/[A-Z]{4}\d{5}/);
    if (w) {
      logger.log("[extract-sku] pkg wider match", {
        pkgPath,
        captured: w[0],
      });
      return normalize(w[0]);
    }
    logger.log("[extract-sku] pkg no titleid", { pkgPath });
    return null;
  } catch (err) {
    logger.log("[extract-sku] pkg error", { pkgPath, error: String(err) });
    return null;
  } finally {
    await fh?.close();
  }
};

export const TITLE_ID_GUESS_RE = /[A-Z]{4}\d{5}/;

export const titleIdFromPs3Directory = async (
  dirPath: string
): Promise<string | null> => {
  const sfoCandidates = [
    path.join(dirPath, "PARAM.SFO"),
    path.join(dirPath, "PS3_GAME", "PARAM.SFO"),
    path.join(dirPath, "sce_sys", "param.sfo"),
  ];
  for (const sfoPath of sfoCandidates) {
    const data = await fs.readFile(sfoPath).catch(() => null);
    if (data) {
      const id = parseParamSfo(data);
      if (id) return id;
    }
  }
  const folderGuess = TITLE_ID_GUESS_RE.exec(path.basename(dirPath));
  return folderGuess ? normalize(folderGuess[0]) : null;
};

export const titleIdFromPs3File = async (filePath: string): Promise<string | null> => {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".iso")) {
    const fromIso = await extractTitleIdFromIso(filePath);
    if (fromIso) return fromIso;
  }
  if (lower.endsWith(".pkg")) {
    const fromPkg = await extractTitleIdFromPkg(filePath);
    if (fromPkg) return fromPkg;
  }

  const fileGuess = TITLE_ID_GUESS_RE.exec(path.basename(filePath));
  if (fileGuess) return normalize(fileGuess[0]);
  const folderGuess = TITLE_ID_GUESS_RE.exec(
    path.basename(path.dirname(filePath))
  );
  if (folderGuess) return normalize(folderGuess[0]);

  return null;
};
