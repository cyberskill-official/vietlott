// "Nếu chơi như vậy 1 năm": play a plan's year many times with random draws and the real prize rules (lib/prizes.ts), to
// show the spread of outcomes rather than one average. Jackpots pay the given jackpot after tax (no sharing); a Lotto 5/35
// split-day ticket's fixed prizes are scaled so its average matches the realised split-day return (market.splitReturn).
import { mulberry32, sampleK, type GameCode, type Pick } from './picks.ts';
import { DEFAULT_MARKET, JACKPOT_ODDS, type Jackpots } from './planner.ts';
import { PRIZES, settle } from './prizes.ts';

/** Tickets per year for each game; split: how many of the Lotto 5/35 ones are split-day tickets. */
export type YearPlan = Partial<Record<GameCode, { n: number; split?: number }>>;
export type YearResult = { tickets: number; spent: number; got: number[]; mean: number; pProfit: number; pBig: number; pJackpot: number };

const afterTax = (v: number) => (v <= 20_000_000 ? v : v - 0.1 * (v - 20_000_000));
const C = (n: number, k: number) => { let r = 1; for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1); return r; };
/** Average fixed prize of one ordinary Lotto 5/35 ticket (no jackpot), per 10.000 đ: what split-day tickets are scaled from. */
export function lottoFixed(): number {
  const P = PRIZES.lotto535; let ev = 0;
  for (let m = 0; m <= 5; m++) {
    const p = (C(5, m) * C(30, 5 - m)) / C(35, 5), sp = m === 5 ? 0 : m === 4 ? P['4s'] : m === 3 ? P['3s'] : P.kk, no = m === 5 ? P['5'] : m === 4 ? P['4'] : m === 3 ? P['3'] : 0;
    ev += p * (sp / 12 + (no * 11) / 12);
  }
  return ev;
}

const PICK: Record<GameCode, Pick> = {
  power655: { nums: [1, 2, 3, 4, 5, 6] }, mega645: { nums: [1, 2, 3, 4, 5, 6] }, lotto535: { nums: [1, 2, 3, 4, 5], special: 1 },
  max3d: { num: '000' }, max3dplus: { a: '000', b: '001' }, max3dpro: { a: '000', b: '001' }, bingo18: { bet: { type: 'one', num: 1 } },
};
/** A random draw in the stored format (any fixed pick is as good as any other against a random draw). */
function draw(g: GameCode, rnd: () => number): any[] {
  if (g === 'power655') { const s = sampleK(55, 7, rnd), i = Math.floor(rnd() * 7); return [...s.filter((_, j) => j !== i), s[i]]; }
  if (g === 'mega645') return sampleK(45, 6, rnd);
  if (g === 'lotto535') return [...sampleK(35, 5, rnd), 1 + Math.floor(rnd() * 12)];
  if (g === 'bingo18') return [0, 0, 0].map(() => 1 + Math.floor(rnd() * 6));
  return Array.from({ length: 20 }, () => String(Math.floor(rnd() * 1000)).padStart(3, '0'));
}
function jackpotOf(label: string, jk: Jackpots | null): number {
  const v = label === 'Jackpot 1' ? jk?.power655?.jackpot1 : label === 'Jackpot 2' ? jk?.power655?.jackpot2 : label === 'Jackpot' ? jk?.mega645?.jackpot : label === 'Độc đắc' ? jk?.lotto535?.jackpot : null;
  return v ? afterTax(v) : 0;
}

export function simulateYear(plan: YearPlan, jk: Jackpots | null, runs = 400, seed = 1): YearResult {
  const rnd = mulberry32(seed), games = Object.entries(plan).filter(([, v]) => v && v.n > 0) as [GameCode, { n: number; split?: number }][];
  const tickets = games.reduce((a, [, v]) => a + v.n, 0), spent = tickets * 10000;
  const splitK = ((jk?.market ?? DEFAULT_MARKET).splitReturn * 10000) / lottoFixed();
  const got: number[] = []; let big = 0;
  for (let k = 0; k < runs; k++) {
    let sum = 0, hasBig = false;
    for (const [g, v] of games) for (let i = 0; i < v.n; i++) {
      const p = settle(g, PICK[g], draw(g, rnd)), split = g === 'lotto535' && i < (v.split ?? 0);
      const amt = p.amount == null ? jackpotOf(p.label, jk) : split ? p.amount * splitK : p.amount;
      sum += amt; if (amt >= 1_000_000) hasBig = true;
    }
    got.push(sum); if (hasBig) big++;
  }
  got.sort((a, b) => a - b);
  const n = (g: GameCode) => plan[g]?.n ?? 0, O = JACKPOT_ODDS;
  const miss = (1 - 1 / O.power655.jackpot1 - 1 / O.power655.jackpot2) ** n('power655') * (1 - 1 / O.mega645.jackpot) ** n('mega645') * (1 - 1 / O.lotto535.jackpot) ** n('lotto535');
  return { tickets, spent, got, mean: got.reduce((a, b) => a + b, 0) / runs, pProfit: got.filter((x) => x >= spent).length / runs, pBig: big / runs, pJackpot: 1 - miss };
}
