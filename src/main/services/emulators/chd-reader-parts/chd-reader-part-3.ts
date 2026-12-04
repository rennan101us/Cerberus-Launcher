import { promises as fs } from "node:fs";
import zlib from "node:zlib";
import { beU32, CODEC_NONE, CD_CODECS, Bitstream, HuffmanDecoder, COMPRESSION_RLE_SMALL, COMPRESSION_RLE_LARGE, COMPRESSION_TYPE_0, COMPRESSION_TYPE_3, COMPRESSION_NONE, COMPRESSION_SELF, COMPRESSION_PARENT, COMPRESSION_SELF_0, COMPRESSION_SELF_1, COMPRESSION_PARENT_SELF, COMPRESSION_PARENT_0, COMPRESSION_PARENT_1, beU48, CD_FRAME_SIZE, CD_MAX_SECTOR_DATA } from "./chd-reader-part-1";
import type { ChdHeader } from "./chd-reader-part-2";

export const readAt = async (
  fh: fs.FileHandle,
  pos: number,
  len: number
): Promise<Buffer> => {
  const buf = Buffer.allocUnsafe(len);
  const { bytesRead } = await fh.read(buf, 0, len, pos);
  return bytesRead === len ? buf : buf.subarray(0, bytesRead);
};

export const parseHeader = (raw: Buffer): ChdHeader | null => {
  if (raw.length < 124) return null;
  if (raw.toString("latin1", 0, 8) !== "MComprHD") return null;
  const version = beU32(raw, 12);
  if (version !== 5) return null;

  const compression = [
    beU32(raw, 16),
    beU32(raw, 20),
    beU32(raw, 24),
    beU32(raw, 28),
  ];
  const logicalbytes = Number(raw.readBigUInt64BE(32));
  const mapoffset = Number(raw.readBigUInt64BE(40));
  const hunkbytes = beU32(raw, 56);
  if (hunkbytes === 0) return null;
  const hunkcount = Math.ceil(logicalbytes / hunkbytes);
  const compressed = compression[0] !== CODEC_NONE;
  const isCd = compression.some((c) => CD_CODECS.has(c));

  return {
    version,
    compression,
    logicalbytes,
    mapoffset,
    hunkbytes,
    hunkcount,
    compressed,
    isCd,
  };
};

export interface MapEntry {
  comp: number;
  length: number;
  offset: number;
}

export const decodeCompList = (
  bits: Bitstream,
  decoder: HuffmanDecoder,
  hunkcount: number
): Uint8Array | null => {
  const comps = new Uint8Array(hunkcount);
  let lastcomp = 0;
  let repcount = 0;
  for (let h = 0; h < hunkcount; h++) {
    if (repcount > 0) {
      comps[h] = lastcomp;
      repcount--;
      continue;
    }
    if (bits.overflow()) return null;
    const val = decoder.decodeOne(bits);
    if (val === COMPRESSION_RLE_SMALL) {
      comps[h] = lastcomp;
      repcount = 2 + decoder.decodeOne(bits);
    } else if (val === COMPRESSION_RLE_LARGE) {
      comps[h] = lastcomp;
      repcount = 2 + 16 + (decoder.decodeOne(bits) << 4);
      repcount += decoder.decodeOne(bits);
    } else {
      comps[h] = lastcomp = val;
    }
  }
  return comps;
};

export interface MapState {
  curoffset: number;
  lastSelf: number;
  lastParent: number;
}

export const resolveMapEntry = (
  bits: Bitstream,
  comp: number,
  h: number,
  hunkbytes: number,
  meta: { lengthbits: number; selfbits: number; parentbits: number },
  st: MapState
): MapEntry => {
  const unitbytes = hunkbytes;
  let resolvedComp = comp;
  let offset = st.curoffset;
  let length = 0;
  switch (comp) {
    case COMPRESSION_TYPE_0:
    case COMPRESSION_TYPE_0 + 1:
    case COMPRESSION_TYPE_0 + 2:
    case COMPRESSION_TYPE_3:
      length = bits.read(meta.lengthbits);
      st.curoffset += length;
      bits.read(16);
      break;
    case COMPRESSION_NONE:
      length = hunkbytes;
      st.curoffset += length;
      bits.read(16);
      break;
    case COMPRESSION_SELF:
      st.lastSelf = offset = bits.read(meta.selfbits);
      break;
    case COMPRESSION_PARENT:
      offset = bits.read(meta.parentbits);
      st.lastParent = offset;
      break;
    case COMPRESSION_SELF_0:
    case COMPRESSION_SELF_1:
      if (comp === COMPRESSION_SELF_1) st.lastSelf++;
      resolvedComp = COMPRESSION_SELF;
      offset = st.lastSelf;
      break;
    case COMPRESSION_PARENT_SELF:
      resolvedComp = COMPRESSION_PARENT;
      st.lastParent = offset = Math.floor((h * hunkbytes) / unitbytes);
      break;
    case COMPRESSION_PARENT_0:
    case COMPRESSION_PARENT_1:
      if (comp === COMPRESSION_PARENT_1) {
        st.lastParent += Math.floor(hunkbytes / unitbytes);
      }
      resolvedComp = COMPRESSION_PARENT;
      offset = st.lastParent;
      break;
  }
  return { comp: resolvedComp, length, offset };
};

export const decodeMap = async (
  fh: fs.FileHandle,
  header: ChdHeader
): Promise<MapEntry[] | null> => {
  const { hunkcount, hunkbytes, mapoffset } = header;

  if (!header.compressed) {
    const raw = await readAt(fh, mapoffset, hunkcount * 4);
    if (raw.length < hunkcount * 4) return null;
    const entries: MapEntry[] = new Array(hunkcount);
    for (let i = 0; i < hunkcount; i++) {
      entries[i] = {
        comp: COMPRESSION_NONE,
        length: hunkbytes,
        offset: beU32(raw, i * 4) * hunkbytes,
      };
    }
    return entries;
  }

  const mapHeader = await readAt(fh, mapoffset, 16);
  if (mapHeader.length < 16) return null;
  const mapbytes = beU32(mapHeader, 0);
  const firstoffs = beU48(mapHeader, 4);
  const lengthbits = mapHeader[12];
  const selfbits = mapHeader[13];
  const parentbits = mapHeader[14];

  const compressedMap = await readAt(fh, mapoffset + 16, mapbytes);
  if (compressedMap.length < mapbytes) return null;
  const bits = new Bitstream(compressedMap);

  const decoder = new HuffmanDecoder(16, 8);
  if (!decoder.importTreeRle(bits)) return null;

  const comps = decodeCompList(bits, decoder, hunkcount);
  if (!comps) return null;

  const entries: MapEntry[] = new Array(hunkcount);
  const st: MapState = { curoffset: firstoffs, lastSelf: 0, lastParent: 0 };
  const meta = { lengthbits, selfbits, parentbits };
  for (let h = 0; h < hunkcount; h++) {
    entries[h] = resolveMapEntry(bits, comps[h], h, hunkbytes, meta, st);
  }
  return entries;
};

export const inflateRaw = (src: Buffer): Buffer => zlib.inflateRawSync(src);

export const zstdDecode = (src: Buffer): Buffer =>
  (
    zlib as unknown as { zstdDecompressSync: (b: Buffer) => Buffer }
  ).zstdDecompressSync(src);

export const decodeCdHunk = (
  src: Buffer,
  hunkbytes: number,
  baseDecompress: (input: Buffer, outLen: number) => Buffer
): Buffer => {
  const frames = Math.floor(hunkbytes / CD_FRAME_SIZE);
  const complenBytes = hunkbytes < 65536 ? 2 : 3;
  const eccBytes = (frames + 7) >> 3;
  const headerBytes = eccBytes + complenBytes;
  let complenBase = (src[eccBytes] << 8) | src[eccBytes + 1];
  if (complenBytes > 2) complenBase = (complenBase << 8) | src[eccBytes + 2];
  const baseInput = src.subarray(headerBytes, headerBytes + complenBase);
  return baseDecompress(baseInput, frames * CD_MAX_SECTOR_DATA);
};
