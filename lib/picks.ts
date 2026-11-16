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
  | { nums: number[]; special?: number; specials?: number[]; bao?: number }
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

export type SpecialCrowd = { special: number; ratio: number };

/** Rejects human-crowded combinations: calendar/birthday concentration, runs of ≥3 consecutive balls,
 *  arithmetic progressions, ≥4 balls sharing a mod-10 tail digit, superstitious {6,8,9}/multiple-of-5 heavy sets,
 *  or tight cluster spans (≤9 on 5/35, ≤12 on 6/45 and 6/55). */
export function isPopular(nums: number[], N = 55): boolean {
  const k = nums.length;
  if (N === 35 ? nums.every((x) => x <= 24) : nums.every((x) => x <= 31))
    return true;
  let c31 = 0,
    c12 = 0,
    run = 1,
    maxRun = 1,
    lucky = 0,
    mult5 = 0;
  const tails = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < k; i++) {
    const x = nums[i];
    if (x <= 31) c31++;
    if (x <= 12) c12++;
    if (i > 0) {
      run = x === nums[i - 1] + 1 ? run + 1 : 1;
      if (run > maxRun) maxRun = run;
    }
    const t = x % 10;
    tails[t]++;
    if (t === 6 || t === 8 || t === 9) lucky++;
    if (x % 5 === 0) mult5++;
  }
  if (c31 >= 5 && c12 >= 3) return true;
  if (maxRun >= 3) return true;
  const step = nums[1] - nums[0];
  if (nums.every((x, i) => i === 0 || x - nums[i - 1] === step)) return true;
  for (let t = 0; t < 10; t++) if (tails[t] >= 4) return true;
  if (lucky >= k - 1 || mult5 >= k - 1) return true;
  return nums[k - 1] - nums[0] <= (N === 35 ? 9 : 12);
}

export type CrowdFeatureKey =
  | 'month'
  | 'calendar'
  | 'salient'
  | 'luckyTail'
  | 'mult5'
  | 'rep11'
  | 'pattern'
  | 'cluster';

export type CrowdWeights = Record<CrowdFeatureKey, number>;

export const CROWD_FEATURE_KEYS: readonly CrowdFeatureKey[] = [
  'month',
  'calendar',
  'salient',
  'luckyTail',
  'mult5',
  'rep11',
  'pattern',
  'cluster',
];

export const DEFAULT_CROWD_WEIGHTS: Readonly<CrowdWeights> = {
  month: 1,
  calendar: 1,
  salient: 1,
  luckyTail: 1,
  mult5: 1,
  rep11: 1,
  pattern: 1,
  cluster: 1,
};

/** Decomposes the base human-crowding penalty into 8 orthogonal interpretable feature components:
 *  month (1..12), calendar (1..31 or 1..24), salient (7 & edges 1/N), luckyTail ({6,8,9}),
 *  mult5 (multiples of 5), rep11 (repdigits 11..55), pattern (adjacent d=1/2 & arithmetic steps),
 *  and cluster (shared mod-10 tails, >=3 in a decade, compressed span). */
export function crowdFeatureVector(nums: number[], N = 55): CrowdWeights {
  const k = nums.length;
  const calCap = N === 35 ? 24 : 31;
  let month = 0,
    calendar = 0,
    salient = 0,
    luckyTail = 0,
    mult5Score = 0,
    rep11Score = 0,
    pattern = 0,
    cluster = 0;
  let c12 = 0,
    cCal = 0,
    lucky = 0,
    mult5 = 0,
    rep11 = 0;
  const tails = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const decades = [0, 0, 0, 0, 0, 0, 0];
  const diffs: number[] = [];
  for (let i = 0; i < k; i++) {
    const x = nums[i];
    if (x <= 12) {
      c12++;
      month += 5;
    }
    if (x <= calCap) {
      cCal++;
      calendar += 3;
    }
    if (x === 7) salient += 6;
    if (x === 1 || x === N) salient += 3;
    const t = x % 10;
    tails[t]++;
    if (t === 6 || t === 8 || t === 9) {
      lucky++;
      luckyTail += 3;
    }
    if (x % 5 === 0) {
      mult5++;
      mult5Score += 2;
    }
    if (x % 11 === 0) {
      rep11++;
      rep11Score += 4;
    }
    decades[Math.floor((x - 1) / 10)]++;
    if (i > 0) {
      const d = x - nums[i - 1];
      if (d === 1) pattern += 14;
      else if (d === 2) pattern += 5;
      for (let j = 0; j < diffs.length; j++) if (diffs[j] === d) pattern += 6;
      diffs.push(d);
    }
  }
  if (c12 >= 3) month += (c12 - 2) * 10;
  if (cCal >= k - 1) calendar += 15;
  if (lucky >= 3) luckyTail += (lucky - 2) * 6;
  if (mult5 >= 3) mult5Score += (mult5 - 2) * 6;
  if (rep11 >= 2) rep11Score += (rep11 - 1) * 8;
  for (let t = 0; t < 10; t++) if (tails[t] >= 2) cluster += (tails[t] - 1) * 8;
  for (let d = 0; d < decades.length; d++)
    if (decades[d] >= 3) cluster += (decades[d] - 2) * 10;
  const span = nums[k - 1] - nums[0];
  const targetSpan = Math.floor((N * (k - 1)) / (k + 1));
  if (span < targetSpan) cluster += (targetSpan - span) * 2;
  return {
    month,
    calendar,
    salient,
    luckyTail,
    mult5: mult5Score,
    rep11: rep11Score,
    pattern,
    cluster,
  };
}

function hasCustomCrowdWeights(
  weights?: Partial<CrowdWeights> | null,
): weights is Partial<CrowdWeights> {
  if (!weights) return false;
  for (const k of CROWD_FEATURE_KEYS) {
    const v = weights[k];
    if (typeof v === 'number' && Number.isFinite(v) && v !== 1) return true;
  }
  return false;
}

function crowdCacheTag(weights?: Partial<CrowdWeights> | null): string {
  if (!hasCustomCrowdWeights(weights)) return '';
  return CROWD_FEATURE_KEYS.map((k) => {
    const v = weights[k];
    return typeof v === 'number' && Number.isFinite(v)
      ? Math.max(0, v).toFixed(3)
      : '1';
  }).join(',');
}

/** Continuous integer penalty for human-salient lottery patterns (calendar/month concentration, lucky 7 / 6-8-9 / repdigit-11 /
 *  multiple-of-5 / edge bias, adjacent or equal-step pairs, shared mod-10 tails, decade clusters, and compressed span).
 *  Lower scores correspond to less crowded combinations with higher expected conditional payout on parimutuel tiers.
 *  When `weights` is omitted/null or equal to `DEFAULT_CROWD_WEIGHTS`, returns the exact reference integer score. */
export function crowdScore(
  nums: number[],
  N = 55,
  weights?: Partial<CrowdWeights> | null,
): number {
  const f = crowdFeatureVector(nums, N);
  if (!hasCustomCrowdWeights(weights)) {
    return (
      f.month +
      f.calendar +
      f.salient +
      f.luckyTail +
      f.mult5 +
      f.rep11 +
      f.pattern +
      f.cluster
    );
  }
  let weighted = 0;
  for (const k of CROWD_FEATURE_KEYS) {
    const raw = weights[k];
    const m =
      typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, raw) : 1;
    weighted += m * f[k];
  }
  return Math.round(weighted);
}

function shufflePool(pool: number[], rnd: () => number): number[] {
  const arr = pool.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function shuffleRange(N: number, rnd: () => number): number[] {
  const pool = Array.from({ length: N }, (_, i) => i + 1);
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

function parseLottoKey(key: string): [string, number] {
  const h = key.lastIndexOf('#');
  if (h > 0) {
    const n = Number(key.slice(h + 1));
    if (Number.isInteger(n) && n >= 1) return [key.slice(0, h), n - 1];
  }
  return [key, 0];
}

function isCrowdClean(
  game: 'power655' | 'mega645' | 'lotto535',
  nums: number[],
  N: number,
  strict: boolean,
): boolean {
  if (isPopular(nums, N)) return false;
  if (!strict) return true;
  return !describeCrowdRisk(game, nums).isPopular;
}

function lottoBaseLine(
  salt: string,
  game: 'power655' | 'mega645',
  ekey: string,
  N: number,
  avoidPopular: boolean,
  crowdWeights?: Partial<CrowdWeights> | null,
  strictCrowd?: boolean,
): number[] {
  if (!avoidPopular)
    return sampleK(N, 6, mulberry32(seedOf(salt, game, ekey, 0)));
  const strict = Boolean(strictCrowd) || hasCustomCrowdWeights(crowdWeights);
  let best: number[] | null = null,
    bestScore = Infinity,
    fallbackBest: number[] | null = null,
    fallbackScore = Infinity,
    valid = 0;
  for (let nonce = 0; ; nonce++) {
    const nums = sampleK(N, 6, mulberry32(seedOf(salt, game, ekey, nonce)));
    if (!isPopular(nums, N)) {
      const sc = crowdScore(nums, N, crowdWeights);
      if (sc < fallbackScore) {
        fallbackBest = nums;
        fallbackScore = sc;
      }
      if (!strict || !describeCrowdRisk(game, nums).isPopular) {
        if (sc < bestScore) {
          best = nums;
          bestScore = sc;
        }
        if (++valid >= 6) return best ?? nums;
      }
    }
    if (nonce >= 99) return best ?? fallbackBest ?? nums; // reference gives up after 100 tries
  }
}

let lottoWheelCacheKey = '';
let lottoWheelCachePerm: number[] = [];

/** Power 6/55 (N=55, block=9 disjoint lines = 54/55 balls) & Mega 6/45 (N=45, block=7 disjoint lines = 42/45 balls):
 *  #1 picks the lowest-crowdScore valid 6-tuple; #2..#B partition the remaining N-6 balls into disjoint 6-ball lines. */
export function lottoPick(
  salt: string,
  game: 'power655' | 'mega645',
  key: string,
  avoidPopular = true,
  crowdWeights?: Partial<CrowdWeights> | null,
  strictCrowd?: boolean,
): number[] {
  const N = game === 'power655' ? 55 : 45;
  const B = Math.floor(N / 6);
  const [baseKey, idx] = parseLottoKey(key);
  const epoch = Math.floor(idx / B),
    slot = idx % B;
  const ekey = epoch ? `${baseKey}@${epoch}` : baseKey;
  if (slot === 0)
    return lottoBaseLine(
      salt,
      game,
      ekey,
      N,
      avoidPopular,
      crowdWeights,
      strictCrowd,
    );
  const strict = Boolean(strictCrowd) || hasCustomCrowdWeights(crowdWeights);
  const wTag = crowdCacheTag(crowdWeights);
  const ck = `${salt}\0${game}\0${ekey}\0${avoidPopular ? 1 : 0}\0${strict ? 1 : 0}${wTag ? `\0${wTag}` : ''}`;
  let perm = lottoWheelCachePerm;
  if (ck !== lottoWheelCacheKey) {
    const first = lottoBaseLine(
      salt,
      game,
      ekey,
      N,
      avoidPopular,
      crowdWeights,
      strictCrowd,
    );
    const inFirst = new Set(first);
    const remPool: number[] = [];
    for (let x = 1; x <= N; x++) if (!inFirst.has(x)) remPool.push(x);
    const rnd = mulberry32(seedOf(salt, `${game}-wheel`, ekey, 0));
    perm = shufflePool(remPool, rnd);
    if (avoidPopular) {
      const scoreWheel = (cand: number[]) => {
        let pop = 0,
          cs = 0;
        for (let s = 0; s < B - 1; s++) {
          const sl = cand.slice(s * 6, s * 6 + 6).sort((a, b) => a - b);
          if (!isCrowdClean(game, sl, N, strict)) pop++;
          cs += crowdScore(sl, N, crowdWeights);
        }
        return pop * 10000 + cs;
      };
      let bestScore = scoreWheel(perm);
      for (let t = 1; t < 24; t++) {
        const cand = shufflePool(remPool, rnd);
        const sc = scoreWheel(cand);
        if (sc < bestScore) {
          bestScore = sc;
          perm = cand;
        }
      }
    }
    lottoWheelCacheKey = ck;
    lottoWheelCachePerm = perm;
  }
  return perm.slice((slot - 1) * 6, slot * 6).sort((a, b) => a - b);
}

let wheelCacheKey = '';
let wheelCachePerm: number[] = [];

function lotto535Matrix(
  salt: string,
  baseKey: string,
  epoch: number,
  avoidPopular: boolean,
  crowdWeights?: Partial<CrowdWeights> | null,
  strictCrowd?: boolean,
): number[] {
  const strict = Boolean(strictCrowd) || hasCustomCrowdWeights(crowdWeights);
  const wTag = crowdCacheTag(crowdWeights);
  const ck = `${salt}\0${baseKey}\0${epoch}\0${avoidPopular ? 1 : 0}\0${strict ? 1 : 0}${wTag ? `\0${wTag}` : ''}`;
  if (ck === wheelCacheKey) return wheelCachePerm;
  const rnd = mulberry32(
    seedOf(salt, 'lotto535-wheel', epoch ? `${baseKey}@${epoch}` : baseKey, 0),
  );
  let best = shuffleRange(35, rnd);
  if (avoidPopular) {
    const scorePerm = (perm: number[]) => {
      let badPrimary = 0,
        bad0 = 0,
        bad1 = 0,
        cs = 0;
      for (let s = 0; s < 7; s++) {
        const r0 = [
          perm[s * 5],
          perm[s * 5 + 1],
          perm[s * 5 + 2],
          perm[s * 5 + 3],
          perm[s * 5 + 4],
        ].sort((a, b) => a - b);
        if (!isCrowdClean('lotto535', r0, 35, strict)) {
          bad0++;
          if (strict && s === 0) badPrimary = 1;
        }
        cs += crowdScore(r0, 35, crowdWeights);
        const r1 = [
          perm[s * 5],
          perm[((s + 1) % 7) * 5 + 1],
          perm[((s + 2) % 7) * 5 + 2],
          perm[((s + 3) % 7) * 5 + 3],
          perm[((s + 4) % 7) * 5 + 4],
        ].sort((a, b) => a - b);
        if (!isCrowdClean('lotto535', r1, 35, strict)) bad1++;
        cs += crowdScore(r1, 35, crowdWeights);
      }
      return badPrimary * 1000000 + bad0 * 100000 + bad1 * 10000 + cs;
    };
    let bestScore = scorePerm(best);
    const maxTries = strict ? 72 : 24;
    for (let t = 1; t < maxTries; t++) {
      if (t >= 24 && bestScore < 100000) break;
      const cand = shuffleRange(35, rnd);
      const sc = scorePerm(cand);
      if (sc < bestScore) {
        bestScore = sc;
        best = cand;
      }
    }
  }
  wheelCacheKey = ck;
  wheelCachePerm = best;
  return best;
}

function swrrSpecial(specials: SpecialCrowd[], idx: number, phase = 0): number {
  const K = specials.length;
  const w = specials.map((s) => 1 / Math.max(0.25, s.ratio));
  const total = w.reduce((a, b) => a + b, 0);
  const cur = new Array<number>(K).fill(0);
  let chosen = 0;
  for (let step = 0; step <= phase + idx; step++) {
    let best = 0;
    for (let j = 0; j < K; j++) {
      cur[j] += w[j];
      if (cur[j] > cur[best]) best = j;
    }
    chosen = best;
    cur[best] -= total;
  }
  return specials[chosen].special;
}

/** Lotto 5/35 deterministic pick using an F_7 Transversal Design TD(5,7) covering wheel (disjoint 7-ticket blocks covering
 *  all 35 balls with ≤1 pairwise overlap across up to 49 tickets) and adaptive Smooth Weighted Round-Robin special allocation. */
export function lotto535Pick(
  salt: string,
  key: string,
  special: number | null = null,
  opts?: {
    avoidPopular?: boolean;
    specials?: SpecialCrowd[] | null;
    splitCount?: number | null;
    crowdWeights?: Partial<CrowdWeights> | null;
    dispersed?: boolean;
    strictCrowd?: boolean;
  },
) {
  const [baseKey, idx] = parseLottoKey(key);
  const avoidPopular = opts?.avoidPopular ?? true;
  const perm = lotto535Matrix(
    salt,
    baseKey,
    Math.floor(idx / 49),
    avoidPopular,
    opts?.crowdWeights,
    opts?.strictCrowd,
  );
  const rem = idx % 49,
    b = Math.floor(rem / 7),
    s = rem % 7;
  const nums = [0, 1, 2, 3, 4]
    .map((c) => perm[((s + b * c) % 7) * 5 + c])
    .sort((x, y) => x - y);
  let sp: number;
  const minSwrr = opts?.dispersed ? 1 : 6;
  if (
    opts?.specials &&
    opts.specials.length > 1 &&
    (opts.splitCount ?? 0) >= minSwrr
  ) {
    const phase = opts?.dispersed
      ? seedOf(salt, 'lotto535-swrr', baseKey, 0) % 12
      : 0;
    sp = swrrSpecial(opts.specials, idx, phase);
  } else if (special != null) {
    sp = special;
  } else if (opts?.specials && opts.specials.length > 0) {
    sp = opts.specials[0].special;
  } else {
    const perm12 = shuffleRange(
      12,
      mulberry32(seedOf(salt, 'lotto535-sp', baseKey, 0)),
    );
    sp = perm12[idx % 12];
  }
  return { nums, special: sp };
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
    specials?: SpecialCrowd[] | null;
    splitCount?: number | null;
    crowdWeights?: Partial<CrowdWeights> | null;
    dispersed?: boolean;
    strictCrowd?: boolean;
  },
): Pick {
  const { salt } = opts;
  if (game === 'power655' || game === 'mega645')
    return {
      nums: lottoPick(
        salt,
        game,
        key,
        opts.avoidPopular,
        opts.crowdWeights,
        opts.strictCrowd,
      ),
    };
  if (game === 'lotto535')
    return lotto535Pick(salt, key, opts.special ?? null, {
      avoidPopular: opts.avoidPopular,
      specials: opts.specials ?? null,
      splitCount: opts.splitCount ?? null,
      crowdWeights: opts.crowdWeights ?? null,
      dispersed: opts.dispersed,
      strictCrowd: opts.strictCrowd,
    });
  if (game === 'bingo18')
    return { bet: { type: 'one', num: bingoNum(salt, key) } };
  const p = pick3d(salt, game, key);
  return typeof p === 'string' ? { num: p } : { a: p[0], b: p[1] };
}

export type CandidatePick = {
  pick: Pick;
  note: string;
  rtp?: number;
  crowdRatio?: number;
};

function sampleFromPool(
  pool: number[],
  k: number,
  rnd: () => number,
): number[] {
  const arr = pool.slice();
  const n = arr.length;
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(rnd() * (n - i));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, k);
}

function hasRunOrProgression(nums: number[]): boolean {
  let run = 1;
  for (let i = 1; i < nums.length; i++) {
    run = nums[i] === nums[i - 1] + 1 ? run + 1 : 1;
    if (run >= 4) return true;
  }
  const step = nums[1] - nums[0];
  return nums.every((x, i) => i === 0 || x - nums[i - 1] === step);
}

/** Dynamic 1..5 candidate picks for a draw.
 *  Index 0 is ALWAYS bit-exact derivePick() so emails, calendar feeds, and test vectors never diverge.
 *  - Max 3D / 3D+ / 3D Pro: 1 pick (fixed prizes, no sharing -> every combo has identical EV).
 *  - Bingo18: 2 picks (Một số 56.94% and Hòa 10–11 56.25%, the two top-RTP bet types).
 *  - Lotto 5/35: 1..5 picks driven by special balls (1–12) with crowd ratio < 1.0, paired with disjoint 5-ball sets.
 *  - Power 6/55 (up to 4) & Mega 6/45 (up to 3): disjoint anti-crowding sets bounded by remaining > 31 ball capacity. */
export function derivePickCandidates(
  game: GameCode,
  key: string,
  opts: {
    salt: string;
    avoidPopular: boolean;
    hotUnit?: number | null;
    special?: number | null;
    specials?: { special: number; ratio: number }[] | null;
    splitSpecials?: { special: number; ratio: number }[] | null;
    splitCount?: number | null;
    crowdWeights?: Partial<CrowdWeights> | null;
    dispersed?: boolean;
    strictCrowd?: boolean;
  },
): CandidatePick[] {
  const primary = derivePick(game, key, {
    ...opts,
    specials:
      opts.splitSpecials !== undefined
        ? opts.splitSpecials
        : (opts.specials ?? null),
    crowdWeights: opts.crowdWeights ?? null,
    strictCrowd: opts.strictCrowd,
  });
  const { salt } = opts;
  const customWeights = hasCustomCrowdWeights(opts.crowdWeights)
    ? opts.crowdWeights
    : null;

  if (game === 'max3d' || game === 'max3dplus' || game === 'max3dpro') {
    return [
      {
        pick: primary,
        note: 'Chọn ngẫu nhiên, bộ số nào cũng ngang nhau',
      },
    ];
  }

  if (game === 'bingo18') {
    return [
      {
        pick: primary,
        note: 'Cửa 1 số, nhận lại khoảng 5.690 đ, cao nhất',
        rtp: 205 / 360,
      },
      {
        pick: { bet: { type: 'size', size: 'draw' } },
        note: 'Cửa Hòa 10 đến 11, nhận lại khoảng 5.630 đ',
        rtp: 202.5 / 360,
      },
    ];
  }

  if (game === 'lotto535') {
    const p1 = primary as { nums: number[]; special: number };
    const rawSpecials = (opts.specials ?? [])
      .filter((x) => x.ratio < 1 && x.special >= 1 && x.special <= 12)
      .slice()
      .sort((a, b) => a.ratio - b.ratio);
    const p1Match = rawSpecials.find((x) => x.special === p1.special);
    const fmtSp = (n: number) => String(n).padStart(2, '0');
    const out: CandidatePick[] = [
      {
        pick: primary,
        note: p1Match
          ? `Số đặc biệt ${fmtSp(p1.special)} ít người chọn`
          : opts.special != null
            ? `Số đặc biệt ${fmtSp(p1.special)} ít người chọn nhất`
            : 'Bộ chính, chọn ngẫu nhiên',
        ...(p1Match ? { crowdRatio: p1Match.ratio } : {}),
      },
    ];

    const extraSpecials = rawSpecials
      .filter((x) => x.special !== p1.special)
      .slice(0, 4);
    const usedMain = new Set<number>(p1.nums);

    extraSpecials.forEach((sp, idx) => {
      const pool = Array.from({ length: 35 }, (_, i) => i + 1).filter(
        (x) => !usedMain.has(x),
      );
      if (pool.length < 5) return;
      const highLeft = pool.filter((x) => x > 24).length;
      const reserveHigh = extraSpecials.length - 1 - idx;
      const maxHighAllowed = Math.max(1, highLeft - reserveHigh);
      let chosen = pool.slice(0, 5);
      let bestScore = Infinity;
      let fallbackChosen: number[] | null = null;
      let fallbackScore = Infinity;
      let validSeen = 0;
      for (let t = 0; t < 120; t++) {
        const rnd = mulberry32(
          seedOf(salt, 'lotto535:cand', key, (idx + 1) * 100 + t),
        );
        const cand = sampleFromPool(pool, 5, rnd).sort((a, b) => a - b);
        if (!hasRunOrProgression(cand) && cand.some((x) => x > 12)) {
          const sc = crowdScore(cand, 35, customWeights);
          if (sc < fallbackScore) {
            fallbackScore = sc;
            fallbackChosen = cand;
          }
          if (!opts.avoidPopular) {
            chosen = cand;
            break;
          }
          const candHigh = cand.filter((x) => x > 24).length;
          if (
            candHigh <= maxHighAllowed &&
            isCrowdClean('lotto535', cand, 35, true)
          ) {
            if (sc < bestScore) {
              bestScore = sc;
              chosen = cand;
            }
            if (++validSeen >= 6) break;
          }
        }
      }
      if (validSeen === 0 && fallbackChosen) chosen = fallbackChosen;
      for (const x of chosen) usedMain.add(x);
      out.push({
        pick: { nums: chosen, special: sp.special },
        note: `Số đặc biệt ${fmtSp(sp.special)} ít người chọn, 5 số mới`,
        crowdRatio: sp.ratio,
      });
    });

    return out.slice(0, 5);
  }

  // Power 6/55 (24 balls > 31 -> max 4 lines) & Mega 6/45 (14 balls > 31 -> max 3 lines)
  const p1 = primary as { nums: number[] };
  if (!opts.avoidPopular) {
    return [{ pick: primary, note: 'Chọn ngẫu nhiên' }];
  }

  const N = game === 'power655' ? 55 : 45;
  const maxLines = game === 'power655' ? 4 : 3;
  const minHigh = game === 'power655' ? 5 : 4;

  const out: CandidatePick[] = [
    {
      pick: primary,
      note: 'Bộ chính, tránh số nhiều người chọn',
    },
  ];

  const used = new Set<number>(p1.nums);
  for (let lineIdx = 1; lineIdx < maxLines; lineIdx++) {
    const unusedHigh = Array.from({ length: N - 31 }, (_, i) => i + 32).filter(
      (x) => !used.has(x),
    );
    const unusedLow = Array.from({ length: 31 }, (_, i) => i + 1).filter(
      (x) => !used.has(x),
    );
    if (
      unusedHigh.length < minHigh ||
      unusedHigh.length + unusedLow.length < 6
    ) {
      break;
    }

    let picked: number[] | null = null;
    let bestScore = Infinity;
    let fallbackPicked: number[] | null = null;
    let fallbackScore = Infinity;
    let validSeen = 0;
    for (let t = 0; t < 120; t++) {
      const rnd = mulberry32(
        seedOf(salt, `${game}:cand`, key, lineIdx * 100 + t),
      );
      const wantHigh =
        game === 'power655'
          ? unusedHigh.length >= 6 && rnd() < 0.45
            ? 6
            : 5
          : unusedHigh.length >= 5 && lineIdx === 1 && rnd() < 0.6
            ? 5
            : 4;
      const kHigh = Math.min(unusedHigh.length, wantHigh);
      const kLow = 6 - kHigh;
      if (unusedLow.length < kLow) continue;
      const cand = [
        ...sampleFromPool(unusedHigh, kHigh, rnd),
        ...sampleFromPool(unusedLow, kLow, rnd),
      ].sort((a, b) => a - b);
      if (!isPopular(cand, N)) {
        const sc = crowdScore(cand, N, customWeights);
        if (sc < fallbackScore) {
          fallbackScore = sc;
          fallbackPicked = cand;
        }
        if (!describeCrowdRisk(game, cand).isPopular) {
          if (sc < bestScore) {
            bestScore = sc;
            picked = cand;
          }
          if (++validSeen >= 6) break;
        }
      }
    }
    if (!picked) picked = fallbackPicked;
    if (!picked) break;
    for (const x of picked) used.add(x);
    out.push({
      pick: { nums: picked },
      note: '6 số mới, tránh số ngày sinh',
    });
  }

  return out;
}

export type CrowdRiskLevel = 'low' | 'medium' | 'high' | 'extreme';

export interface CrowdRiskWarning {
  code: string;
  label: string;
  detail: string;
  severity: 'warning' | 'danger';
}

export interface CrowdRiskAnalysis {
  game: GameCode;
  level: CrowdRiskLevel;
  score: number;
  isPopular: boolean;
  summary: string;
  warnings: CrowdRiskWarning[];
  recommendation?: string;
}

/** Analyzes crowd risk and potential prize dilution for a given lottery ticket.
 *  Parimutuel games (Power 6/55, Mega 6/45, Lotto 5/35) are analyzed for birthday concentration,
 *  consecutive runs, arithmetic progressions, slip grid lines, lucky tails, repdigits, and clusters.
 *  Fixed prize games (Max 3D, Max 3D+, Max 3D Pro, Bingo 18) always have zero prize dilution risk. */
export function describeCrowdRisk(
  game: GameCode,
  numbers: number[],
): CrowdRiskAnalysis {
  if (
    game === 'max3d' ||
    game === 'max3dplus' ||
    game === 'max3dpro' ||
    game === 'bingo18'
  ) {
    return {
      game,
      level: 'low',
      score: 0,
      isPopular: false,
      summary:
        'Game có giải thưởng cố định, không bị chia giải khi nhiều người cùng trúng.',
      warnings: [],
    };
  }

  if (!numbers || numbers.length === 0) {
    return {
      game,
      level: 'low',
      score: 0,
      isPopular: false,
      summary: 'Chưa có số nào được chọn.',
      warnings: [],
    };
  }

  if (numbers.length < 2) {
    return {
      game,
      level: 'low',
      score: 0,
      isPopular: false,
      summary: 'Chưa đủ số để phân tích rủi ro trùng lặp.',
      warnings: [],
    };
  }

  const nums = [...numbers].sort((a, b) => a - b);
  const k = nums.length;
  const calCap = game === 'lotto535' ? 24 : 31;
  const warnings: CrowdRiskWarning[] = [];

  // 1. All calendar / birthday numbers
  const isCalendarAll = k >= 3 && nums.every((x) => x <= calCap);
  if (isCalendarAll) {
    warnings.push({
      code: 'calendar_all',
      label: 'Toàn số ngày sinh',
      detail: `Cả ${k} số đều từ ${calCap} trở xuống nên rất dễ trùng ngày sinh của nhiều người khác, nếu trúng giải lớn sẽ phải chia cho nhiều người.`,
      severity: 'danger',
    });
  }

  // 2. Birthday concentration: >= 5 numbers <= 31 and >= 3 numbers <= 12
  let cCal = 0;
  let c12 = 0;
  for (const x of nums) {
    if (x <= calCap) cCal++;
    if (x <= 12) c12++;
  }
  if (!isCalendarAll && cCal >= 5 && c12 >= 3) {
    warnings.push({
      code: 'calendar_dense',
      label: 'Tập trung ngày và tháng sinh',
      detail: `Có ${cCal} số từ ${calCap} trở xuống và ${c12} số từ 12 trở xuống, dễ trùng ngày tháng sinh của số đông.`,
      severity: 'warning',
    });
  }

  // 3. Consecutive runs: >= 3 numbers in a row
  let curRun = 1;
  let maxRun = 1;
  let runStart = nums[0];
  let bestRunStart = nums[0];
  for (let i = 1; i < k; i++) {
    if (nums[i] === nums[i - 1] + 1) {
      curRun++;
      if (curRun > maxRun) {
        maxRun = curRun;
        bestRunStart = runStart;
      }
    } else if (nums[i] > nums[i - 1] + 1) {
      curRun = 1;
      runStart = nums[i];
    }
  }
  if (maxRun >= 3) {
    const runSeq = Array.from(
      { length: maxRun },
      (_, idx) => bestRunStart + idx,
    ).join(', ');
    warnings.push({
      code: 'consecutive_run',
      label: 'Dãy số liên tiếp',
      detail: `Chứa dãy ${maxRun} số liên tiếp (${runSeq}), là mẫu số tâm lý rất nhiều người cùng chọn.`,
      severity: maxRun >= 4 ? 'danger' : 'warning',
    });
  }

  // 4. Arithmetic progressions / steps: numbers with constant step
  let isAp = false;
  let apStep = 0;
  let apCount = 0;
  if (k >= 3) {
    const step = nums[1] - nums[0];
    if (step > 0 && nums.every((x, i) => i === 0 || x - nums[i - 1] === step)) {
      isAp = true;
      apStep = step;
      apCount = k;
    } else {
      let curStepRun = 2;
      for (let i = 2; i < k; i++) {
        if (nums[i] - nums[i - 1] === nums[i - 1] - nums[i - 2]) {
          curStepRun++;
          if (curStepRun >= 4) {
            isAp = true;
            apStep = nums[i] - nums[i - 1];
            apCount = curStepRun;
            break;
          }
        } else {
          curStepRun = 2;
        }
      }
    }
  }
  if (isAp && apStep > 1) {
    warnings.push({
      code: 'arithmetic_progression',
      label: 'Dãy số cách đều',
      detail: `Chứa ${apCount} số cách đều nhau ${apStep} đơn vị, rất nhiều người cùng chọn dãy số này nên nếu trúng sẽ phải chia cho đông người.`,
      severity: 'danger',
    });
  }

  // 5. Slip grid lines: 5 columns on Vietlott play slips
  // Steps: 1 (row), 5 (column), 4 (anti-diagonal), 6 (diagonal) with >= 3 numbers in line
  let hasGridLine = false;
  let gridLineDesc = '';
  const numSet = new Set(nums);

  for (const d of [5, 4, 6] as const) {
    for (const x of nums) {
      if (numSet.has(x + d) && numSet.has(x + 2 * d)) {
        const col0 = (x - 1) % 5;
        const col1 = (x + d - 1) % 5;
        const col2 = (x + 2 * d - 1) % 5;
        if (d === 5 && col0 === col1 && col1 === col2) {
          hasGridLine = true;
          gridLineDesc = `cột dọc trên phiếu: ${x}, ${x + 5}, ${x + 10}`;
          break;
        }
        if (d === 6 && col1 === col0 + 1 && col2 === col1 + 1) {
          hasGridLine = true;
          gridLineDesc = `hàng chéo trên phiếu: ${x}, ${x + 6}, ${x + 12}`;
          break;
        }
        if (d === 4 && col1 === col0 - 1 && col2 === col1 - 1) {
          hasGridLine = true;
          gridLineDesc = `hàng chéo trên phiếu: ${x}, ${x + 4}, ${x + 8}`;
          break;
        }
      }
    }
    if (hasGridLine) break;
  }

  if (!hasGridLine) {
    for (const x of nums) {
      if (numSet.has(x + 1) && numSet.has(x + 2)) {
        const row0 = Math.floor((x - 1) / 5);
        const row1 = Math.floor(x / 5);
        const row2 = Math.floor((x + 1) / 5);
        if (row0 === row1 && row1 === row2) {
          hasGridLine = true;
          gridLineDesc = `hàng ngang trên phiếu: ${x}, ${x + 1}, ${x + 2}`;
          break;
        }
      }
    }
  }

  if (hasGridLine) {
    warnings.push({
      code: 'grid_line',
      label: 'Hàng thẳng trên phiếu tích',
      detail: `Có 3 số nằm thẳng hàng trên tờ phiếu chọn số ở quầy (${gridLineDesc}), nhiều người hay gạch thẳng một đường như vậy.`,
      severity: 'warning',
    });
  }

  // 6. Superstitious lucky tails: Mod-10 tails 6, 8, 9 (lộc, phát, cửu), >= 4 numbers
  const luckyCount = nums.filter((x) => {
    const t = x % 10;
    return t === 6 || t === 8 || t === 9;
  }).length;
  if (luckyCount >= 4) {
    warnings.push({
      code: 'lucky_tails',
      label: 'Đuôi số may mắn (6, 8, 9)',
      detail: `Có ${luckyCount} số tận cùng bằng 6, 8 hoặc 9 (lộc, phát, cửu), rất nhiều người cùng chọn theo thói quen.`,
      severity: 'warning',
    });
  }

  // 7. Repdigits: Numbers with repeated digits (11, 22, 33, 44, 55), >= 3 repdigits
  const repdigits = nums.filter((x) => x % 11 === 0 && x <= 55);
  if (repdigits.length >= 3) {
    warnings.push({
      code: 'repdigits',
      label: 'Số kép giống nhau',
      detail: `Có ${repdigits.length} số lặp hai chữ số giống nhau (${repdigits.join(', ')}), rất nhiều người hay chọn.`,
      severity: 'warning',
    });
  }

  // 8. Multiples of 5: >= 4 numbers divisible by 5
  const mult5Count = nums.filter((x) => x % 5 === 0).length;
  if (mult5Count >= 4) {
    warnings.push({
      code: 'multiples_of_5',
      label: 'Nhiều số tròn 5, tròn 10',
      detail: `Có ${mult5Count} số tận cùng bằng 0 hoặc 5, dễ trùng với nhiều người chơi khác.`,
      severity: 'warning',
    });
  }

  // 9. Shared tail / tight cluster: >= 4 numbers with identical last digit or span <= 12 (or 9 on 535)
  const tails = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const x of nums) {
    tails[x % 10]++;
  }
  let maxTailDigit = -1;
  let maxTailCount = 0;
  for (let t = 0; t < 10; t++) {
    if (tails[t] > maxTailCount) {
      maxTailCount = tails[t];
      maxTailDigit = t;
    }
  }
  const hasSharedTail = maxTailCount >= 4;
  const span = nums[k - 1] - nums[0];
  const targetCap = game === 'lotto535' ? 9 : 12;
  const isTightSpan = k >= (game === 'lotto535' ? 5 : 6) && span <= targetCap;

  if (hasSharedTail || isTightSpan) {
    const detail = isTightSpan
      ? `Các số chụm sát nhau trong khoảng nhỏ (từ ${nums[0]} đến ${nums[k - 1]} chỉ cách nhau ${span} số).`
      : `Có ${maxTailCount} số cùng tận cùng bằng chữ số ${maxTailDigit}.`;
    warnings.push({
      code: 'tight_cluster',
      label: 'Cụm số dồn gần nhau',
      detail,
      severity: 'warning',
    });
  }

  // Compute risk level and overall metrics
  const dangerWarnings = warnings.filter((w) => w.severity === 'danger');
  const dangerCount = dangerWarnings.length;

  let warningScore = 0;
  if (dangerCount >= 2) {
    warningScore = 80 + (dangerCount - 2) * 10;
  } else if (dangerCount === 1) {
    warningScore =
      55 + warnings.filter((w) => w.severity === 'warning').length * 5;
    warningScore = Math.min(75, warningScore);
  } else if (warnings.length >= 2) {
    warningScore = 50 + (warnings.length - 2) * 5;
    warningScore = Math.min(75, warningScore);
  } else if (warnings.length === 1) {
    warningScore = 25;
  } else {
    warningScore = 0;
  }

  const score = warningScore;

  let level: CrowdRiskLevel;
  if (dangerCount >= 2 || score >= 80) {
    level = 'extreme';
  } else if (dangerCount >= 1 || warnings.length >= 2 || score >= 50) {
    level = 'high';
  } else if (warnings.length >= 1 || score >= 25) {
    level = 'medium';
  } else {
    level = 'low';
  }

  const isPop = level !== 'low';

  let summary: string;
  if (level === 'extreme') {
    summary =
      'Nguy cơ đụng hàng cực cao: Bộ số chứa nhiều mẫu hình rất phổ biến, nếu trúng Jackpot khả năng cao sẽ bị chia giải cho nhiều người.';
  } else if (level === 'high') {
    summary =
      'Nguy cơ đụng hàng cao: Bộ số có đặc điểm tâm lý quen thuộc, dễ bị chia giải thưởng lớn khi trúng.';
  } else if (level === 'medium') {
    summary =
      'Nguy cơ đụng hàng trung bình: Bộ số có một số điểm trùng lặp nhẹ với thói quen chọn số số đông.';
  } else {
    summary =
      'Bộ số phân bổ tốt, độc lạ và ít trùng lặp: Giữ trọn giá trị giải thưởng nếu trúng.';
  }

  let recommendation: string;
  if (
    warnings.some(
      (w) => w.code === 'calendar_all' || w.code === 'calendar_dense',
    )
  ) {
    recommendation =
      game === 'lotto535'
        ? 'Gợi ý: Thêm 1 đến 2 số lớn hơn 24 (hoặc trên 31) để giảm nguy cơ chia giải Độc đắc.'
        : 'Gợi ý: Thêm 1 đến 2 số lớn hơn 31 để giảm nguy cơ chia giải Jackpot.';
  } else if (
    warnings.some(
      (w) =>
        w.code === 'arithmetic_progression' ||
        w.code === 'consecutive_run' ||
        w.code === 'grid_line',
    )
  ) {
    recommendation =
      'Gợi ý: Phân tán các số rải rác trên bảng, tránh các hàng thẳng hoặc dãy số liên tiếp.';
  } else if (
    warnings.some(
      (w) =>
        w.code === 'lucky_tails' ||
        w.code === 'repdigits' ||
        w.code === 'multiples_of_5',
    )
  ) {
    recommendation =
      'Gợi ý: Đổi một vài số sang các đuôi số khác để bộ số cân bằng và ít bị trùng lặp.';
  } else if (warnings.some((w) => w.code === 'tight_cluster')) {
    recommendation =
      'Gợi ý: Mở rộng khoảng cách giữa các số (trải dài từ đầu đến cuối dãy số của game).';
  } else if (level === 'low') {
    recommendation = 'Bộ số có độ phân tán tốt, sẵn sàng để tham gia kỳ quay.';
  } else {
    recommendation =
      'Gợi ý: Chọn các số ngẫu nhiên rải đều để tối đa hóa số tiền nhận được khi trúng giải.';
  }

  return {
    game,
    level,
    score,
    isPopular: isPop,
    summary,
    warnings,
    recommendation,
  };
}
