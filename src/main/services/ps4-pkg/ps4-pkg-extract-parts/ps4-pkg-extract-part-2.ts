import fs from "node:fs";
import path from "node:path";
import { canDecryptEntry, decryptDk3, decryptEkpfs, type Ps4PkgKeys, decryptEntry } from "../ps4-pkg-crypto";
import { Ps4PkgError, readExactly, type Ps4PkgInfo } from "../ps4-pkg-info";
import { InnerImage, PFS_MAGIC, PFS_MODE_SIGNED, PFS_MODE_64BIT, INODE_HEADER_SIZE, FLAT_BLOCK_MARKER, DIRENT_HEADER_SIZE, DIRENT_DIRECTORY, DIRENT_FILE, isSafeName, FIRST_GAME_DATA_ENTRY_ID, ENTRY_KEYS_ID, IMAGE_KEY_ID, OuterImage } from "./ps4-pkg-extract-part-1";
import type { Inode, PfsFile } from "./ps4-pkg-extract-part-1";

export class PfsTree {
  private readonly blockSize: number;
  private readonly inodeSize: number;
  private readonly firstBlockOffset: number;
  private readonly pointerSize: number;
  private readonly pointerStride: number;
  private readonly inodesPerBlock: number;
  private readonly superrootInode: number;

  constructor(private readonly image: InnerImage) {
    const superblock = image.read(0, 0x50);
    if (superblock.readBigUInt64LE(0x08) !== PFS_MAGIC) {
      throw new Ps4PkgError("unsupported_pkg", "Unexpected PFS superblock");
    }

    const mode = superblock.readUInt16LE(0x1c);
    const isSigned = (mode & PFS_MODE_SIGNED) !== 0;
    const is64Bit = (mode & PFS_MODE_64BIT) !== 0;
    this.pointerSize = is64Bit ? 8 : 4;
    const digestSize = isSigned ? 32 : 0;
    this.firstBlockOffset = INODE_HEADER_SIZE + digestSize;
    this.pointerStride = digestSize + this.pointerSize;
    this.inodeSize = INODE_HEADER_SIZE + 17 * this.pointerStride;
    this.blockSize = superblock.readUInt32LE(0x20);
    this.inodesPerBlock = Math.floor(this.blockSize / this.inodeSize);
    this.superrootInode = Number(superblock.readBigUInt64LE(0x48));
  }

  private readPointer(raw: Buffer, offset: number) {
    const value =
      this.pointerSize === 8
        ? raw.readBigUInt64LE(offset)
        : BigInt(raw.readUInt32LE(offset));
    const allOnes = this.pointerSize === 8 ? 0xffffffffffffffffn : 0xffffffffn;
    return value === allOnes ? FLAT_BLOCK_MARKER : Number(value);
  }

  inode(number: number): Inode {
    const block = 1 + Math.floor(number / this.inodesPerBlock);
    const offset =
      block * this.blockSize + (number % this.inodesPerBlock) * this.inodeSize;
    const raw = this.image.read(offset, this.inodeSize);

    return {
      size: Number(raw.readBigUInt64LE(0x08)),
      blocks: raw.readUInt32LE(0x60),
      firstBlock: this.readPointer(raw, this.firstBlockOffset),
      secondBlock: this.readPointer(
        raw,
        this.firstBlockOffset + this.pointerStride
      ),
    };
  }

  private assertContiguous(inode: Inode) {
    if (
      inode.blocks > 1 &&
      inode.secondBlock !== 0 &&
      inode.secondBlock !== FLAT_BLOCK_MARKER &&
      inode.secondBlock !== inode.firstBlock + 1
    ) {
      throw new Ps4PkgError(
        "unsupported_pkg",
        "PKG has a fragmented file, which is not supported"
      );
    }
  }

  private entries(inode: Inode) {
    this.assertContiguous(inode);
    const data = this.image.read(
      inode.firstBlock * this.blockSize,
      inode.blocks * this.blockSize
    );
    const entries: { inode: number; type: number; name: string }[] = [];

    for (let block = 0; block < inode.blocks; block++) {
      const blockStart = block * this.blockSize;
      let offset = 0;
      while (offset + DIRENT_HEADER_SIZE <= this.blockSize) {
        const position = blockStart + offset;
        const inodeNumber = data.readUInt32LE(position);
        const type = data.readUInt32LE(position + 4);
        const nameLength = data.readUInt32LE(position + 8);
        const entrySize = data.readUInt32LE(position + 12);
        if (inodeNumber === 0 || entrySize === 0) break;

        entries.push({
          inode: inodeNumber,
          type,
          name: data.toString(
            "utf8",
            position + DIRENT_HEADER_SIZE,
            position + DIRENT_HEADER_SIZE + nameLength
          ),
        });
        offset += entrySize;
      }
    }

    return entries;
  }

  files(): { files: PfsFile[]; directories: string[] } {
    const uroot = this.entries(this.inode(this.superrootInode)).find(
      (entry) => entry.type === DIRENT_DIRECTORY && entry.name === "uroot"
    );
    if (!uroot) {
      throw new Ps4PkgError("unsupported_pkg", "PKG has no game root");
    }

    const files: PfsFile[] = [];
    const directoryPaths: string[] = [];
    const directories = [{ inode: uroot.inode, relativePath: "" }];
    const visited = new Set<number>();

    while (directories.length > 0) {
      const directory = directories.pop()!;
      if (visited.has(directory.inode)) continue;
      visited.add(directory.inode);

      for (const entry of this.entries(this.inode(directory.inode))) {
        if (entry.type !== DIRENT_FILE && entry.type !== DIRENT_DIRECTORY) {
          continue;
        }
        if (!isSafeName(entry.name)) {
          throw new Ps4PkgError(
            "unsupported_pkg",
            `PKG has an unsafe file name: ${entry.name}`
          );
        }

        const relativePath = path.join(directory.relativePath, entry.name);
        if (entry.type === DIRENT_DIRECTORY) {
          directories.push({ inode: entry.inode, relativePath });
          directoryPaths.push(relativePath);
        } else {
          files.push({ relativePath, inode: this.inode(entry.inode) });
        }
      }
    }

    return { files, directories: directoryPaths };
  }

  copyFile(file: PfsFile, target: string, onBytes: (count: number) => void) {
    this.assertContiguous(file.inode);
    const output = fs.openSync(target, "w");
    try {
      const start = file.inode.firstBlock * this.blockSize;
      for (let done = 0; done < file.inode.size; ) {
        const count = Math.min(this.blockSize, file.inode.size - done);
        fs.writeSync(output, this.image.read(start + done, count));
        done += count;
        onBytes(count);
      }
    } finally {
      fs.closeSync(output);
    }
  }
}

export const writeSystemEntries = (
  fd: number,
  info: Ps4PkgInfo,
  dk3: Buffer,
  systemDirectory: string
) => {
  for (const entry of info.entries) {
    if (entry.id < FIRST_GAME_DATA_ENTRY_ID || !entry.name) continue;
    if (entry.isEncrypted && !canDecryptEntry(entry)) continue;
    if (!entry.name.split("/").every(isSafeName)) continue;

    const target = path.join(systemDirectory, entry.name);
    fs.mkdirSync(path.dirname(target), { recursive: true });

    if (!entry.isEncrypted) {
      fs.writeFileSync(target, readExactly(fd, entry.offset, entry.size));
      continue;
    }

    const alignedSize = Math.ceil(entry.size / 16) * 16;
    const data = readExactly(fd, entry.offset, alignedSize);
    fs.writeFileSync(
      target,
      decryptEntry(entry, dk3, data).subarray(0, entry.size)
    );
  }
};

export const requireEntry = (info: Ps4PkgInfo, id: number) => {
  const entry = info.entries.find((candidate) => candidate.id === id);
  if (!entry) {
    throw new Ps4PkgError("unsupported_pkg", `PKG has no entry ${id}`);
  }
  return entry;
};

export const listPs4PkgFiles = (
  fd: number,
  info: Ps4PkgInfo,
  keys: Ps4PkgKeys
) => {
  const entryKeys = requireEntry(info, ENTRY_KEYS_ID);
  const imageKey = requireEntry(info, IMAGE_KEY_ID);
  const dk3 = decryptDk3(
    readExactly(fd, entryKeys.offset, entryKeys.size),
    keys
  );
  const ekpfs = decryptEkpfs(
    imageKey,
    dk3,
    readExactly(fd, imageKey.offset, imageKey.size),
    keys
  );
  const outer = new OuterImage(fd, info, ekpfs);
  const tree = new PfsTree(new InnerImage(outer, outer.findPfsc()));
  return { dk3, tree, ...tree.files() };
};
