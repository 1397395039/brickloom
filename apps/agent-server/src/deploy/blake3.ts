/**
 * Compact, zero-dependency pure-TypeScript BLAKE3 reference implementation (256-bit default output),
 * used for Cloudflare Pages Direct Upload asset content hashing.
 * Verified against the official BLAKE3 test vectors.
 */

const IV = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

const MSG_PERMUTATION = [2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8];

const CHUNK_START = 1;
const CHUNK_END = 2;
const PARENT = 4;
const ROOT = 8;

function rotr32(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

function g(state: Uint32Array, a: number, b: number, c: number, d: number, mx: number, my: number) {
  state[a] = (state[a]! + state[b]! + mx) >>> 0;
  state[d] = rotr32(state[d]! ^ state[a]!, 16);
  state[c] = (state[c]! + state[d]!) >>> 0;
  state[b] = rotr32(state[b]! ^ state[c]!, 12);
  state[a] = (state[a]! + state[b]! + my) >>> 0;
  state[d] = rotr32(state[d]! ^ state[a]!, 8);
  state[c] = (state[c]! + state[d]!) >>> 0;
  state[b] = rotr32(state[b]! ^ state[c]!, 7);
}

function round(state: Uint32Array, m: Uint32Array) {
  g(state, 0, 4, 8, 12, m[0]!, m[1]!);
  g(state, 1, 5, 9, 13, m[2]!, m[3]!);
  g(state, 2, 6, 10, 14, m[4]!, m[5]!);
  g(state, 3, 7, 11, 15, m[6]!, m[7]!);
  g(state, 0, 5, 10, 15, m[8]!, m[9]!);
  g(state, 1, 6, 11, 12, m[10]!, m[11]!);
  g(state, 2, 7, 8, 13, m[12]!, m[13]!);
  g(state, 3, 4, 9, 14, m[14]!, m[15]!);
}

function compress(
  cv: Uint32Array,
  blockWords: Uint32Array,
  counter: bigint,
  blockLen: number,
  flags: number,
): Uint32Array {
  const state = new Uint32Array([
    cv[0]!, cv[1]!, cv[2]!, cv[3]!, cv[4]!, cv[5]!, cv[6]!, cv[7]!,
    IV[0]!, IV[1]!, IV[2]!, IV[3]!,
    Number(counter & 0xffffffffn),
    Number((counter >> 32n) & 0xffffffffn),
    blockLen >>> 0,
    flags >>> 0,
  ]);
  let m = new Uint32Array(blockWords);
  for (let r = 0; r < 7; r++) {
    round(state, m);
    if (r < 6) {
      const next = new Uint32Array(16);
      for (let i = 0; i < 16; i++) next[i] = m[MSG_PERMUTATION[i]!]!;
      m = next;
    }
  }
  for (let i = 0; i < 8; i++) {
    state[i] = (state[i]! ^ state[i + 8]!) >>> 0;
    state[i + 8] = (state[i + 8]! ^ cv[i]!) >>> 0;
  }
  return state;
}

function bytesToWords(bytes: Uint8Array): Uint32Array {
  const words = new Uint32Array(16);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fullWords = Math.floor(bytes.byteLength / 4);
  for (let i = 0; i < fullWords && i < 16; i++) {
    words[i] = view.getUint32(i * 4, true);
  }
  if (fullWords < 16 && bytes.byteLength % 4 !== 0) {
    let tail = 0;
    for (let b = 0; b < bytes.byteLength % 4; b++) {
      tail |= bytes[fullWords * 4 + b]! << (8 * b);
    }
    words[fullWords] = tail >>> 0;
  }
  return words;
}

interface OutputNode {
  inputCv: Uint32Array;
  blockWords: Uint32Array;
  counter: bigint;
  blockLen: number;
  flags: number;
}

function outputCv(out: OutputNode): Uint32Array {
  return compress(out.inputCv, out.blockWords, out.counter, out.blockLen, out.flags).slice(0, 8);
}

function parentOutput(leftCv: Uint32Array, rightCv: Uint32Array): OutputNode {
  const blockWords = new Uint32Array(16);
  blockWords.set(leftCv, 0);
  blockWords.set(rightCv, 8);
  return {
    inputCv: IV,
    blockWords,
    counter: 0n,
    blockLen: 64,
    flags: PARENT,
  };
}

function chunkOutput(chunk: Uint8Array, chunkCounter: bigint): OutputNode {
  let cv: Uint32Array = new Uint32Array(IV);
  if (chunk.byteLength === 0) {
    return {
      inputCv: cv,
      blockWords: new Uint32Array(16),
      counter: chunkCounter,
      blockLen: 0,
      flags: CHUNK_START | CHUNK_END,
    };
  }
  let offset = 0;
  let blocksCompressed = 0;
  while (chunk.byteLength - offset > 64) {
    const block = chunk.subarray(offset, offset + 64);
    const flags = blocksCompressed === 0 ? CHUNK_START : 0;
    cv = compress(cv, bytesToWords(block), chunkCounter, 64, flags).slice(0, 8);
    offset += 64;
    blocksCompressed += 1;
  }
  const finalBlock = chunk.subarray(offset);
  const finalFlags = (blocksCompressed === 0 ? CHUNK_START : 0) | CHUNK_END;
  return {
    inputCv: cv,
    blockWords: bytesToWords(finalBlock),
    counter: chunkCounter,
    blockLen: finalBlock.byteLength,
    flags: finalFlags,
  };
}

export function blake3Hex(input: Uint8Array | string): string {
  const data = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  const cvStack: Uint32Array[] = [];
  let chunkCounter = 0n;

  if (data.byteLength <= 1024) {
    const out = chunkOutput(data, 0n);
    const rootWords = compress(out.inputCv, out.blockWords, out.counter, out.blockLen, out.flags | ROOT);
    const buf = Buffer.alloc(32);
    for (let i = 0; i < 8; i++) buf.writeUInt32LE(rootWords[i]!, i * 4);
    return buf.toString('hex');
  }

  let offset = 0;
  while (data.byteLength - offset > 1024) {
    const chunk = data.subarray(offset, offset + 1024);
    let newCv = outputCv(chunkOutput(chunk, chunkCounter));
    chunkCounter += 1n;
    let totalChunks = chunkCounter;
    while ((totalChunks & 1n) === 0n) {
      const left = cvStack.pop()!;
      newCv = outputCv(parentOutput(left, newCv));
      totalChunks >>= 1n;
    }
    cvStack.push(newCv);
    offset += 1024;
  }

  let out = chunkOutput(data.subarray(offset), chunkCounter);
  while (cvStack.length > 0) {
    const left = cvStack.pop()!;
    out = parentOutput(left, outputCv(out));
  }

  const rootWords = compress(out.inputCv, out.blockWords, out.counter, out.blockLen, out.flags | ROOT);
  const buf = Buffer.alloc(32);
  for (let i = 0; i < 8; i++) buf.writeUInt32LE(rootWords[i]!, i * 4);
  return buf.toString('hex');
}
