
export const CD_FRAME_SIZE = 2448;

export const CD_MAX_SECTOR_DATA = 2352;

export const COMPRESSION_TYPE_0 = 0;

export const COMPRESSION_TYPE_3 = 3;

export const COMPRESSION_NONE = 4;

export const COMPRESSION_SELF = 5;

export const COMPRESSION_PARENT = 6;

export const COMPRESSION_RLE_SMALL = 7;

export const COMPRESSION_RLE_LARGE = 8;

export const COMPRESSION_SELF_0 = 9;

export const COMPRESSION_SELF_1 = 10;

export const COMPRESSION_PARENT_SELF = 11;

export const COMPRESSION_PARENT_0 = 12;

export const COMPRESSION_PARENT_1 = 13;

export const tag = (s: string): number =>
  (((s.codePointAt(0) ?? 0) << 24) |
    ((s.codePointAt(1) ?? 0) << 16) |
    ((s.codePointAt(2) ?? 0) << 8) |
    (s.codePointAt(3) ?? 0)) >>>
  0;

export const untag = (n: number): string => {
  if (n === 0) return "none";
  const s = String.fromCodePoint(
    (n >>> 24) & 0xff,
    (n >>> 16) & 0xff,
    (n >>> 8) & 0xff,
    n & 0xff
  );
  return s.replace(/[^\x20-\x7e]/g, "") || "?";
};

export const CODEC_NONE = 0;

export const CODEC_ZLIB = tag("zlib");

export const CODEC_LZMA = tag("lzma");

export const CODEC_ZSTD = tag("zstd");

export const CODEC_CD_ZLIB = tag("cdzl");

export const CODEC_CD_LZMA = tag("cdlz");

export const CODEC_CD_ZSTD = tag("cdzs");

export const CD_CODECS = new Set([CODEC_CD_ZLIB, CODEC_CD_LZMA, CODEC_CD_ZSTD]);

export const beU32 = (b: Buffer, o: number) => b.readUInt32BE(o);

export const beU48 = (b: Buffer, o: number) => b.readUIntBE(o, 6);

export class Bitstream {
  private buffer = 0;
  private bits = 0;
  private doffset = 0;

  constructor(private readonly data: Buffer) {}

  private fill() {
    while (this.bits <= 24) {
      if (this.doffset < this.data.length) {
        this.buffer =
          (this.buffer | (this.data[this.doffset] << (24 - this.bits))) >>> 0;
      }
      this.doffset++;
      this.bits += 8;
    }
  }

  peek(numbits: number): number {
    if (numbits === 0) return 0;
    if (numbits > this.bits) this.fill();
    return this.buffer >>> (32 - numbits);
  }

  remove(numbits: number) {
    this.buffer = (this.buffer << numbits) >>> 0;
    this.bits -= numbits;
  }

  read(numbits: number): number {
    const r = this.peek(numbits);
    this.remove(numbits);
    return r;
  }

  overflow(): boolean {
    return this.doffset - Math.trunc(this.bits / 8) > this.data.length;
  }
}

export const rleNumBits = (maxbits: number): number => {
  if (maxbits >= 16) return 5;
  if (maxbits >= 8) return 4;
  return 3;
};

export class HuffmanDecoder {
  private readonly numbits: Uint8Array;
  private readonly codebits: Int32Array;
  private readonly lookup: Int32Array;

  constructor(
    private readonly numcodes: number,
    private readonly maxbits: number
  ) {
    this.numbits = new Uint8Array(numcodes);
    this.codebits = new Int32Array(numcodes);
    this.lookup = new Int32Array(1 << maxbits);
  }

  decodeOne(bits: Bitstream): number {
    const lookup = this.lookup[bits.peek(this.maxbits)];
    bits.remove(lookup & 0x1f);
    return lookup >>> 5;
  }

  importTreeRle(bits: Bitstream): boolean {
    const numbits = rleNumBits(this.maxbits);
    let curnode = 0;
    while (curnode < this.numcodes) {
      const nodebits = bits.read(numbits);
      if (nodebits !== 1) {
        this.numbits[curnode++] = nodebits;
        continue;
      }
      const repbits = bits.read(numbits);
      if (repbits === 1) {
        this.numbits[curnode++] = repbits;
        continue;
      }
      let repcount = bits.read(numbits) + 3;
      if (repcount + curnode > this.numcodes) return false;
      while (repcount--) this.numbits[curnode++] = repbits;
    }
    if (curnode !== this.numcodes) return false;
    return this.assignCanonicalCodes() && this.buildLookupTable();
  }

  private assignCanonicalCodes(): boolean {
    const bithisto = new Uint32Array(33);
    for (let c = 0; c < this.numcodes; c++) {
      const nb = this.numbits[c];
      if (nb > this.maxbits) return false;
      if (nb <= 32) bithisto[nb]++;
    }
    let curstart = 0;
    for (let codelen = 32; codelen > 0; codelen--) {
      const nextstart = (curstart + bithisto[codelen]) >>> 1;
      if (codelen !== 1 && nextstart * 2 !== curstart + bithisto[codelen]) {
        return false;
      }
      bithisto[codelen] = curstart;
      curstart = nextstart;
    }
    for (let c = 0; c < this.numcodes; c++) {
      if (this.numbits[c] > 0) this.codebits[c] = bithisto[this.numbits[c]]++;
    }
    return true;
  }

  private buildLookupTable(): boolean {
    const end = 1 << this.maxbits;
    for (let c = 0; c < this.numcodes; c++) {
      const nb = this.numbits[c];
      if (nb > 0) {
        const value = ((c << 5) | (nb & 0x1f)) >>> 0;
        const shift = this.maxbits - nb;
        const dest = this.codebits[c] << shift;
        const destend = ((this.codebits[c] + 1) << shift) - 1;
        if (dest >= end || destend >= end || destend < dest) return false;
        for (let i = dest; i <= destend; i++) this.lookup[i] = value;
      }
    }
    return true;
  }
}

export const LZMA_LC = 3;

export const LZMA_PB = 2;

export const PROB_INIT = 1024;

export const newProbs = (n: number): Uint16Array => {
  const a = new Uint16Array(n);
  a.fill(PROB_INIT);
  return a;
};

export type Seq =
  | { kind: "continue" }
  | { kind: "break" }
  | { kind: "copy"; len: number };

export const nextLiteralState = (state: number): number => {
  if (state < 4) return 0;
  if (state < 10) return state - 3;
  return state - 6;
};
