/** A source of uniformly distributed unsigned 32-bit integers. */
export interface Rng {
  nextUint32(): number;
}

interface WebCrypto {
  getRandomValues<T extends Uint32Array>(array: T): T;
}

/** Web Crypto is a standard global in browsers and in Node.js, so this is not a browser-only API. */
function webCrypto(): WebCrypto {
  const c = (globalThis as { crypto?: WebCrypto }).crypto;
  if (!c || typeof c.getRandomValues !== 'function') {
    throw new Error('A secure random source (crypto.getRandomValues) is not available');
  }
  return c;
}

/** Cryptographically secure random source for live deals. */
export function secureRng(): Rng {
  const crypto = webCrypto();
  const buffer = new Uint32Array(64);
  let i = buffer.length;
  return {
    nextUint32() {
      if (i >= buffer.length) {
        crypto.getRandomValues(buffer);
        i = 0;
      }
      return buffer[i++]!;
    },
  };
}

const rotl = (x: number, k: number) => ((x << k) | (x >>> (32 - k))) >>> 0;

/**
 * Seeded generator (xoshiro128**, Blackman and Vigna) for tests and "Replay this deal".
 * The seed is 32 hex characters (128 bits) and must not be all zeros.
 */
export function seededRng(seed: string): Rng {
  if (!/^[0-9a-f]{32}$/i.test(seed)) throw new RangeError('Seed must be 32 hex characters');
  let s0 = parseInt(seed.slice(0, 8), 16) >>> 0;
  let s1 = parseInt(seed.slice(8, 16), 16) >>> 0;
  let s2 = parseInt(seed.slice(16, 24), 16) >>> 0;
  let s3 = parseInt(seed.slice(24, 32), 16) >>> 0;
  if ((s0 | s1 | s2 | s3) === 0) throw new RangeError('Seed must not be all zeros');
  return {
    nextUint32() {
      const result = Math.imul(rotl(Math.imul(s1, 5) >>> 0, 7), 9) >>> 0;
      const t = (s1 << 9) >>> 0;
      s2 = (s2 ^ s0) >>> 0;
      s3 = (s3 ^ s1) >>> 0;
      s1 = (s1 ^ s2) >>> 0;
      s0 = (s0 ^ s3) >>> 0;
      s2 = (s2 ^ t) >>> 0;
      s3 = rotl(s3, 11);
      return result;
    },
  };
}

/** A fresh 128-bit seed, by default from the secure random source. */
export function generateSeed(rng: Rng = secureRng()): string {
  for (;;) {
    const words = [rng.nextUint32(), rng.nextUint32(), rng.nextUint32(), rng.nextUint32()];
    if (words.some((w) => w !== 0))
      return words.map((w) => w.toString(16).padStart(8, '0')).join('');
  }
}

const TWO_32 = 0x1_0000_0000;

/** Uniform integer in [0, n) using rejection sampling, so there is no modulo bias. */
export function randomInt(rng: Rng, n: number): number {
  if (!Number.isInteger(n) || n < 1 || n > TWO_32) throw new RangeError(`Bad range: ${n}`);
  const limit = TWO_32 - (TWO_32 % n);
  for (;;) {
    const x = rng.nextUint32();
    if (x < limit) return x % n;
  }
}
