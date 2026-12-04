import { promises as fs } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { DF } from "../types";
import type { Ps2DirEntry, Superblock } from "../types";

export const MAGIC = "Sony PS2 Memory Card Format ";

export const SUPERBLOCK_BYTES = 0x154;

export const DIR_ENTRY_BYTES = 512;

export const FAT_ALLOCATED_BIT = 0x80000000;

export const FAT_VALUE_MASK = 0x7fffffff;

export const FAT_CHAIN_END = 0x7fffffff;

export const MAX_CHAIN_STEPS = 8192;

export const MAX_DIR_ENTRIES = 8192;

export const MAX_SAVE_FILE_BYTES = 16 * 1024 * 1024;

export interface EccDetection {
  hasEcc: boolean;
  rawPageSize: number; // on-disk bytes per page (pageLen, or pageLen + spare)
}

export const parseTod = (buf: Buffer, off: number): number => {
  // ToD: [pad u8, sec, min, hour, day, month, year u16 LE]
  const sec = buf[off + 1];
  const min = buf[off + 2];
  const hour = buf[off + 3];
  const day = buf[off + 4];
  const month = buf[off + 5];
  const year = buf.readUInt16LE(off + 6);
  if (
    year < 1980 ||
    year > 3000 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return 0;
  }
  const ms = Date.UTC(year, month - 1, day, hour, min, sec);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
};

export const parseDirEntry = (buf: Buffer, offset: number): Ps2DirEntry => {
  const mode = buf.readUInt16LE(offset);
  const length = buf.readUInt32LE(offset + 0x04);
  const createdRaw = Buffer.from(buf.subarray(offset + 0x08, offset + 0x10));
  const cluster = buf.readUInt32LE(offset + 0x10);
  const modifiedRaw = Buffer.from(buf.subarray(offset + 0x18, offset + 0x20));
  const nameBuf = buf.subarray(offset + 0x40, offset + 0x40 + 32);
  const nul = nameBuf.indexOf(0);
  const name = nameBuf
    .subarray(0, nul === -1 ? nameBuf.length : nul)
    .toString("latin1");
  return {
    mode,
    length,
    cluster,
    name,
    createdSecs: parseTod(createdRaw, 0),
    modifiedSecs: parseTod(modifiedRaw, 0),
    createdRaw,
    modifiedRaw,
    isDir: (mode & DF.DIR) !== 0,
    isFile: (mode & DF.FILE) !== 0,
    exists: (mode & DF.EXISTS) !== 0,
  };
};

export const readSuperblock = async (
  fh: FileHandle
): Promise<Superblock | null> => {
  const buf = Buffer.alloc(SUPERBLOCK_BYTES);
  const { bytesRead } = await fh.read(buf, 0, SUPERBLOCK_BYTES, 0);
  if (bytesRead < SUPERBLOCK_BYTES) return null;
  if (buf.toString("latin1", 0, MAGIC.length) !== MAGIC) return null;

  const pageLen = buf.readUInt16LE(0x28);
  const pagesPerCluster = buf.readUInt16LE(0x2a);
  if (pageLen <= 0 || pagesPerCluster <= 0) return null;

  const ifcList: number[] = [];
  for (let i = 0; i < 32; i += 1) ifcList.push(buf.readUInt32LE(0x50 + i * 4));

  const clusterSize = pageLen * pagesPerCluster;
  return {
    magic: MAGIC,
    pageLen,
    pagesPerCluster,
    pagesPerBlock: buf.readUInt16LE(0x2c),
    clustersPerCard: buf.readUInt32LE(0x30),
    allocOffset: buf.readUInt32LE(0x34),
    allocEnd: buf.readUInt32LE(0x38),
    rootDirCluster: buf.readUInt32LE(0x3c),
    ifcList,
    cardType: buf.readInt8(0x150),
    cardFlags: buf.readInt8(0x151),
    clusterSize,
    entriesPerCluster: Math.floor(clusterSize / 4),
  };
};

export const inspectPs2Card = async (
  cardFilePath: string
): Promise<"formatted" | "unformatted" | "unreadable"> => {
  let fh: FileHandle | null = null;
  try {
    fh = await fs.open(cardFilePath, "r");
    const sb = await readSuperblock(fh);
    return sb ? "formatted" : "unformatted";
  } catch {
    return "unreadable";
  } finally {
    if (fh) await fh.close().catch(() => undefined);
  }
};

export const detectEcc = (
  fileSize: number,
  sb: Superblock
): EccDetection | null => {
  const spareSize = Math.floor(sb.pageLen / 128) * 4; // 16 for 512-byte pages
  const rawEcc = sb.pageLen + spareSize;
  const totalPages = sb.clustersPerCard * sb.pagesPerCluster;

  if (totalPages > 0) {
    if (fileSize === totalPages * rawEcc)
      return { hasEcc: true, rawPageSize: rawEcc };
    if (fileSize === totalPages * sb.pageLen) {
      return { hasEcc: false, rawPageSize: sb.pageLen };
    }
  }
  // Fallback for odd-sized/truncated dumps: prefer ECC stride when it divides
  // cleanly and the raw stride does not.
  if (rawEcc > 0 && fileSize % rawEcc === 0 && fileSize % sb.pageLen !== 0) {
    return { hasEcc: true, rawPageSize: rawEcc };
  }
  if (fileSize % sb.pageLen === 0)
    return { hasEcc: false, rawPageSize: sb.pageLen };
  return null;
};
