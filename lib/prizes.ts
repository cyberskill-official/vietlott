// Prize rules, ported from the crawler's settle() / settle_bingo() (crawler/crawl.py), which settles real tickets.
// lib.test.ts checks this port against vectors the Python produced (lib/prize_vectors.json), so the two never drift.
import type { GameCode, Pick } from './picks.ts';

/** Vietnamese Personal Income Tax Law 109/2025/QH15: prizes > 20,000,000 VND taxed at 10% on excess */
export const TAX_FREE_THRESHOLD = 20_000_000;
export const PIT_RATE = 0.1;

/** Net payout after personal income tax deduction (10% on the part above 20 million VND).
 *  When round is true, rounds the after-tax amount to the nearest integer VND. */
export function afterTax(amount: number, round?: boolean): number {
  if (amount <= TAX_FREE_THRESHOLD) return amount;
  const net = amount - PIT_RATE * (amount - TAX_FREE_THRESHOLD);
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
  r: any[],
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
  const p = base(game, pick, r);
  return {
    label: p.label,
    amount:
      p.amount == null || !p.amount
        ? p.amount
        : Math.floor((p.amount * stake) / 10000),
  };
}

function base(game: GameCode, pick: Pick, r: any[]): Prize {
  if ((game === 'power655' || game === 'mega645') && 'nums' in pick) {
    const main = r.slice(0, 6),
      m = pick.nums.filter((x) => main.includes(x)).length;
    if (game === 'power655' && m === 6)
      return { label: 'Jackpot 1', amount: null };
    if (game === 'power655' && m === 5 && pick.nums.includes(r[6]))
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
    for (const [g, label, amount] of [
      [DB, 'Giải Đặc biệt', P.DB],
      [G1, 'Giải Nhất', P.G1],
      [G2, 'Giải Nhì', P.G2],
      [G3, 'Giải Ba', P.G3],
    ] as const)
      if (g.includes(pick.num)) return { label, amount };
    return { label: 'Không trúng', amount: 0 };
  }
  if ((game === 'max3dplus' || game === 'max3dpro') && 'a' in pick) {
    const { a, b } = pick,
      P = game === 'max3dpro' ? PRIZES.max3dpro : PRIZES.max3dplus;
    const both = (g: string[]) =>
      g.includes(a) &&
      g.includes(b) &&
      (a !== b || g.filter((x) => x === a).length >= 2);
    if (game === 'max3dpro') {
      if (a === DB[0] && b === DB[1])
        return { label: 'Giải Đặc biệt', amount: P.DB };
      if (a === DB[1] && b === DB[0])
        return { label: 'Giải Phụ Đặc biệt', amount: PRIZES.max3dpro.PDB };
    } else if (both(DB)) return { label: 'Giải Đặc biệt', amount: P.DB };
    for (const [g, label, amount] of [
      [G1, 'Giải Nhất', P.G1],
      [G2, 'Giải Nhì', P.G2],
      [G3, 'Giải Ba', P.G3],
    ] as const)
      if (both(g)) return { label, amount };
    if (both([...DB, ...G1, ...G2, ...G3]))
      return { label: 'Giải Tư', amount: P.G4 };
    let amount = 0;
    for (const x of [a, b])
      amount += DB.includes(x)
        ? P.G5
        : [...G1, ...G2, ...G3].includes(x)
          ? P.G6
          : 0;
    return { label: amount ? 'Giải Năm/Sáu' : 'Không trúng', amount };
  }
  return { label: 'Không trúng', amount: 0 };
}
