import { newProbs, LZMA_LC, LZMA_PB, nextLiteralState } from "./chd-reader-part-1";
import type { Seq } from "./chd-reader-part-1";

export function lzmaDecode(src: Buffer, outLen: number): Buffer {
  const out = Buffer.allocUnsafe(outLen);
  let outPos = 0;

  let inPos = 1;
  let code = 0;
  let range = 0xffffffff >>> 0;
  for (let i = 0; i < 4; i++)
    code = ((code << 8) | Math.trunc(src[inPos++])) >>> 0;

  const normalize = () => {
    if (range < 1 << 24) {
      range = (range << 8) >>> 0;
      code = ((code << 8) | Math.trunc(src[inPos++])) >>> 0;
    }
  };

  const decodeBit = (probs: Uint16Array, idx: number): number => {
    const v = probs[idx];
    const bound = ((range >>> 11) * v) >>> 0;
    let bit: number;
    if (code >>> 0 < bound) {
      range = bound >>> 0;
      probs[idx] = v + ((2048 - v) >>> 5);
      bit = 0;
    } else {
      code = (code - bound) >>> 0;
      range = (range - bound) >>> 0;
      probs[idx] = v - (v >>> 5);
      bit = 1;
    }
    normalize();
    return bit;
  };

  const decodeDirect = (numBits: number): number => {
    let res = 0;
    do {
      range = range >>> 1;
      code = (code - range) >>> 0;
      const t = (0 - (code >>> 31)) >>> 0;
      code = (code + (range & t)) >>> 0;
      normalize();
      res = ((res << 1) + (t + 1)) >>> 0;
    } while (--numBits);
    return res >>> 0;
  };

  const bitTree = (
    probs: Uint16Array,
    off: number,
    numBits: number
  ): number => {
    let m = 1;
    for (let i = 0; i < numBits; i++) m = (m << 1) + decodeBit(probs, off + m);
    return m - (1 << numBits);
  };

  const bitTreeReverse = (
    probs: Uint16Array,
    off: number,
    numBits: number
  ): number => {
    let m = 1;
    let sym = 0;
    for (let i = 0; i < numBits; i++) {
      const b = decodeBit(probs, off + m);
      m = (m << 1) + b;
      sym |= b << i;
    }
    return sym;
  };

  const isMatch = newProbs(12 << 4);
  const isRep = newProbs(12);
  const isRepG0 = newProbs(12);
  const isRepG1 = newProbs(12);
  const isRepG2 = newProbs(12);
  const isRep0Long = newProbs(12 << 4);
  const posSlot = newProbs(4 * 64);
  const specPos = newProbs(128);
  const align = newProbs(16);
  const literal = newProbs(0x300 << LZMA_LC);

  const mkLen = () => ({
    choice: newProbs(1),
    choice2: newProbs(1),
    low: newProbs(16 * 8),
    mid: newProbs(16 * 8),
    high: newProbs(256),
  });
  const lenDec = mkLen();
  const repLen = mkLen();
  const decodeLen = (L: ReturnType<typeof mkLen>, posState: number): number => {
    if (decodeBit(L.choice, 0) === 0) return bitTree(L.low, posState * 8, 3);
    if (decodeBit(L.choice2, 0) === 0)
      return 8 + bitTree(L.mid, posState * 8, 3);
    return 16 + bitTree(L.high, 0, 8);
  };

  let state = 0;
  let rep0 = 0;
  let rep1 = 0;
  let rep2 = 0;
  let rep3 = 0;
  const pbMask = (1 << LZMA_PB) - 1;

  const decodeLiteralSymbol = (): void => {
    const prevByte = outPos > 0 ? out[outPos - 1] : 0;
    const probsOff = 0x300 * (prevByte >> (8 - LZMA_LC));
    let symbol = 1;
    if (state >= 7) {
      let matchByte = out[outPos - rep0 - 1];
      do {
        const matchBit = (matchByte >> 7) & 1;
        matchByte = (matchByte << 1) & 0xff;
        const bit = decodeBit(
          literal,
          probsOff + ((1 + matchBit) << 8) + symbol
        );
        symbol = (symbol << 1) | bit;
        if (matchBit !== bit) break;
      } while (symbol < 0x100);
    }
    while (symbol < 0x100) {
      symbol = (symbol << 1) | decodeBit(literal, probsOff + symbol);
    }
    out[outPos++] = symbol & 0xff;
    state = nextLiteralState(state);
  };

  const decodeRepMatch = (posState: number): Seq => {
    if (decodeBit(isRepG0, state) === 0) {
      if (decodeBit(isRep0Long, (state << 4) + posState) === 0) {
        state = state < 7 ? 9 : 11;
        out[outPos] = out[outPos - rep0 - 1];
        outPos++;
        return { kind: "continue" };
      }
    } else {
      let dist: number;
      if (decodeBit(isRepG1, state) === 0) {
        dist = rep1;
      } else {
        if (decodeBit(isRepG2, state) === 0) {
          dist = rep2;
        } else {
          dist = rep3;
          rep3 = rep2;
        }
        rep2 = rep1;
      }
      rep1 = rep0;
      rep0 = dist;
    }
    const len = decodeLen(repLen, posState) + 2;
    state = state < 7 ? 8 : 11;
    return { kind: "copy", len };
  };

  const decodeNewMatch = (posState: number): Seq => {
    rep3 = rep2;
    rep2 = rep1;
    rep1 = rep0;
    let len = decodeLen(lenDec, posState);
    state = state < 7 ? 7 : 10;
    const lenToPos = len < 4 ? len : 3;
    const slot = bitTree(posSlot, lenToPos * 64, 6);
    if (slot < 4) {
      rep0 = slot;
    } else {
      const numDirect = (slot >> 1) - 1;
      rep0 = ((2 | (slot & 1)) << numDirect) >>> 0;
      if (slot < 14) {
        rep0 = (rep0 + bitTreeReverse(specPos, rep0 - slot, numDirect)) >>> 0;
      } else {
        rep0 = (rep0 + (decodeDirect(numDirect - 4) << 4)) >>> 0;
        rep0 = (rep0 + bitTreeReverse(align, 0, 4)) >>> 0;
      }
    }
    if (rep0 === 0xffffffff) return { kind: "break" };
    len += 2;
    return { kind: "copy", len };
  };

  while (outPos < outLen) {
    const posState = outPos & pbMask;
    if (decodeBit(isMatch, (state << 4) + posState) === 0) {
      decodeLiteralSymbol();
      continue;
    }

    const seq =
      decodeBit(isRep, state) === 0
        ? decodeNewMatch(posState)
        : decodeRepMatch(posState);
    if (seq.kind === "break") break;
    if (seq.kind === "continue") continue;

    for (let i = 0; i < seq.len && outPos < outLen; i++) {
      out[outPos] = out[outPos - rep0 - 1];
      outPos++;
    }
  }

  return out;
}

export interface ChdHeader {
  version: number;
  compression: number[];
  logicalbytes: number;
  mapoffset: number;
  hunkbytes: number;
  hunkcount: number;
  compressed: boolean;
  isCd: boolean;
}
