// Deterministic picks. Bit-exact port of reference/picks_reference.js (checked in lib.test.ts): the email, the crawler and the
// web page must all derive the same numbers for a draw, so nothing here may change without new test vectors.
export type GameCode =
  | 'power655'
  | 'mega645'
  | 'lotto535'
  | 'max3d'
  | 'max3dplus'
  | 'max3dpro'
  | 'bingo18';
export type BingoBet =
  | { type: 'one'; num: number }
  | { type: 'two'; num: number }
  | { type: 'three'; num: number }
  | { type: 'triple_any' }
  | { type: 'sum'; total: number }
  | { type: 'size'; size: 'small' | 'draw' | 'big' };
export type Pick =
  | { nums: number[]; special?: number }
  | { num: string }
  | { a: string; b: string }
  | { bet: BingoBet };

const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

/** First 4 bytes of SHA-256(str) as a big-endian uint32. Synchronous (Web Crypto is async-only), runs in browser and Node. */
export function sha256u32(str: string): number {
  const bytes = Array.from(new TextEncoder().encode(str));
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--)
    bytes.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 0xff);
  let H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
    0x1f83d9ab, 0x5be0cd19,
  ];
  const W = new Array<number>(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 16; i++)
      W[i] =
        (bytes[off + 4 * i] << 24) |
        (bytes[off + 4 * i + 1] << 16) |
        (bytes[off + 4 * i + 2] << 8) |
        bytes[off + 4 * i + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 =
        (h +
          (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) +
          ((e & f) ^ (~e & g)) +
          K[i] +
          W[i]) |
        0;
      const t2 =
        ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) +
          ((a & b) ^ (a & c) ^ (b & c))) |
        0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    H = [
      (H[0] + a) | 0,
      (H[1] + b) | 0,
      (H[2] + c) | 0,
      (H[3] + d) | 0,
      (H[4] + e) | 0,
      (H[5] + f) | 0,
      (H[6] + g) | 0,
      (H[7] + h) | 0,
    ];
  }
  return H[0] >>> 0;
}

export function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const seedOf = (salt: string, game: string, key: string, nonce = 0) =>
  sha256u32(`${salt}|${game}|${key}|${nonce}`);

export function sampleK(N: number, k: number, rnd: () => number): number[] {
  const pool = Array.from({ length: N }, (_, i) => i + 1);
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(rnd() * (N - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, k).sort((a, b) => a - b);
}

/** All ≤31 (birthdays), a run of ≥4 consecutive numbers, or an arithmetic progression. */
export function isPopular(nums: number[]): boolean {
  if (nums.every((x) => x <= 31)) return true;
  let run = 1;
  for (let i = 1; i < nums.length; i++) {
    run = nums[i] === nums[i - 1] + 1 ? run + 1 : 1;
    if (run >= 4) return true;
  }
  const step = nums[1] - nums[0];
  return nums.every((x, i) => i === 0 || x - nums[i - 1] === step);
}

export function lottoPick(
  salt: string,
  game: 'power655' | 'mega645',
  key: string,
  avoidPopular = true,
): number[] {
  const N = game === 'power655' ? 55 : 45;
  for (let nonce = 0; ; nonce++) {
    const nums = sampleK(N, 6, mulberry32(seedOf(salt, game, key, nonce)));
    if (!avoidPopular || !isPopular(nums) || nonce >= 99) return nums; // reference gives up after 100 tries
  }
}

/** special: force the special number (split draws: the least-picked one); the five numbers stay as derived. */
export function lotto535Pick(
  salt: string,
  key: string,
  special: number | null = null,
) {
  const rnd = mulberry32(seedOf(salt, 'lotto535', key, 0));
  const nums = sampleK(35, 5, rnd);
  const sp = 1 + Math.floor(rnd() * 12);
  return { nums, special: special ?? sp };
}

/** Max 3D family: generates all three digits randomly from 0 through 9. */
export function pick3d(
  salt: string,
  game: 'max3d' | 'max3dplus' | 'max3dpro',
  key: string,
): string | [string, string] {
  const rnd = mulberry32(seedOf(salt, game, key, 0));
  const mk = () => {
    let s = '';
    for (let i = 0; i < 3; i++) s += Math.floor(rnd() * 10);
    return s;
  };
  const a = mk();
  if (game === 'max3d') return a;
  let b = mk();
  while (b === a) b = mk();
  return [a, b];
}

export const bingoNum = (salt: string, key: string) =>
  1 + Math.floor(mulberry32(seedOf(salt, 'bingo18', key, 0))() * 6);

/** The one fixed pick for a draw key (YYYY-MM-DD, YYYY-MM-DDT21, or a Bingo18 draw id). */
export function derivePick(
  game: GameCode,
  key: string,
  opts: {
    salt: string;
    avoidPopular: boolean;
    hotUnit?: number | null;
    special?: number | null;
  },
): Pick {
  const { salt } = opts;
  if (game === 'power655' || game === 'mega645')
    return { nums: lottoPick(salt, game, key, opts.avoidPopular) };
  if (game === 'lotto535') return lotto535Pick(salt, key, opts.special ?? null);
  if (game === 'bingo18')
    return { bet: { type: 'one', num: bingoNum(salt, key) } };
  const p = pick3d(salt, game, key);
  return typeof p === 'string' ? { num: p } : { a: p[0], b: p[1] };
}
