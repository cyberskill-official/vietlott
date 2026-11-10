// "Nếu 2 năm qua chơi theo từng kiểu": each strategy's plan replayed month by month on the real draws, with the numbers
// the app would have picked, settled with the real prize rules (lib/prizes.ts) and, for jackpots and Lotto 5/35 split
// days, what Vietlott actually paid (the draw's prize table), after tax. No payment fee. Run weekly by scripts/backtest.ts.
import { derivePick, type GameCode, mulberry32, type Pick } from './picks.ts';
import {
  expectedReturn,
  type Jackpots,
  type Market,
  monthPlan,
  type Strategy,
  suggestPlan,
} from './planner.ts';
import { afterTax, settle } from './prizes.ts';
import { addDays, dataGameOf, vnDate } from './schedule.ts';

export type BtDraw = {
  draw_id: number;
  draw_date: string;
  draw_at: number;
  numbers: any[];
  jackpot?: number | null;
  prizes?: { tier: string; winners?: number; value?: number }[] | null;
};
/** expected: what the same tickets were expected to bring back (expectedReturn at each sale close), to tell luck from method. */
export type BtResult = {
  tickets: number;
  spent: number;
  got: number;
  expected: number;
  best: { amount: number; label: string; game: GameCode; date: string } | null;
};
export type Draws = Partial<
  Record<
    'power655' | 'mega645' | 'lotto535' | 'max3d' | 'max3dpro' | 'bingo18',
    BtDraw[]
  >
>; // each ascending by draw_at

/** Prize-table tier for a settle() label whose real payout can differ from the fixed table (crawler PAID_TIER). */
const PAID: Partial<Record<GameCode, Record<string, string>>> = {
  lotto535: {
    'Độc đắc': 'J.pot',
    'Giải Nhất': 'G.1',
    'Giải Nhì': 'G.2',
    'Giải Ba': 'G.3',
    'Giải Tư': 'G.4',
    'Giải Năm': 'G.5',
    'Khuyến khích': 'KK',
  },
  power655: { 'Jackpot 1': 'J.pot', 'Jackpot 2': 'Jpot2' },
  mega645: { Jackpot: 'J.pot' },
};

/** Split days (the 21:00 draw the day after an unwon Lotto 5/35 jackpot passed 12 tỷ), as the crawler's split_date(). */
export function splitDays(lotto: BtDraw[]): Set<string> {
  const out = new Set<string>();
  let cross: string | null = null;
  for (const d of lotto) {
    const j = d.prizes?.find((p) => p.tier === 'J.pot');
    if (!j) continue;
    const isSplitDraw =
      cross &&
      d.draw_date === addDays(cross, 1) &&
      new Date(d.draw_at).getUTCHours() === 14; // 21:00 ICT
    if (j.winners || (j.value ?? 0) <= 12_000_000_000 || isSplitDraw)
      cross = null;
    else if (cross === null) {
      cross = d.draw_date;
      out.add(addDays(cross, 1));
    }
  }
  return out;
}

/** The jackpots as they stood at a moment: each game's next draw's pot, and the split day if it is that day. */
export function jackpotsAt(
  draws: Draws,
  splits: Set<string>,
  market: Market | null,
) {
  const next = (g: keyof Draws, t: number) => {
    const list = draws[g];
    if (!list) return null;
    let lo = 0,
      hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].draw_at <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo < list.length ? (list[lo].jackpot ?? null) : null;
  };
  return (t: number): Jackpots => ({
    market,
    power655: { jackpot1: next('power655', t), jackpot2: null },
    mega645: { jackpot: next('mega645', t) },
    lotto535: {
      jackpot: next('lotto535', t),
      split_date: splits.has(vnDate(t)) ? vnDate(t) : null,
    },
  });
}

export function backtest(
  draws: Draws,
  months: [number, number][],
  strategies: Strategy[],
  budget: number,
  buyTime: string,
  market: Market | null,
  specialOnSplit: number | null,
  feePct?: number,
) {
  const splits = splitDays(draws.lotto535 ?? []),
    jk = jackpotsAt(draws, splits, market);
  const byTime = new Map<string, BtDraw>();
  for (const [g, list] of Object.entries(draws))
    for (const d of list!) byTime.set(`${g}|${d.draw_at}`, d);
  const bingo = draws.bingo18 ?? [];
  const drawFor = (g: GameCode, at: number) => {
    const dg = dataGameOf(g);
    if (dg !== 'bingo18') return byTime.get(`${dg}|${at}`);
    let lo = 0,
      hi = bingo.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (bingo[mid].draw_at < at - 180_000) lo = mid + 1;
      else hi = mid;
    } // nearest within 3 min
    return bingo[lo] && Math.abs(bingo[lo].draw_at - at) <= 180_000
      ? bingo[lo]
      : undefined;
  };
  const out = {} as Record<Strategy, BtResult>;
  const ticketCost = 10000 + Math.round((10000 * (feePct ?? 0)) / 100);
  for (const st of strategies) {
    const r: BtResult = {
      tickets: 0,
      spent: 0,
      got: 0,
      expected: 0,
      best: null,
    };
    for (const [y, m] of months) {
      const plan = monthPlan(
        y,
        m,
        { budget, buyTime, plan: suggestPlan(st, budget), feePct },
        jk,
        feePct,
      );
      for (const [g, G] of Object.entries(plan.games) as [
        GameCode,
        NonNullable<(typeof plan.games)[GameCode]>,
      ][])
        for (const sl of G.slots) {
          if (sl.released) continue;
          const d = drawFor(g, sl.drawAt);
          if (!d) continue; // a draw missing from the data is left out, not counted as a loss
          const pick = derivePick(g, sl.key, {
            salt: 'VF-BACKTEST',
            avoidPopular: true,
            hotUnit: null,
            special: sl.split ? specialOnSplit : null,
          });
          const p = settle(g, pick, d.numbers, 10000);
          const tier = PAID[g]?.[p.label],
            paidRow =
              tier &&
              (p.amount == null ||
                (g === 'lotto535' && splits.has(d.draw_date)))
                ? d.prizes?.find((x) => x.tier === tier && x.winners)
                : null;
          const won = afterTax(paidRow?.value ?? p.amount ?? 0, true);
          r.tickets++;
          r.spent += ticketCost;
          r.got += won;
          r.expected += Math.round(
            10000 * expectedReturn(g, jk(sl.closeAt), sl.split),
          );
          if (won > (r.best?.amount ?? 0))
            r.best = {
              amount: won,
              label: p.label,
              game: g,
              date: d.draw_date,
            };
        }
    }
    out[st] = r;
  }
  return { splitDays: splits.size, results: out };
}

/** "Bộ số ruột" (Dò vé → "Dò với mọi kỳ"): one ticket bought on every draw given, against `others` random picks bought on
 *  the same draws, so the player sees their favourite numbers did no better than any numbers. Jackpots pay what the
 *  draw's prize table says, after tax. */
export function historyCheck(
  g: GameCode,
  pick: Pick,
  draws: BtDraw[],
  others = 20,
  seed = 1,
) {
  const one = (p: Pick) => {
    let got = 0;
    const won: Record<string, number> = {};
    let best: { amount: number; label: string; draw: BtDraw } | null = null;
    for (const d of draws) {
      const pz = settle(g, p, d.numbers);
      if (pz.amount === 0) continue;
      const tier = PAID[g]?.[pz.label],
        amount = afterTax(
          pz.amount ??
            (tier ? (d.prizes?.find((x) => x.tier === tier)?.value ?? 0) : 0),
          true,
        );
      got += amount;
      won[pz.label] = (won[pz.label] ?? 0) + 1;
      if (amount > (best?.amount ?? 0))
        best = { amount, label: pz.label, draw: d };
    }
    return { got, won, best };
  };
  const rnd = mulberry32(seed);
  const rand = Array.from(
    { length: others },
    () =>
      one(
        derivePick(g, String(rnd()), {
          salt: 'VF-RUOT',
          avoidPopular: false,
          hotUnit: null,
        }),
      ).got,
  ).sort((a, b) => a - b);
  return {
    n: draws.length,
    spent: draws.length * 10000,
    ...one(pick),
    others: {
      min: rand[0] ?? 0,
      max: rand[rand.length - 1] ?? 0,
      mean: rand.reduce((a, b) => a + b, 0) / (rand.length || 1),
    },
  };
}
