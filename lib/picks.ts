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
  },
): CandidatePick[] {
  const primary = derivePick(game, key, opts);
  const { salt } = opts;

  if (game === 'max3d' || game === 'max3dplus' || game === 'max3dpro') {
    return [
      {
        pick: primary,
        note: 'Ngẫu nhiên đều (giải cố định, mọi bộ số ngang tỷ lệ)',
      },
    ];
  }

  if (game === 'bingo18') {
    return [
      {
        pick: primary,
        note: 'Cửa 1 số — hoàn trả cao nhất (56,9%)',
        rtp: 205 / 360,
      },
      {
        pick: { bet: { type: 'size', size: 'draw' } },
        note: 'Cửa Hòa 10–11 — hoàn trả cao thứ nhì (56,3%)',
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
          ? `Số ĐB ${fmtSp(p1.special)} ít người chọn (~${Math.round(p1Match.ratio * 100)}% mức TB)`
          : opts.special != null
            ? `Số ĐB ${fmtSp(p1.special)} ít người chọn nhất`
            : 'Dãy chính ngẫu nhiên',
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
      let chosen = pool.slice(0, 5);
      for (let t = 0; t < 60; t++) {
        const rnd = mulberry32(
          seedOf(salt, 'lotto535:cand', key, (idx + 1) * 100 + t),
        );
        const cand = sampleFromPool(pool, 5, rnd).sort((a, b) => a - b);
        chosen = cand;
        if (!hasRunOrProgression(cand) && cand.some((x) => x > 12)) break;
      }
      for (const x of chosen) usedMain.add(x);
      out.push({
        pick: { nums: chosen, special: sp.special },
        note: `Số ĐB ${fmtSp(sp.special)} ít người chọn (~${Math.round(sp.ratio * 100)}% mức TB), phủ 5 số mới`,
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
  const countHigh = (ns: number[]) => ns.filter((x) => x > 31).length;

  const out: CandidatePick[] = [
    {
      pick: primary,
      note: `Dãy chính né đám đông (${countHigh(p1.nums)}/6 bóng > 31)`,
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
    for (let t = 0; t < 80; t++) {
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
      if (!isPopular(cand)) {
        picked = cand;
        break;
      }
    }
    if (!picked) break;
    for (const x of picked) used.add(x);
    out.push({
      pick: { nums: picked },
      note: `Phủ 6 bóng mới không trùng (${countHigh(picked)}/6 bóng > 31 né ngày sinh)`,
    });
  }

  return out;
}
