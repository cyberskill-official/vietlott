// Prize rules, ported from the crawler's settle() / settle_bingo() (crawler/crawl.py), which settles real tickets.
// lib.test.ts checks this port against vectors the Python produced (lib/prize_vectors.json), so the two never drift.
import type { GameCode, Pick } from './picks.ts';

/** Vietnamese Personal Income Tax Law 109/2025/QH15: prizes > 20,000,000 VND taxed at 10% on excess */
export const TAX_FREE_THRESHOLD = 20_000_000;
export const PIT_RATE = 0.1;

/** Net payout after personal income tax deduction (10% on the part above the statutory threshold:
 *  10 million VND before 2026-07-01, 20 million VND from 2026-07-01 under Law 109/2025/QH15).
 *  When round is true, rounds the after-tax amount to the nearest integer VND. */
export function afterTax(
  amount: number,
  round?: boolean,
  day?: string | null,
): number {
  const free = day && day < '2026-07-01' ? 10_000_000 : TAX_FREE_THRESHOLD;
  if (amount <= free) return amount;
  const net = amount - PIT_RATE * (amount - free);
  return round ? Math.round(net) : net;
}

/** Fixed prizes per 10.000 đ ticket. Jackpots (Power, Mega, Lotto Độc đắc) are pari-mutuel: amount null. */
export const PRIZES = {
  power655: { 5: 40_000_000, 4: 500_000, 3: 50_000 } as Record<number, number>,
  mega645: { 5: 10_000_000, 4: 300_000, 3: 30_000 } as Record<number, number>,
  lotto535: {
    '5': 10_000_000,
    '4s': 5_000_000,
    '4': 500_000,
    '3s': 100_000,
    '3': 30_000,
    kk: 10_000,
  },
  max3d: { DB: 1_000_000, G1: 350_000, G2: 210_000, G3: 100_000 },
  max3dplus: {
    DB: 1_000_000_000,
    G1: 40_000_000,
    G2: 10_000_000,
    G3: 5_000_000,
    G4: 1_000_000,
    G5: 150_000,
    G6: 40_000,
  },
  max3dpro: {
    DB: 2_000_000_000,
    PDB: 400_000_000,
    G1: 30_000_000,
    G2: 10_000_000,
    G3: 4_000_000,
    G4: 1_000_000,
    G5: 100_000,
    G6: 40_000,
  },
} as const;

export type Prize = { label: string; amount: number | null };

export const BINGO_SUM_MULT: Record<number, number> = {
  3: 120,
  18: 120,
  4: 40,
  17: 40,
  5: 20,
  16: 20,
  6: 12,
  15: 12,
  7: 8,
  14: 8,
  8: 5.5,
  13: 5.5,
  9: 4.7,
  12: 4.7,
  10: 4.4,
  11: 4.4,
};

/** The prize of a ticket on draw r (numbers as stored in vietlott_draws; Max 3D+ uses the Max 3D draw). stake scales the
 *  Max 3D family and Bingo18 (sold in multiples of 10.000 đ). amount null = a jackpot, paid as shared on the day. */
export function settle(
  game: GameCode,
  pick: Pick,
  r: readonly (number | string)[],
  stake = 10000,
): Prize {
  if (game === 'bingo18' && 'bet' in pick) {
    const b = pick.bet;
    if (b.type === 'one') {
      const c = r.filter((x) => x === b.num).length,
        mult = [0, 1.2, 2, 3][c];
      return {
        label: mult ? `Trúng x${['', '1.2', '2.0', '3.0'][c]}` : 'Không trúng',
        amount: Math.round(mult * stake),
      };
    }
    if (b.type === 'two') {
      const mult = r.filter((x) => x === b.num).length >= 2 ? 7.5 : 0;
      return {
        label: mult ? 'Trúng x7.5' : 'Không trúng',
        amount: Math.round(mult * stake),
      };
    }
    if (b.type === 'three') {
      const mult = r.filter((x) => x === b.num).length === 3 ? 120 : 0;
      return {
        label: mult ? 'Trúng x120' : 'Không trúng',
        amount: Math.round(mult * stake),
      };
    }
    if (b.type === 'triple_any') {
      const mult = r.length === 3 && r[0] === r[1] && r[1] === r[2] ? 20 : 0;
      return {
        label: mult ? 'Trúng x20' : 'Không trúng',
        amount: Math.round(mult * stake),
      };
    }
    const s = Number(r[0]) + Number(r[1]) + Number(r[2]);
    if (b.type === 'sum') {
      const mult = s === b.total ? (BINGO_SUM_MULT[s] ?? 0) : 0;
      return {
        label: mult ? `Trúng x${mult}` : 'Không trúng',
        amount: Math.round(mult * stake),
      };
    }
    const hit =
      (b.size === 'small' && s >= 3 && s <= 9) ||
      (b.size === 'draw' && (s === 10 || s === 11)) ||
      (b.size === 'big' && s >= 12 && s <= 18);
    const mult = hit ? (b.size === 'draw' ? 2 : 1.5) : 0;
    return {
      label: mult
        ? `Trúng x${b.size === 'draw' ? '2.0' : '1.5'}`
        : 'Không trúng',
      amount: Math.round(mult * stake),
    };
  }
  const sp = toSystemPick(game, pick);
  if (sp) {
    const ss = settleSystemBet(sp, r);
    if (ss.wonCombinations === 0 && !ss.hasUnresolvedJackpot) {
      return { label: 'Không trúng', amount: 0 };
    }
    const top = ss.tiers[0]?.label ?? 'Trúng thưởng';
    const extra =
      ss.wonCombinations > 1 ? ` (+${ss.wonCombinations - 1} giải)` : '';
    return {
      label: `${ss.label}: ${top}${extra}`,
      amount: ss.hasUnresolvedJackpot ? null : ss.knownGross,
    };
  }
  const p = base(game, pick, r);
  return {
    label: p.label,
    amount:
      p.amount == null || !p.amount
        ? p.amount
        : Math.floor((p.amount * stake) / 10000),
  };
}

function formatMultiPrize(won: [string, number, number][]): Prize {
  if (!won.length) return { label: 'Không trúng', amount: 0 };
  const totalCount = won.reduce((s, [, c]) => s + c, 0);
  const totalAmt = won.reduce((s, [, , a]) => s + a, 0);
  const top = won[0][0];
  if (totalCount === 1) return { label: top, amount: totalAmt };
  if (won.length === 1)
    return { label: `${top} (x${totalCount})`, amount: totalAmt };
  return { label: `${top} (+${totalCount - 1} giải)`, amount: totalAmt };
}

function cnt(g: readonly (number | string)[], x: string): number {
  let c = 0;
  for (let i = 0; i < g.length; i++) if (g[i] === x) c++;
  return c;
}

function base(
  game: GameCode,
  pick: Pick,
  r: readonly (number | string)[],
): Prize {
  if ((game === 'power655' || game === 'mega645') && 'nums' in pick) {
    const main = r.slice(0, 6),
      m = pick.nums.filter((x) => main.includes(x)).length;
    if (game === 'power655' && m === 6)
      return { label: 'Jackpot 1', amount: null };
    if (game === 'power655' && m === 5 && pick.nums.includes(Number(r[6])))
      return { label: 'Jackpot 2', amount: null };
    if (game === 'mega645' && m === 6)
      return { label: 'Jackpot', amount: null };
    return m in PRIZES[game]
      ? { label: `Trúng ${m}/6`, amount: PRIZES[game][m] }
      : { label: 'Không trúng', amount: 0 };
  }
  if (game === 'lotto535' && 'nums' in pick) {
    const m = pick.nums.filter((x) => r.slice(0, 5).includes(x)).length,
      sp = pick.special === r[5],
      P = PRIZES.lotto535;
    if (m === 5)
      return sp
        ? { label: 'Độc đắc', amount: null }
        : { label: 'Giải Nhất', amount: P['5'] };
    if (m === 4)
      return sp
        ? { label: 'Giải Nhì', amount: P['4s'] }
        : { label: 'Giải Ba', amount: P['4'] };
    if (m === 3)
      return sp
        ? { label: 'Giải Tư', amount: P['3s'] }
        : { label: 'Giải Năm', amount: P['3'] };
    return sp
      ? { label: 'Khuyến khích', amount: P.kk }
      : { label: 'Không trúng', amount: 0 };
  }
  const DB = r.slice(0, 2),
    G1 = r.slice(2, 6),
    G2 = r.slice(6, 12),
    G3 = r.slice(12, 20);
  if (game === 'max3d' && 'num' in pick) {
    const P = PRIZES.max3d;
    const won: [string, number, number][] = [];
    for (const [g, label, unit] of [
      [DB, 'Giải Đặc biệt', P.DB],
      [G1, 'Giải Nhất', P.G1],
      [G2, 'Giải Nhì', P.G2],
      [G3, 'Giải Ba', P.G3],
    ] as const) {
      const c = cnt(g, pick.num);
      if (c > 0) won.push([label, c, c * unit]);
    }
    return formatMultiPrize(won);
  }
  if ((game === 'max3dplus' || game === 'max3dpro') && 'a' in pick) {
    const { a, b } = pick,
      P = game === 'max3dpro' ? PRIZES.max3dpro : PRIZES.max3dplus,
      ALL = r.slice(0, 20),
      G123 = r.slice(2, 20);
    const pairHits = (g: readonly (number | string)[]) => {
      const ca = cnt(g, a);
      return a === b ? ca * (ca - 1) : ca * cnt(g, b);
    };
    const won: [string, number, number][] = [];
    if (game === 'max3dpro') {
      if (DB.length >= 2 && a === DB[0] && b === DB[1])
        won.push(['Giải Đặc biệt', 1, PRIZES.max3dpro.DB]);
      if (DB.length >= 2 && a === DB[1] && b === DB[0])
        won.push(['Giải Phụ Đặc biệt', 1, PRIZES.max3dpro.PDB]);
    } else {
      const c = pairHits(DB);
      if (c > 0) won.push(['Giải Đặc biệt', c, c * P.DB]);
    }
    for (const [g, label, unit] of [
      [G1, 'Giải Nhất', P.G1],
      [G2, 'Giải Nhì', P.G2],
      [G3, 'Giải Ba', P.G3],
      [ALL, 'Giải Tư', P.G4],
    ] as const) {
      const c = pairHits(g);
      if (c > 0) won.push([label, c, c * unit]);
    }
    const c5 = cnt(DB, a) + cnt(DB, b);
    if (c5 > 0) won.push(['Giải Năm', c5, c5 * P.G5]);
    const c6 = cnt(G123, a) + cnt(G123, b);
    if (c6 > 0) won.push(['Giải Sáu', c6, c6 * P.G6]);
    return formatMultiPrize(won);
  }
  return { label: 'Không trúng', amount: 0 };
}

export const SYSTEM_SIZES_6 = [5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18] as const;
export const LOTTO535_MAIN_MAX = 15;

export type SystemGame = 'power655' | 'mega645' | 'lotto535';
export type SystemPick =
  | { game: 'power655' | 'mega645'; bao: number; nums: number[] }
  | { game: 'lotto535'; nums: number[]; specials: number[] };

/** Extract a Vé Bao SystemPick from a stored Pick if it represents a multi-combination system ticket; otherwise null. */
export function toSystemPick(game: GameCode, pick: Pick): SystemPick | null {
  if (!('nums' in pick)) return null;
  if (game === 'power655' || game === 'mega645') {
    const size = pick.nums.length;
    if (size !== 6 && (SYSTEM_SIZES_6 as readonly number[]).includes(size)) {
      return { game, bao: size, nums: pick.nums };
    }
    return null;
  }
  if (game === 'lotto535') {
    const sps =
      pick.specials && pick.specials.length > 0
        ? pick.specials
        : pick.special != null
          ? [pick.special]
          : [];
    if (
      pick.nums.length >= 5 &&
      pick.nums.length <= LOTTO535_MAIN_MAX &&
      sps.length >= 1 &&
      sps.length <= 12 &&
      (pick.nums.length > 5 || sps.length > 1)
    ) {
      return { game: 'lotto535', nums: pick.nums, specials: sps };
    }
  }
  return null;
}

/** Convert a SystemPick back into a storable Pick object for vietlott_tickets.pick. */
export function systemPickToPick(sp: SystemPick): Pick {
  if (sp.game === 'lotto535') {
    return sp.specials.length === 1
      ? { nums: sp.nums, special: sp.specials[0] }
      : { nums: sp.nums, specials: sp.specials };
  }
  return { nums: sp.nums, bao: sp.bao };
}

export type SystemTierHit = {
  label: string;
  count: number;
  unitAmount: number | null;
  subtotal: number | null;
};

export type SystemSettlement = {
  label: string;
  combinations: number;
  stake: number;
  tiers: SystemTierHit[];
  wonCombinations: number;
  knownGross: number;
  hasUnresolvedJackpot: boolean;
};

/** Exact binomial coefficient C(n, r) in integer arithmetic. */
export function nCr(n: number, r: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0 || r > n) return 0;
  const k = Math.min(r, n - r);
  let res = 1;
  for (let i = 1; i <= k; i++) {
    res = Math.round((res * (n - k + i)) / i);
  }
  return res;
}

/** Display label, number of expanded standard combinations, and VND ticket price for a Vé Bao ticket. */
export function systemBetMeta(sp: SystemPick): {
  label: string;
  combinations: number;
  stake: number;
} {
  if (sp.game === 'lotto535') {
    const k = sp.nums.length;
    const s = sp.specials.length;
    const combinations = nCr(k, 5) * s;
    const label =
      k === 5 && s > 1
        ? `Bao ĐB (${s} số)`
        : k > 5 && s === 1
          ? `Bao ${k}`
          : `Bao ${k} × ${s} ĐB`;
    return { label, combinations, stake: combinations * 10_000 };
  }
  const maxN = sp.game === 'power655' ? 55 : 45;
  const combinations = sp.bao === 5 ? maxN - 5 : nCr(sp.nums.length, 6);
  return {
    label: `Bao ${sp.bao}`,
    combinations,
    stake: combinations * 10_000,
  };
}

/** Exact combinatorial settlement of a Vé Bao ticket (Bao 5, Bao 7–15, Bao 18, Lotto 5/35 Bao 6–15 / Bao ĐB). */
export function settleSystemBet(
  sp: SystemPick,
  r: readonly (number | string)[],
  unitOverrides?: Record<string, number | null>,
): SystemSettlement {
  const meta = systemBetMeta(sp);
  const rawCounts: {
    label: string;
    count: number;
    defaultUnit: number | null;
  }[] = [];

  if (sp.game === 'lotto535') {
    const k = sp.nums.length;
    const s = sp.specials.length;
    const main = r.slice(0, 5).map(Number);
    const drawnSp = Number(r[5]);
    const m = sp.nums.filter((x) => main.includes(x)).length;
    const spHit = sp.specials.includes(drawnSp) ? 1 : 0;
    const spMiss = s - spHit;
    const c = (j: number) => nCr(m, j) * nCr(k - m, 5 - j);
    const P = PRIZES.lotto535;
    rawCounts.push(
      { label: 'Độc đắc', count: c(5) * spHit, defaultUnit: null },
      { label: 'Giải Nhất', count: c(5) * spMiss, defaultUnit: P['5'] },
      { label: 'Giải Nhì', count: c(4) * spHit, defaultUnit: P['4s'] },
      { label: 'Giải Ba', count: c(4) * spMiss, defaultUnit: P['4'] },
      { label: 'Giải Tư', count: c(3) * spHit, defaultUnit: P['3s'] },
      { label: 'Giải Năm', count: c(3) * spMiss, defaultUnit: P['3'] },
      {
        label: 'Khuyến khích',
        count: (c(2) + c(1) + c(0)) * spHit,
        defaultUnit: P.kk,
      },
    );
  } else if (sp.bao === 5) {
    const maxN = sp.game === 'power655' ? 55 : 45;
    const tally = new Map<
      string,
      { count: number; defaultUnit: number | null }
    >();
    for (let x = 1; x <= maxN; x++) {
      if (sp.nums.includes(x)) continue;
      const p = settle(
        sp.game,
        { nums: [...sp.nums, x].sort((a, b) => a - b) },
        r,
        10_000,
      );
      if (p.amount === 0) continue;
      const prev = tally.get(p.label);
      if (prev) prev.count += 1;
      else tally.set(p.label, { count: 1, defaultUnit: p.amount });
    }
    const order = [
      'Jackpot 1',
      'Jackpot 2',
      'Jackpot',
      'Trúng 5/6',
      'Trúng 4/6',
      'Trúng 3/6',
    ];
    for (const lbl of order) {
      const entry = tally.get(lbl);
      if (entry) {
        rawCounts.push({
          label: lbl,
          count: entry.count,
          defaultUnit: entry.defaultUnit,
        });
      }
    }
  } else {
    const k = sp.nums.length;
    const main = r.slice(0, 6).map(Number);
    const m = sp.nums.filter((x) => main.includes(x)).length;
    if (sp.game === 'mega645') {
      rawCounts.push(
        { label: 'Jackpot', count: nCr(m, 6), defaultUnit: null },
        {
          label: 'Trúng 5/6',
          count: nCr(m, 5) * nCr(k - m, 1),
          defaultUnit: PRIZES.mega645[5],
        },
        {
          label: 'Trúng 4/6',
          count: nCr(m, 4) * nCr(k - m, 2),
          defaultUnit: PRIZES.mega645[4],
        },
        {
          label: 'Trúng 3/6',
          count: nCr(m, 3) * nCr(k - m, 3),
          defaultUnit: PRIZES.mega645[3],
        },
      );
    } else {
      const bonus = Number(r[6]);
      const b = sp.nums.includes(bonus) ? 1 : 0;
      const u = k - m - b;
      rawCounts.push(
        { label: 'Jackpot 1', count: nCr(m, 6), defaultUnit: null },
        {
          label: 'Jackpot 2',
          count: b === 1 ? nCr(m, 5) : 0,
          defaultUnit: null,
        },
        {
          label: 'Trúng 5/6',
          count: nCr(m, 5) * nCr(u, 1),
          defaultUnit: PRIZES.power655[5],
        },
        {
          label: 'Trúng 4/6',
          count: nCr(m, 4) * nCr(k - m, 2),
          defaultUnit: PRIZES.power655[4],
        },
        {
          label: 'Trúng 3/6',
          count: nCr(m, 3) * nCr(k - m, 3),
          defaultUnit: PRIZES.power655[3],
        },
      );
    }
  }

  const tiers: SystemTierHit[] = [];
  let wonCombinations = 0;
  let knownGross = 0;
  let hasUnresolvedJackpot = false;
  for (const row of rawCounts) {
    if (row.count <= 0) continue;
    const hasOverride =
      unitOverrides != null && Object.hasOwn(unitOverrides, row.label);
    const unitAmount = hasOverride ? unitOverrides[row.label] : row.defaultUnit;
    const subtotal = unitAmount != null ? row.count * unitAmount : null;
    wonCombinations += row.count;
    if (subtotal != null) knownGross += subtotal;
    else hasUnresolvedJackpot = true;
    tiers.push({
      label: row.label,
      count: row.count,
      unitAmount,
      subtotal,
    });
  }

  return {
    ...meta,
    tiers,
    wonCombinations,
    knownGross,
    hasUnresolvedJackpot,
  };
}
