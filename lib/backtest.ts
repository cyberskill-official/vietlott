// "Nếu 2 năm qua chơi theo từng kiểu": each strategy's plan replayed month by month on the real draws, with causal
// pre-month market/special calibration, settled with the real prize rules (lib/prizes.ts) and what Vietlott actually paid
// (the draw's prize table) after date-appropriate PIT tax, across 200 deterministic salts to report median and [P5, P95].
import { evalMarket, type PrizeDraw } from './methods.ts';
import {
  derivePick,
  type GameCode,
  mulberry32,
  type Pick,
  type SpecialCrowd,
} from './picks.ts';
import {
  expectedReturn,
  type Jackpots,
  type Market,
  monthPlan,
  type Strategy,
  suggestPlan,
} from './planner.ts';
import { afterTax, settle } from './prizes.ts';
import { addDays, dataGameOf, pad, vnDate, vnParts } from './schedule.ts';

export type BtDraw = {
  draw_id: number;
  draw_date: string;
  draw_at: number;
  numbers: (number | string)[];
  jackpot?: number | null;
  prizes?: { tier: string; winners?: number; value?: number }[] | null;
};
/** expected: what the same tickets were expected to bring back (expectedReturn at each sale close), to tell luck from method.
 *  median / p5 / p95 / mean: empirical payout distribution across `salts` independent deterministic user salts. */
export type BtResult = {
  tickets: number;
  spent: number;
  got: number;
  median: number;
  p5: number;
  p95: number;
  mean: number;
  salts: number;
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

/** Causal per-month market & special-number calibration using strictly draws before YYYY-MM-01 (zero look-ahead leakage). */
export function causalMarketAt(
  draws: Draws,
  fallbackMarket: Market | null = null,
  fallbackSpecial: number | null = null,
) {
  const cache = new Map<
    string,
    {
      market: Market | null;
      special: number | null;
      specials: SpecialCrowd[] | null;
    }
  >();
  const toMarketDraws = (list: BtDraw[] | undefined, cutoffDate: string) => {
    if (!list?.length) return [] as PrizeDraw[];
    const out: PrizeDraw[] = [];
    for (const d of list) {
      if (d.draw_date >= cutoffDate) break;
      if (!d.prizes?.length) continue;
      const vp = vnParts(d.draw_at);
      out.push({
        id: d.draw_id,
        date: d.draw_date,
        time: `${pad(vp.h)}:${pad(vp.mi)}:00`,
        res: d.numbers,
        prizes: d.prizes as PrizeDraw['prizes'],
      });
    }
    return out.slice(-600);
  };
  const forMonth = (ym: string) => {
    const hit = cache.get(ym);
    if (hit) return hit;
    const cutoff = `${ym}-01`;
    const p655 = toMarketDraws(draws.power655, cutoff);
    const m645 = toMarketDraws(draws.mega645, cutoff);
    const l535 = toMarketDraws(draws.lotto535, cutoff);
    if (!p655.length && !m645.length && !l535.length) {
      const empty = {
        market: fallbackMarket,
        special: fallbackSpecial,
        specials: null,
      };
      cache.set(ym, empty);
      return empty;
    }
    const ev = evalMarket({ power655: p655, mega645: m645, lotto535: l535 });
    const hasFit =
      Object.keys(ev.market.sales).length > 0 || (ev.market.splitN ?? 0) > 0;
    const res = {
      market: hasFit ? ev.market : fallbackMarket,
      special: ev.special?.special ?? fallbackSpecial,
      specials: ev.specials.length > 0 ? ev.specials : null,
    };
    cache.set(ym, res);
    return res;
  };
  return {
    forMonth,
    marketAt: (ms: number): Market | null => {
      const vp = vnParts(ms);
      return forMonth(`${vp.y}-${pad(vp.m)}`).market;
    },
  };
}

/** The jackpots as they stood at a moment: each game's next draw's pot (including Power Jackpot 2), and the split day if it is that day. */
export function jackpotsAt(
  draws: Draws,
  splits: Set<string>,
  market: Market | ((ms: number) => Market | null) | null,
) {
  const nextDraw = (g: keyof Draws, t: number): BtDraw | null => {
    const list = draws[g];
    if (!list) return null;
    let lo = 0,
      hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].draw_at <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo < list.length ? list[lo] : null;
  };
  return (t: number): Jackpots => {
    const pw = nextDraw('power655', t);
    const mg = nextDraw('mega645', t);
    const lt = nextDraw('lotto535', t);
    const jp2 = pw?.prizes?.find((p) => p.tier === 'Jpot2')?.value ?? null;
    return {
      market: typeof market === 'function' ? market(t) : market,
      power655: {
        jackpot1: pw ? (pw.jackpot ?? null) : null,
        jackpot2: pw ? jp2 : null,
      },
      mega645: { jackpot: mg ? (mg.jackpot ?? null) : null },
      lotto535: {
        jackpot: lt ? (lt.jackpot ?? null) : null,
        split_date: splits.has(vnDate(t)) ? vnDate(t) : null,
      },
    };
  };
}

function quantileSorted(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos),
    hi = Math.ceil(pos);
  return lo === hi
    ? sorted[lo]
    : Math.round(sorted[lo] * (hi - pos) + sorted[hi] * (pos - lo));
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
  opts?: { causal?: boolean; salts?: number },
) {
  const useCausal = opts?.causal ?? market == null;
  const numSalts = Math.max(1, opts?.salts ?? 200);
  const splits = splitDays(draws.lotto535 ?? []);
  const causal = useCausal
    ? causalMarketAt(draws, market, specialOnSplit)
    : null;
  const jk = jackpotsAt(draws, splits, causal ? causal.marketAt : market);
  const byTime = new Map<string, BtDraw>();
  for (const [g, list] of Object.entries(draws))
    for (const d of list ?? []) byTime.set(`${g}|${d.draw_at}`, d);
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

  type ResolvedTicket = {
    g: GameCode;
    key: string;
    d: BtDraw;
    isSplit: boolean;
    special: number | null;
    specials: SpecialCrowd[] | null;
    splitCount: number;
  };

  const settleTicket = (t: ResolvedTicket, salt: string) => {
    const pick = derivePick(t.g, t.key, {
      salt,
      avoidPopular: true,
      hotUnit: null,
      special: t.isSplit ? t.special : null,
      specials: t.isSplit ? t.specials : null,
      splitCount: t.isSplit ? t.splitCount : 0,
    });
    const p = settle(t.g, pick, t.d.numbers, 10000);
    const tier = PAID[t.g]?.[p.label],
      paidRow =
        tier &&
        (p.amount == null || (t.g === 'lotto535' && splits.has(t.d.draw_date)))
          ? t.d.prizes?.find((x) => x.tier === tier && x.winners)
          : null;
    const won = afterTax(paidRow?.value ?? p.amount ?? 0, true, t.d.draw_date);
    return { won, label: p.label };
  };

  for (const st of strategies) {
    const resolved: ResolvedTicket[] = [];
    let expected = 0;
    for (const [y, m] of months) {
      const ym = `${y}-${pad(m)}`;
      const stPlan = suggestPlan(st, budget);
      const splitCount = stPlan.lotto535?.splitTickets ?? 10;
      const cm = causal ? causal.forMonth(ym) : null;
      const spNum = cm ? cm.special : specialOnSplit;
      const spList = cm ? cm.specials : null;
      const plan = monthPlan(
        y,
        m,
        { budget, buyTime, plan: stPlan, feePct },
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
          expected += Math.round(
            10000 * expectedReturn(g, jk(sl.closeAt), sl.split),
          );
          resolved.push({
            g,
            key: sl.key,
            d,
            isSplit: !!sl.split,
            special: spNum,
            specials: spList,
            splitCount,
          });
        }
    }

    let gotRef = 0;
    let best: BtResult['best'] = null;
    for (const t of resolved) {
      const { won, label } = settleTicket(t, 'VF-BACKTEST');
      gotRef += won;
      if (won > (best?.amount ?? 0)) {
        best = {
          amount: won,
          label,
          game: t.g,
          date: t.d.draw_date,
        };
      }
    }

    const saltTotals: number[] = [gotRef];
    for (let s = 1; s < numSalts; s++) {
      const salt = `VF-BT-${s}`;
      let total = 0;
      for (const t of resolved) total += settleTicket(t, salt).won;
      saltTotals.push(total);
    }
    saltTotals.sort((a, b) => a - b);
    const mean = Math.round(
      saltTotals.reduce((a, b) => a + b, 0) / saltTotals.length,
    );

    out[st] = {
      tickets: resolved.length,
      spent: resolved.length * ticketCost,
      got: gotRef,
      median: quantileSorted(saltTotals, 0.5),
      p5: quantileSorted(saltTotals, 0.05),
      p95: quantileSorted(saltTotals, 0.95),
      mean,
      salts: numSalts,
      expected,
      best,
    };
  }
  return { splitDays: splits.size, salts: numSalts, results: out };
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
          d.draw_date,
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
