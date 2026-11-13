// "Nếu chơi như vậy 1 năm": play a plan's year many times with random draws and the real prize rules (lib/prizes.ts), to
// show the spread of outcomes rather than one average. Jackpot hits sample Poisson co-winners from market.sales; a Lotto 5/35
// split-day ticket keeps Khuyến khích at 10.000 đ and scales Giải Nhất..Năm so the mean matches market.splitReturn.
import { type GameCode, mulberry32, type Pick, sampleK } from './picks.ts';
import {
  DEFAULT_MARKET,
  JACKPOT_ODDS,
  type Jackpots,
  mainJackpot,
} from './planner.ts';
import { afterTax, PRIZES, settle } from './prizes.ts';

/** Tickets per year for each game; split: how many of the Lotto 5/35 ones are split-day tickets. */
export type YearPlan = Partial<Record<GameCode, { n: number; split?: number }>>;
export type YearResult = {
  tickets: number;
  spent: number;
  got: number[];
  mean: number;
  pProfit: number;
  pBig: number;
  pJackpot: number;
};

/** Standardized 1-year median retention ratio (P50 of money received ÷ money spent at 1.200 tickets/year = 1 tr/month).
 *  Contrasts steady games (Bingo18 ~57%, Max 3D ~52,5%) against high-skew games (Max 3D+ ~20%, Max 3D Pro ~19,5%). */
export const TYPICAL_1Y_MEDIAN: Record<GameCode, number> = {
  bingo18: 0.568,
  max3d: 0.525,
  max3dplus: 0.2,
  max3dpro: 0.195,
  lotto535: 0.165,
  mega645: 0.085,
  power655: 0.06,
};
export const TYPICAL_1Y_SPLIT_MEDIAN = 0.88;

const C = (n: number, k: number) => {
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
};
/** Average fixed prize of one ordinary Lotto 5/35 ticket (no jackpot), per 10.000 đ. */
export function lottoFixed(): number {
  const P = PRIZES.lotto535;
  let ev = 0;
  for (let m = 0; m <= 5; m++) {
    const p = (C(5, m) * C(30, 5 - m)) / C(35, 5),
      sp = m === 5 ? 0 : m === 4 ? P['4s'] : m === 3 ? P['3s'] : P.kk,
      no = m === 5 ? P['5'] : m === 4 ? P['4'] : m === 3 ? P['3'] : 0;
    ev += p * (sp / 12 + (no * 11) / 12);
  }
  return ev;
}
/** Expected Khuyến khích (10.000 đ, excluded from split-day bonus) per ordinary Lotto 5/35 ticket. */
function lottoKK(): number {
  let p = 0;
  for (let m = 0; m <= 2; m++) p += (C(5, m) * C(30, 5 - m)) / C(35, 5);
  return (p * PRIZES.lotto535.kk) / 12;
}

const PAD3 = Array.from({ length: 1000 }, (_, i) => String(i).padStart(3, '0'));

const PICK: Record<GameCode, Pick> = {
  power655: { nums: [1, 2, 3, 4, 5, 6] },
  mega645: { nums: [1, 2, 3, 4, 5, 6] },
  lotto535: { nums: [1, 2, 3, 4, 5], special: 1 },
  max3d: { num: '000' },
  max3dplus: { a: '000', b: '001' },
  max3dpro: { a: '000', b: '001' },
  bingo18: { bet: { type: 'one', num: 1 } },
};

/** A random draw in the stored format (any fixed pick is as good as any other against a random draw). */
function draw(
  g: GameCode,
  rnd: () => number,
  buf3d: string[],
): (number | string)[] {
  if (g === 'power655') {
    const s = sampleK(55, 7, rnd),
      i = Math.floor(rnd() * 7);
    return [...s.filter((_, j) => j !== i), s[i]];
  }
  if (g === 'mega645') return sampleK(45, 6, rnd);
  if (g === 'lotto535')
    return [...sampleK(35, 5, rnd), 1 + Math.floor(rnd() * 12)];
  if (g === 'bingo18')
    return [
      1 + Math.floor(rnd() * 6),
      1 + Math.floor(rnd() * 6),
      1 + Math.floor(rnd() * 6),
    ];
  for (let i = 0; i < 20; i++) buf3d[i] = PAD3[Math.floor(rnd() * 1000)];
  return buf3d;
}

function samplePoisson(lambda: number, rnd: () => number): number {
  if (!(lambda > 0)) return 0;
  if (lambda > 30) {
    const u1 = Math.max(1e-12, rnd()),
      u2 = rnd();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * z));
  }
  const L = Math.exp(-lambda);
  let k = 0,
    p = 1;
  do {
    k++;
    p *= rnd();
  } while (p > L);
  return k - 1;
}

function jackpotOf(
  g: GameCode,
  label: string,
  jk: Jackpots | null,
  rnd: () => number,
): number {
  if (!jk) return 0;
  const mk = jk.market ?? DEFAULT_MARKET;
  const fit = mk.sales[g as 'power655'];
  const sales = fit ? fit[0] * (mainJackpot(g, jk) ?? 0) ** fit[1] : 0;
  if (g === 'power655') {
    const j1 = jk.power655?.jackpot1 ?? 0,
      j2 = jk.power655?.jackpot2 ?? 0;
    if (label === 'Jackpot 1') {
      if (!(j1 > 0)) return 0;
      const k = samplePoisson(sales / JACKPOT_ODDS.power655.jackpot1, rnd);
      return afterTax(j1 / (1 + k));
    }
    if (label === 'Jackpot 2') {
      let pot = j2;
      if (j1 > 300_000_000_000) {
        const k1 = samplePoisson(sales / JACKPOT_ODDS.power655.jackpot1, rnd);
        if (k1 === 0) pot += j1 - 300_000_000_000;
      }
      if (!(pot > 0)) return 0;
      const k2 = samplePoisson(sales / JACKPOT_ODDS.power655.jackpot2, rnd);
      return afterTax(pot / (1 + k2));
    }
    return 0;
  }
  if (g === 'mega645' && label === 'Jackpot') {
    const pot = jk.mega645?.jackpot ?? 0;
    if (!(pot > 0)) return 0;
    const k = samplePoisson(sales / JACKPOT_ODDS.mega645.jackpot, rnd);
    return afterTax(pot / (1 + k));
  }
  if (g === 'lotto535' && label === 'Độc đắc') {
    const pot = jk.lotto535?.jackpot ?? 0;
    if (!(pot > 0)) return 0;
    const k = samplePoisson(sales / JACKPOT_ODDS.lotto535.jackpot, rnd);
    return afterTax(pot / (1 + k));
  }
  return 0;
}

export function simulateYear(
  plan: YearPlan,
  jk: Jackpots | null,
  runs = 2000,
  seed = 1,
): YearResult {
  const rnd = mulberry32(seed),
    games = Object.entries(plan).filter(([, v]) => v && v.n > 0) as [
      GameCode,
      { n: number; split?: number },
    ][];
  const tickets = games.reduce((a, [, v]) => a + v.n, 0),
    spent = tickets * 10000;
  const evFixed = lottoFixed(),
    evKK = lottoKK(),
    evG15 = evFixed - evKK;
  const targetSplit = (jk?.market ?? DEFAULT_MARKET).splitReturn * 10000;
  const splitG15K = Math.max(0, (targetSplit - evKK) / evG15);
  const buf3d = new Array<string>(20);
  const got: number[] = [];
  let big = 0;
  for (let k = 0; k < runs; k++) {
    let sum = 0,
      hasBig = false;
    for (const [g, v] of games)
      for (let i = 0; i < v.n; i++) {
        const p = settle(g, PICK[g], draw(g, rnd, buf3d)),
          split = g === 'lotto535' && i < (v.split ?? 0);
        const amt =
          p.amount == null
            ? split
              ? 0
              : jackpotOf(g, p.label, jk, rnd)
            : split
              ? p.label === 'Khuyến khích'
                ? p.amount
                : Math.round(p.amount * splitG15K)
              : p.amount;
        sum += amt;
        if (amt >= 1_000_000) hasBig = true;
      }
    got.push(sum);
    if (hasBig) big++;
  }
  got.sort((a, b) => a - b);
  const ordLotto = Math.max(
    0,
    (plan.lotto535?.n ?? 0) - (plan.lotto535?.split ?? 0),
  );
  const n = (g: GameCode) => plan[g]?.n ?? 0,
    O = JACKPOT_ODDS;
  const miss =
    (1 - 1 / O.power655.jackpot1 - 1 / O.power655.jackpot2) ** n('power655') *
    (1 - 1 / O.mega645.jackpot) ** n('mega645') *
    (1 - 1 / O.lotto535.jackpot) ** ordLotto;
  return {
    tickets,
    spent,
    got,
    mean: got.reduce((a, b) => a + b, 0) / runs,
    pProfit: got.filter((x) => x >= spent).length / runs,
    pBig: big / runs,
    pJackpot: 1 - miss,
  };
}
