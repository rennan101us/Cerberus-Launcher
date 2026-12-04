import zlib from "node:zlib";
import { XTS_SECTOR_SIZE, createSectorDecryptor, type Ps4PkgKeys } from "../ps4-pkg-crypto";
import { Ps4PkgError, readExactly, type Ps4PkgInfo } from "../ps4-pkg-info";

export const ENTRY_KEYS_ID = 0x10;

export const IMAGE_KEY_ID = 0x20;

export const FIRST_GAME_DATA_ENTRY_ID = 0x400;

export const PFS_SEED_OFFSET = 0x370;

export const PFSC_MAGIC = 0x43534650;

export const PFSC_SCAN_START = 0x20000;

export const PFSC_SCAN_STEP = 0x10000;

export const PFS_MAGIC = 20130315n;

export const MIN_PFSC_BLOCK_SIZE = 0x1000;

export const MAX_PFSC_BLOCK_SIZE = 0x100000;

export const PFS_MODE_SIGNED = 0x1;

export const PFS_MODE_64BIT = 0x2;

export const INODE_HEADER_SIZE = 0x64;

export const DIRENT_HEADER_SIZE = 0x10;

export const DIRENT_FILE = 2;

export const FLAT_BLOCK_MARKER = -1;

export const DIRENT_DIRECTORY = 3;

export interface Ps4PkgExtractProgress {
  /** Bytes written by this shard, out of the bytes this shard writes. */
  writtenBytes: number;
  totalBytes: number;
  /** Bytes of every file in the PKG. */
  pkgBytes: number;
}

export interface Ps4PkgExtractShard {
  index: number;
  count: number;
}

export interface Ps4PkgExtractOptions {
  pkgPath: string;
  outputDirectory: string;
  onProgress?: (progress: Ps4PkgExtractProgress) => void;
  keys: Ps4PkgKeys;
  /** Extracts only one share of the files, so several workers can split a PKG. */
  shard?: Ps4PkgExtractShard;
}

export interface Inode {
  size: number;
  blocks: number;
  firstBlock: number;
  secondBlock: number;
}

export interface PfsFile {
  relativePath: string;
  inode: Inode;
}

export const isSafeName = (name: string) =>
  name !== "" &&
  name !== "." &&
  name !== ".." &&
  !name.includes("/") &&
  !name.includes("\\") &&
  !name.includes("\0");

export class OuterImage {
  private readonly decryptSectors: (data: Buffer, sector: number) => Buffer;

  constructor(
    private readonly fd: number,
    private readonly info: Ps4PkgInfo,
    ekpfs: Buffer
  ) {
    const seed = readExactly(fd, info.pfsImageOffset + PFS_SEED_OFFSET, 16);
    this.decryptSectors = createSectorDecryptor(ekpfs, seed);
  }

  read(offset: number, length: number) {
    const start = offset - (offset % XTS_SECTOR_SIZE);
    const end =
      Math.ceil((offset + length) / XTS_SECTOR_SIZE) * XTS_SECTOR_SIZE;
    const plain = this.decryptSectors(
      readExactly(this.fd, this.info.pfsImageOffset + start, end - start),
      start / XTS_SECTOR_SIZE
    );
    return plain.subarray(offset - start, offset - start + length);
  }

  findPfsc() {
    const limit = this.info.pfsImageSize;
    for (
      let offset = PFSC_SCAN_START;
      offset < limit;
      offset += PFSC_SCAN_STEP
    ) {
      if (this.read(offset, 4).readUInt32LE(0) === PFSC_MAGIC) return offset;
    }
    throw new Ps4PkgError(
      "unsupported_pkg",
      "Could not find the game image in the PKG"
    );
  }
}

export class InnerImage {
  private readonly blockSize: number;
  private readonly blockOffsets: number[];
  private cachedIndex = -1;
  private cachedBlock: Buffer = Buffer.alloc(0);

  constructor(
    private readonly outer: OuterImage,
    private readonly pfscOffset: number
  ) {
    const header = outer.read(pfscOffset, 0x30);
    this.blockSize = Number(header.readBigUInt64LE(0x10));
    if (
      this.blockSize < MIN_PFSC_BLOCK_SIZE ||
      this.blockSize > MAX_PFSC_BLOCK_SIZE
    ) {
      throw new Ps4PkgError("unsupported_pkg", "Unexpected PFS block size");
    }
    const tableOffset = Number(header.readBigUInt64LE(0x18));
    const dataLength = Number(header.readBigUInt64LE(0x28));
    const blockCount = Math.ceil(dataLength / this.blockSize);
    const table = outer.read(pfscOffset + tableOffset, (blockCount + 1) * 8);
    this.blockOffsets = Array.from({ length: blockCount + 1 }, (_, index) =>
      Number(table.readBigUInt64LE(index * 8))
    );
  }

  private block(index: number) {
    if (index === this.cachedIndex) return this.cachedBlock;

    const start = this.blockOffsets[index];
    const end = this.blockOffsets[index + 1];
    if (start === undefined || end === undefined) {
      throw new Ps4PkgError("unsupported_pkg", `Missing PFS block ${index}`);
    }

    if (end < start || end - start > this.blockSize) {
      throw new Ps4PkgError("unsupported_pkg", `Bad PFS block ${index}`);
    }
    const stored = this.outer.read(this.pfscOffset + start, end - start);
    let block: Buffer;
    if (stored.length === this.blockSize) block = stored;
    else if (stored.length === 0) block = Buffer.alloc(this.blockSize);
    else block = zlib.inflateSync(stored, { maxOutputLength: this.blockSize });
    // A short block would leave the rest of the output uninitialized.
    if (block.length !== this.blockSize) {
      throw new Ps4PkgError("unsupported_pkg", `Bad PFS block ${index}`);
    }

    this.cachedIndex = index;
    this.cachedBlock = block;
    return block;
  }

  read(offset: number, length: number) {
    const output = Buffer.allocUnsafe(length);
    let copied = 0;
    while (copied < length) {
      const position = offset + copied;
      const index = Math.floor(position / this.blockSize);
      const inBlock = position % this.blockSize;
      const count = Math.min(this.blockSize - inBlock, length - copied);
      this.block(index).copy(output, copied, inBlock, inBlock + count);
      copied += count;
    }
    return output;
  }
}
