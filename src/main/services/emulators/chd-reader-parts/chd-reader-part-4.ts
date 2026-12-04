import { promises as fs } from "node:fs";
import { logger } from "@main/services/logger";
import { readAt, inflateRaw, zstdDecode, decodeCdHunk, parseHeader, decodeMap } from "./chd-reader-part-3";
import { COMPRESSION_NONE, COMPRESSION_SELF, COMPRESSION_PARENT, COMPRESSION_TYPE_3, CODEC_ZLIB, CODEC_LZMA, CODEC_ZSTD, CODEC_CD_ZLIB, CODEC_CD_LZMA, CODEC_CD_ZSTD, beU32, untag } from "./chd-reader-part-1";
import { lzmaDecode } from "./chd-reader-part-2";
import type { ChdHeader } from "./chd-reader-part-2";
import type { MapEntry } from "./chd-reader-part-3";

export const decodeHunk = async (
  fh: fs.FileHandle,
  header: ChdHeader,
  entries: MapEntry[],
  hunkIndex: number,
  depth = 0
): Promise<Buffer | null> => {
  if (depth > 8 || hunkIndex < 0 || hunkIndex >= entries.length) return null;
  const entry = entries[hunkIndex];
  const { hunkbytes, compression } = header;

  if (!header.compressed) {
    if (entry.offset === 0) return Buffer.alloc(hunkbytes);
    return readAt(fh, entry.offset, hunkbytes);
  }

  switch (entry.comp) {
    case COMPRESSION_NONE:
      return readAt(fh, entry.offset, entry.length);
    case COMPRESSION_SELF:
      return decodeHunk(fh, header, entries, entry.offset, depth + 1);
    case COMPRESSION_PARENT:
      return null;
    default:
      break;
  }

  if (entry.comp > COMPRESSION_TYPE_3) return null;
  const codec = compression[entry.comp];
  const compressed = await readAt(fh, entry.offset, entry.length);

  switch (codec) {
    case CODEC_ZLIB:
      return inflateRaw(compressed);
    case CODEC_LZMA:
      return lzmaDecode(compressed, hunkbytes);
    case CODEC_ZSTD:
      return zstdDecode(compressed);
    case CODEC_CD_ZLIB:
      return decodeCdHunk(compressed, hunkbytes, (input) => inflateRaw(input));
    case CODEC_CD_LZMA:
      return decodeCdHunk(compressed, hunkbytes, (input, outLen) =>
        lzmaDecode(input, outLen)
      );
    case CODEC_CD_ZSTD:
      return decodeCdHunk(compressed, hunkbytes, (input) => zstdDecode(input));
    default:
      return null;
  }
};

export const CHD_SCAN_LIMIT = 16 * 1024 * 1024;

export const MAX_HUNKS_SCANNED = 24000;

export interface ChdScanResult {
  chunks: Buffer[];
}

export const readChdLeadingData = async (
  filePath: string
): Promise<ChdScanResult | null> => {
  let fh: fs.FileHandle | null = null;
  try {
    fh = await fs.open(filePath, "r");
    const headerRaw = await readAt(fh, 0, 124);
    const header = parseHeader(headerRaw);
    if (!header) {
      logger.log("[chd] unsupported header", {
        filePath,
        magic: headerRaw.toString("latin1", 0, 8),
        version: headerRaw.length >= 16 ? beU32(headerRaw, 12) : -1,
      });
      return null;
    }

    const entries = await decodeMap(fh, header);
    if (!entries) {
      logger.log("[chd] map decode failed", {
        filePath,
        version: header.version,
        codecs: header.compression.map(untag),
      });
      return null;
    }

    const chunks: Buffer[] = [];
    let decoded = 0;
    let skipped = 0;
    const maxHunks = Math.min(header.hunkcount, MAX_HUNKS_SCANNED);
    for (let h = 0; h < maxHunks && decoded < CHD_SCAN_LIMIT; h++) {
      let chunk: Buffer | null;
      try {
        chunk = await decodeHunk(fh, header, entries, h);
      } catch {
        skipped += 1;
        continue;
      }
      // A hunk we can't decode (e.g. a cdfl/FLAC audio hunk) must NOT abort the
      // scan — skip it and keep reading the data hunks, where the serial lives.
      if (!chunk) {
        skipped += 1;
        continue;
      }
      chunks.push(chunk);
      decoded += chunk.length;
    }

    logger.log("[chd] leading-data scan", {
      filePath,
      version: header.version,
      codecs: header.compression.map(untag),
      hunkcount: header.hunkcount,
      hunksDecoded: chunks.length,
      hunksSkipped: skipped,
      bytesDecoded: decoded,
    });

    return chunks.length > 0 ? { chunks } : null;
  } catch {
    return null;
  } finally {
    await fh?.close();
  }
};
