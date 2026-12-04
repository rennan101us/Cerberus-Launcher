import fs from "node:fs";
import path from "node:path";
import { baseApplicationTitleId } from "../../nx-core-parsers";
import type { NupBinaryMetadata } from "./nx-scanner-shared-part-1";

export function inspectNupMetadata(filePath: string): NupBinaryMetadata | null {
  if (path.extname(filePath).toLowerCase() !== ".nup") return null;

  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, "r");
    const superBuf = Buffer.alloc(128);
    const superRead = fs.readSync(fd, superBuf, 0, 128, 0);
    if (
      superRead < 24 ||
      superBuf[0] !== 0x4e ||
      superBuf[1] !== 0x55 ||
      superBuf[2] !== 0x50 ||
      superBuf[3] !== 0x01
    ) {
      return null;
    }

    const tocOff = superBuf.readBigUInt64LE(8);
    const tocSize = superBuf.readBigUInt64LE(16);
    if (
      tocSize < 48n + 64n ||
      tocOff > BigInt(Number.MAX_SAFE_INTEGER) ||
      tocSize > BigInt(Number.MAX_SAFE_INTEGER)
    ) {
      return null;
    }

    const readCap = Math.min(Number(tocSize), 48 + 32 * 64);
    const tocHead = Buffer.alloc(readCap);
    const tocRead = fs.readSync(fd, tocHead, 0, readCap, Number(tocOff));
    if (
      tocRead < 48 + 64 ||
      tocHead[0] !== 0x54 ||
      tocHead[1] !== 0x4f ||
      tocHead[2] !== 0x43 ||
      tocHead[3] !== 0x01
    ) {
      return null;
    }

    const numPkgs = tocHead.readUInt32LE(4);
    if (numPkgs === 0) return null;

    const pkgLimit = Math.min(numPkgs, Math.floor((tocRead - 48) / 64));
    let resolvedBaseTid: string | null = null;
    let fallbackTid: string | null = null;
    let updateCount = 0;
    let dlcCount = 0;

    for (let i = 0; i < pkgLimit; i++) {
      const offset = 48 + i * 64;
      const pkgTid = tocHead.readBigUInt64LE(offset);
      const pkgKind = tocHead[offset + 24];

      if (pkgTid !== 0n) {
        const hexTid = pkgTid.toString(16).toUpperCase().padStart(16, "0");
        if (pkgKind === 0 || (pkgTid & 0xfffn) === 0n) {
          if (!resolvedBaseTid) resolvedBaseTid = hexTid;
        } else if (!fallbackTid) {
          fallbackTid = baseApplicationTitleId(hexTid) ?? hexTid;
        }
      }

      if (pkgKind === 1) updateCount++;
      else if (pkgKind === 2) dlcCount++;
    }

    return {
      titleId: resolvedBaseTid ?? fallbackTid,
      updateCount,
      dlcCount,
    };
  } catch {
    return null;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close failure
      }
    }
  }
}

export function extractProgramIdFromNpdm(npdmPath: string): string | null {
  try {
    if (!fs.existsSync(npdmPath)) return null;
    const data = fs.readFileSync(npdmPath);
    if (data.length < 0x80) return null;
    if (data.subarray(0, 4).toString("ascii") !== "META") return null;

    const aci0Offset = data.readUInt32LE(0x70);
    const aci0Size = data.readUInt32LE(0x74);
    if (aci0Size < 0x18 || data.length < aci0Offset + aci0Size) return null;
    if (
      data.subarray(aci0Offset, aci0Offset + 4).toString("ascii") !== "ACI0"
    ) {
      return null;
    }

    const programId = data.readBigUInt64LE(aci0Offset + 0x10);
    if (programId === 0n) return null;
    return programId.toString(16).toUpperCase().padStart(16, "0");
  } catch {
    return null;
  }
}

export function computeIpaCompanionSizeBytes(
  ipaPath: string,
  titleId: string | null
): number {
  const dir = path.dirname(ipaPath);
  const stem = path.basename(ipaPath, path.extname(ipaPath));
  const stemVariants = Array.from(
    new Set(
      [stem, stem.replace(/’/g, "'"), stem.replace(/'/g, "’")].filter(Boolean)
    )
  );

  const candidates: string[] = [];
  for (const variant of stemVariants) {
    candidates.push(path.join(dir, `${variant}.romfs.img`));
    candidates.push(path.join(dir, `${variant}.RomFS.img`));
    candidates.push(path.join(dir, `${variant}.ipa.idx`));
  }
  const cleanTid = titleId?.trim();
  if (cleanTid) {
    candidates.push(path.join(dir, `${cleanTid.toUpperCase()}.romfs.img`));
    candidates.push(path.join(dir, `${cleanTid.toLowerCase()}.romfs.img`));
    candidates.push(path.join(dir, `${cleanTid.toUpperCase()}.RomFS.img`));
  }

  const seenRealPaths = new Set<string>();
  let extraBytes = 0;
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const real = fs.realpathSync(candidate).toLowerCase();
      if (seenRealPaths.has(real)) continue;
      seenRealPaths.add(real);
      const st = fs.statSync(candidate);
      if (st.isFile()) extraBytes += st.size;
    } catch {
      // Skip unreadable companion
    }
  }
  return extraBytes;
}
