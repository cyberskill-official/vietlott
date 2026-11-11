// node --test lib/*.test.ts   (Node ≥ 22.18 runs .ts directly)

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import {
  bingoNum,
  derivePick,
  lotto535Pick,
  lottoPick,
  pick3d,
  seedOf,
  sha256u32,
} from './picks.ts';
import {
  breakEven,
  DEFAULT_PLAN,
  expectedReturn,
  monthPlan,
  nextPlanned,
  splitFor,
  suggestCustomPlan,
} from './planner.ts';
import {
  bingoIdToTime,
  bingoSlotAt,
  bingoSlotById,
  bingoSlotFor,
  expectedIdForSlot,
  msFromVN,
} from './schedule.ts';

const V = JSON.parse(
  readFileSync(
    new URL('../reference/test_vectors.json', import.meta.url),
    'utf8',
  ),
);
const ref = createRequire(import.meta.url)('../reference/picks_reference.js');
const S = 'VF-2026';

test('test_vectors.json', () => {
  assert.equal(seedOf(S, 'power655', '2026-11-07', 0), V.seed);
  assert.deepEqual(lottoPick(S, 'power655', '2026-11-07'), V.power655);
  assert.deepEqual(lottoPick(S, 'mega645', '2026-11-08'), V.mega645);
  assert.deepEqual(lotto535Pick(S, '2026-11-09T21'), V.lotto535);
  assert.equal(pick3d(S, 'max3d', '2026-11-09'), V.max3d_nosig);
  assert.deepEqual(pick3d(S, 'max3dpro', '2026-11-10'), ['150', '317']);
  assert.deepEqual(pick3d(S, 'max3dplus', '2026-11-09'), ['056', '987']);
  assert.equal(bingoNum(S, '195219'), V.bingo);
  assert.deepEqual(
    derivePick('max3dpro', '2026-11-10', { salt: S, avoidPopular: true }),
    { a: '150', b: '317' },
  );
});

test('bit-exact with reference JS on 2000 keys, sha256 matches node:crypto', () => {
  for (let i = 0; i < 2000; i++) {
    const key = `2027-${String(1 + (i % 12)).padStart(2, '0')}-${i}ñ`;
    assert.equal(
      sha256u32(key),
      createHash('sha256').update(key).digest().readUInt32BE(0),
    );
    assert.deepEqual(
      lottoPick(S, 'power655', key),
      ref.lottoPick(S, 'power655', key, 55),
    );
    assert.deepEqual(
      lottoPick(S, 'mega645', key, false),
      ref.lottoPick(S, 'mega645', key, 45, false),
    );
    assert.deepEqual(lotto535Pick(S, key), ref.lotto535Pick(S, key));
    assert.deepEqual(
      pick3d(S, 'max3dpro', key),
      ref.pick3d(S, 'max3dpro', key, null, true),
    );
    assert.equal(bingoNum(S, key), ref.bingoNum(S, key));
  }
});

test('schedule: expected ids and Bingo18 mapping', async () => {
  assert.equal(
    expectedIdForSlot('power655', '2026-11-10', 0, {
      id: 1421,
      date: '2026-11-07',
    }),
    1422,
  );
  assert.equal(
    expectedIdForSlot('lotto535', '2026-11-08', 0, {
      id: 994,
      date: '2026-11-07',
    }),
    995,
  );
  assert.equal(
    expectedIdForSlot('lotto535', '2026-11-08', 1, {
      id: 994,
      date: '2026-11-07',
    }),
    996,
  );
  assert.equal(
    expectedIdForSlot('max3dplus', '2026-11-09', 0, {
      id: 1155,
      date: '2026-11-06',
    }),
    1156,
  );
  assert.equal(
    expectedIdForSlot('power655', '2026-11-07', 0, {
      id: 1421,
      date: '2026-11-07',
    }),
    1421,
  ); // the last known draw itself
  assert.equal(
    expectedIdForSlot('power655', '2026-11-03', 0, {
      id: 1421,
      date: '2026-11-07',
    }),
    1419,
  ); // past "không chơi" slot: count back
  assert.equal(
    expectedIdForSlot('lotto535', '2026-11-07', 0, {
      id: 994,
      date: '2026-11-07',
    }),
    993,
  );
  assert.equal(bingoIdToTime(194944), msFromVN('2026-11-07', 6, 6));
  assert.equal(bingoIdToTime(195384), msFromVN('2026-11-09', 18, 18)); // MoMo sold #195384 until ≈18:17
  const b = bingoSlotFor('2026-11-08', '17:30');
  assert.equal(b.drawAt, msFromVN('2026-11-08', 17, 36));
  assert.equal(b.key, String(194944 + 159 + 115));
  // A break (Tết 06–09/02/2027): ids run on, so the crawler's anchor moves only the days from 10/02 on.
  const { setBingoRefs } = await import('./schedule.ts');
  const formula = 194944 + 159 * 95,
    anchored = formula - 4 * 159; // 10/02 is day 95 after 07/11; 4 days without draws
  try {
    setBingoRefs([
      { date: '2026-11-09', firstId: 195262 },
      { date: '2027-02-10', firstId: anchored },
    ]);
    assert.equal(
      bingoSlotFor('2027-02-10', '17:30').key,
      String(anchored + 115),
    );
    assert.equal(
      bingoSlotFor('2027-02-05', '17:30').key,
      String(194944 + 159 * 90 + 115),
    ); // before the break: unchanged
    assert.equal(
      bingoSlotFor('2026-11-08', '17:30').key,
      String(194944 + 159 + 115),
    );
    assert.equal(bingoIdToTime(anchored), msFromVN('2027-02-10', 6, 6));
  } finally {
    setBingoRefs([]);
  }
});

test('planner: default 1,000,000 đ in Nov 2026 = 100 tickets', () => {
  const p = monthPlan(2026, 11, {
    budget: 1_000_000,
    buyTime: '17:30',
    plan: DEFAULT_PLAN,
  });
  const n = Object.fromEntries(
    Object.entries(p.games).map(([g, v]) => [g, [v!.n, v!.eligible]]),
  );
  assert.deepEqual(n, {
    bingo18: [30, 30],
    max3d: [13, 13],
    max3dpro: [12, 12],
    power655: [12, 12],
    mega645: [13, 13],
    lotto535: [20, 30],
  });
  assert.equal(p.total, 100);
  assert.ok(Math.abs(p.loss - 623_000) < 1000, `loss ${p.loss}`);
  assert.ok(p.games.lotto535!.slots.every((s) => s.key.endsWith('T21'))); // 13:00 closes 12:30, before the 17:30 session
  const next = nextPlanned('power655', msFromVN('2026-11-08', 10, 0), {
    budget: 1_000_000,
    buyTime: '17:30',
    plan: DEFAULT_PLAN,
  });
  assert.equal(next?.key, '2026-11-10');

  // Reserving 3% MoMo fee margin (10,300 đ/ticket): Math.floor(1,000,000 / 10,300) = 97 tickets
  const pFee = monthPlan(2026, 11, {
    budget: 1_000_000,
    buyTime: '17:30',
    plan: DEFAULT_PLAN,
    feePct: 3,
  });
  assert.equal(pFee.total, 97);
  const nFee = Object.fromEntries(
    Object.entries(pFee.games).map(([g, v]) => [g, [v!.n, v!.eligible]]),
  );
  assert.deepEqual(nFee, {
    bingo18: [30, 30],
    max3d: [13, 13],
    max3dpro: [12, 12],
    power655: [12, 12],
    mega645: [13, 13],
    lotto535: [17, 30],
  });
  const pFeeArg = monthPlan(
    2026,
    11,
    { budget: 1_000_000, buyTime: '17:30', plan: DEFAULT_PLAN },
    undefined,
    3,
  );
  assert.equal(pFeeArg.total, 97);
});

test('methods: units-digit active signal remains null, signalOf returns null, preserving backtest table', async () => {
  const { evalMax3dFamily, signalOf } = await import('./methods.ts');
  const { mulberry32 } = await import('./picks.ts');
  const make = (n: number, seed: number, bias: number) => {
    const r = mulberry32(seed);
    return Array.from({ length: n }, (_, i) => ({
      id: i + 1,
      res: Array.from({ length: 20 }, () => {
        const u = r() < bias ? 6 : Math.floor(r() * 10);
        return `${Math.floor(r() * 10)}${Math.floor(r() * 10)}${u}`;
      }),
    }));
  };
  const fairFam = evalMax3dFamily({
    max3d: make(800, 1, 0),
    max3dpro: make(800, 2, 0),
  });
  assert.equal(fairFam.max3d.active, null);
  assert.equal(fairFam.max3dpro.active, null);
  assert.deepEqual(signalOf(fairFam), { max3d: null, max3dpro: null });

  const biasedFam = evalMax3dFamily({
    max3d: make(800, 3, 0.03),
    max3dpro: make(800, 4, 0.03),
  });
  // Table backtest preserves statistical evaluation for research transparency
  const hotRow = biasedFam.max3d.table.find((x) => x.key === 'units_hot');
  assert.equal(hotRow?.pass, true);
  // But active remains null and signalOf returns null for Max 3D products
  assert.equal(biasedFam.max3d.active, null);
  assert.equal(biasedFam.max3dpro.active, null);
  assert.deepEqual(signalOf(biasedFam), { max3d: null, max3dpro: null });

  // Faded bias still assigns active: null and signalOf returns null
  const faded = (seed: number) =>
    [...make(650, seed, 0.03), ...make(150, seed + 10, 0)].map((d, i) => ({
      ...d,
      id: i + 1,
    }));
  const fFam = evalMax3dFamily({ max3d: faded(5), max3dpro: faded(6) });
  assert.equal(fFam.max3d.active, null);
  assert.equal(fFam.max3dpro.active, null);
  assert.deepEqual(signalOf(fFam), { max3d: null, max3dpro: null });
});

test('settings history: a change in December never re-plans November', async () => {
  const { settingsFor, plannedSlots } = await import('./planner.ts');
  const nov = { budget: 1_000_000, buyTime: '17:30', plan: DEFAULT_PLAN };
  const dec = { ...nov, budget: 200_000 };
  const hist = [
    { effective_from: '2026-11-01', settings: nov },
    { effective_from: '2026-12-03', settings: dec },
  ];
  assert.equal(settingsFor(hist, 2026, 11, dec).budget, 1_000_000);
  assert.equal(settingsFor(hist, 2026, 12, nov).budget, 200_000);
  assert.equal(settingsFor(hist, 2026, 10, dec).budget, 1_000_000); // before the first entry: earliest one
  const slots = plannedSlots('power655', '2026-11-01', '2026-12-31', (y, m) =>
    settingsFor(hist, y, m, dec),
  );
  assert.equal(slots.filter((s) => s.date < '2026-12-01').length, 12); // November keeps its 12 Power tickets
});

test('expected return: after tax, jackpot sharing, split days', async () => {
  const { expectedReturn, returnFloor } = await import('./planner.ts');
  const near = (a: number, b: number, tol = 0.01) =>
    assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);
  near(expectedReturn('power655', null), 0.1345, 1e-9);
  near(expectedReturn('max3d', { lotto535: { jackpot: 6e9 } }), 0.546, 1e-9);
  // Mega: 10% tax above 20 tr, and the share kept when ~1.2M (40 tỷ) / ~1.8M (80 tỷ) tickets compete for it
  near(expectedReturn('mega645', { mega645: { jackpot: 40e9 } }), 0.548);
  near(expectedReturn('mega645', { mega645: { jackpot: 80e9 } }), 0.93);
  assert.ok(
    expectedReturn('mega645', { mega645: { jackpot: 80e9 } }) <
      0.137 + 80e9 / 8_145_060 / 10000 - 0.1,
    'below the gross figure',
  );
  near(
    expectedReturn('power655', { power655: { jackpot1: 45e9, jackpot2: 3e9 } }),
    0.1345 + (0.9 * 45e9 * 0.95 + 0.9 * 3e9 * 6 * 0.9) / 28_989_675 / 10000,
    0.02,
  );
  near(expectedReturn('max3dpro', null), 0.551, 1e-9);
  near(expectedReturn('lotto535', null, true), 1.0, 1e-9);
  near(
    expectedReturn(
      'lotto535',
      { market: { sales: {}, splitReturn: 0.9 } },
      true,
    ),
    0.9,
    1e-9,
  );
  near(
    returnFloor({ budget: 1, buyTime: '17:30', plan: DEFAULT_PLAN }, null),
    0.5694,
    1e-9,
  ); // Bingo18 "1 số"
  near(
    returnFloor({ budget: 1, buyTime: '17:30', plan: DEFAULT_PLAN }, null),
    0.5694,
    1e-9,
  );
  assert.equal(
    returnFloor(
      { budget: 1, buyTime: '17:30', plan: { power655: { on: true } } },
      null,
    ),
    0,
  );
});

test('return rule: jackpot draws below the best fixed-prize return are released', () => {
  const s = { budget: 1_000_000, buyTime: '17:30', plan: DEFAULT_PLAN };
  const low = {
    power655: { jackpot1: 30e9, jackpot2: 3e9 },
    mega645: { jackpot: 20e9 },
    lotto535: { jackpot: 7e9, split_next: false },
  };
  const megaHigh = { ...low, mega645: { jackpot: 60e9 } };
  assert.equal(monthPlan(2026, 11, s).total, 100); // no jackpot data: the base plan
  const p = monthPlan(2026, 11, s, low);
  assert.equal(p.total, 55);
  assert.equal(p.games.power655!.n, 0);
  assert.equal(p.games.power655!.released, 12); // only fixed-prize tickets
  assert.equal(
    monthPlan(2026, 11, s, { ...low, mega645: { jackpot: null } }).games
      .mega645!.n,
    13,
  ); // unknown jackpot: play
  const q = monthPlan(2026, 11, s, megaHigh);
  assert.equal(q.games.mega645!.n, 13);
  assert.equal(q.total, 68);
  assert.ok(
    q.loss < p.loss + 13 * 10000 * (1 - 0.6),
    'a good Mega draw costs less than its price in expectation',
  );
  // Time-dependent: Mega is good only from 15/11; earlier decisions stay as they were.
  const jk = (ms: number) => (ms < msFromVN('2026-11-15') ? low : megaHigh);
  const r = monthPlan(2026, 11, s, jk);
  assert.deepEqual(
    r.games.mega645!.slots.filter((x) => x.released).map((x) => x.date),
    [
      '2026-11-01',
      '2026-11-04',
      '2026-11-06',
      '2026-11-08',
      '2026-11-11',
      '2026-11-13',
    ],
  );
  assert.equal(r.games.mega645!.n, 7);
  // Small budget: a good Mega draw displaces the lowest-return later ticket (Bingo18), never a past one.
  const t = monthPlan(2026, 11, { ...s, budget: 300_000 }, megaHigh);
  assert.equal(t.total, 30);
  assert.ok(t.games.mega645!.n > 0);
  assert.ok(t.games.bingo18!.n < 30);
});

test('split draw: splitTickets on the shared-out draw, paid from released budget; least-picked special number', async () => {
  const { derivePick } = await import('./picks.ts');
  const low = {
    power655: { jackpot1: 30e9, jackpot2: 3e9 },
    mega645: { jackpot: 20e9 },
  };
  const jk = (ms: number) => ({
    ...low,
    lotto535: {
      jackpot: 13e9,
      split_next: msFromVN('2026-11-09') <= ms && ms < msFromVN('2026-11-10'),
    },
  });
  const s = {
    budget: 1_000_000,
    buyTime: '17:30',
    plan: {
      ...DEFAULT_PLAN,
      lotto535: { on: true, target: null, splitTickets: 10 },
    },
  };
  const p = monthPlan(2026, 11, s, jk),
    p2 = monthPlan(2026, 11, s, jk);
  const split = p.games.lotto535!.slots.filter((x) => x.split && !x.released);
  assert.deepEqual(
    split.map((x) => x.key),
    [
      '2026-11-09T21',
      ...[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `2026-11-09T21#${n}`),
    ],
  );
  assert.equal(p.total, 65);
  assert.equal(p.games.lotto535!.n, 10);
  assert.deepEqual(p, p2); // 55 fixed + 10 split, normal Lotto released
  const picks = split.map((x) =>
    derivePick('lotto535', x.key, {
      salt: S,
      avoidPopular: true,
      hotUnit: null,
      special: 1,
    }),
  );
  assert.equal(new Set(picks.map((x) => JSON.stringify(x))).size, picks.length);
  assert.ok(picks.every((x) => 'special' in x && x.special === 1));
  assert.deepEqual(
    (picks[0] as { nums: number[] }).nums,
    lotto535Pick(S, split[0].key).nums,
  ); // the five numbers do not change
  // split_date (crawler): exactly that day's 21:00 draw, even when the jackpot passed 12 tỷ at 13:00 the day before
  const sd = () => ({
    ...low,
    lotto535: { jackpot: 15e9, split_next: true, split_date: '2026-11-12' },
  });
  assert.deepEqual(
    [
      ...new Set(
        monthPlan(2026, 11, s, sd)
          .games.lotto535!.slots.filter((x) => x.split)
          .map((x) => x.key.split('#')[0]),
      ),
    ],
    ['2026-11-12T21'],
  );
  // split_next from a crawl applies to the first 21:00 draw after that crawl only
  const at = () => ({
    ...low,
    at: msFromVN('2026-11-08', 21, 47),
    lotto535: { jackpot: 13e9, split_next: true },
  });
  assert.deepEqual(
    monthPlan(2026, 11, s, at)
      .games.lotto535!.slots.filter((x) => x.split)
      .map((x) => x.date),
    Array(10).fill('2026-11-09'),
  );
});

test('market: sales fit, split-day return and least-picked special number from prize tables', async () => {
  const { evalMarket } = await import('./methods.ts');
  const lotto = (
    id: number,
    date: string,
    time: string,
    j: number,
    jw: number,
    g5: number,
    kk: number,
    sp: number,
    g1 = 10_000_000,
  ) => ({
    id,
    date,
    time,
    res: [1, 2, 3, 4, 5, sp],
    prizes: [
      { tier: 'J.pot', winners: jw, value: j },
      { tier: 'G.1', winners: 1, value: g1 },
      { tier: 'G.5', winners: g5, value: 30000 },
      { tier: 'KK', winners: kk, value: 10000 },
    ],
  });
  const L: any[] = [];
  let id = 1;
  for (let k = 0; k < 40; k++)
    for (let sp = 1; sp <= 12; sp++)
      L.push(
        lotto(
          id++,
          '2026-01-01',
          '13:00:00',
          6e9,
          0,
          3000,
          sp === 1 ? 5000 : 18000,
          sp,
        ),
      ); // special 1 rarely picked
  // the jackpot passes 12 tỷ at 13:00 on 07/09: that evening is ordinary, 08/09 21:00 is the split day
  L.push(
    lotto(id++, '2026-09-07', '13:00:00', 12.3e9, 0, 3000, 18000, 3),
    lotto(id++, '2026-09-07', '21:00:00', 15e9, 0, 3000, 18000, 3),
    lotto(
      id++,
      '2026-09-08',
      '21:00:00',
      36e9,
      0,
      30000,
      180000,
      3,
      1_000_000_000,
    ),
    lotto(id++, '2026-09-09', '21:00:00', 6e9, 0, 3000, 18000, 3),
  );
  const m = evalMarket({ power655: [], mega645: [], lotto535: L });
  assert.equal(m.market.splitN, 1);
  assert.equal(m.special!.special, 1);
  assert.ok(m.special!.ratio < 0.5);
  assert.deepEqual(m.market.sales, {}); // too few Power/Mega draws to fit
});

test('strategies: suggestions, recognising an unchanged suggestion, what each buys', async () => {
  const { suggestPlan, strategyOf, splitFor } = await import('./planner.ts');
  assert.deepEqual(
    [
      splitFor(100_000),
      splitFor(500_000),
      splitFor(1_000_000),
      splitFor(5_000_000),
    ],
    [5, 15, 30, 30],
  );
  const r = suggestPlan('return', 1_000_000);
  assert.equal(strategyOf(r, 1_000_000), 'return');
  assert.equal(strategyOf(suggestPlan('steady', 500_000), 500_000), 'steady');
  assert.equal(
    strategyOf(r, 500_000),
    null,
    'split tickets no longer match the budget: adjusted',
  );
  assert.equal(
    strategyOf({ ...r, mega645: { on: false, target: null } }, 1_000_000),
    null,
  );
  const low = {
    power655: { jackpot1: 30e9, jackpot2: 3e9 },
    mega645: { jackpot: 20e9 },
    lotto535: { jackpot: 7e9, split_date: null },
  };
  const plan = (st: 'return' | 'steady' | 'jackpot') =>
    monthPlan(
      2026,
      12,
      { budget: 1_000_000, buyTime: '17:30', plan: suggestPlan(st, 1_000_000) },
      low,
    );
  const j = plan('jackpot'),
    st = plan('steady');
  assert.equal(j.games.power655!.n, j.games.power655!.eligible);
  assert.ok(
    !j.games.bingo18,
    'săn jackpot: no fixed-prize game, every jackpot draw',
  );
  assert.ok(
    !st.games.power655 && st.games.lotto535!.n === 0,
    'ổn định: Lotto only on split days',
  );
  assert.ok(1 - st.loss / st.cost > 0.55 && 1 - j.loss / j.cost < 0.4);
});

test('breakEven: the smallest whole-tỷ jackpot at which a Mega ticket returns the floor', () => {
  const floor = 0.569,
    J = breakEven('mega645', null, floor)!;
  assert.ok(
    expectedReturn('mega645', { mega645: { jackpot: J } } as any) >= floor,
  );
  assert.ok(
    expectedReturn('mega645', { mega645: { jackpot: J - 1e9 } } as any) < floor,
  );
  assert.equal(breakEven('mega645', null, 100), null); // 100× the stake: no jackpot up to 1.000 tỷ reaches it
});

test('prizes: the TypeScript settle() matches the crawler on 400 random tickets of every game', async () => {
  const { settle } = await import('./prizes.ts');
  const vectors = JSON.parse(
    readFileSync(new URL('./prize_vectors.json', import.meta.url), 'utf8'),
  );
  for (const v of vectors)
    assert.deepEqual(
      settle(v.game, v.pick, v.r, v.stake),
      { label: v.label, amount: v.amount },
      JSON.stringify(v),
    );
});

test('prizes: afterTax deduction and rounding under Law 109/2025/QH15', async () => {
  const { afterTax, TAX_FREE_THRESHOLD, PIT_RATE } = await import(
    './prizes.ts'
  );
  assert.equal(TAX_FREE_THRESHOLD, 20_000_000);
  assert.equal(PIT_RATE, 0.1);
  assert.equal(afterTax(50_000_000), 47_000_000);
  assert.equal(afterTax(20_000_000), 20_000_000);
  assert.equal(afterTax(10_000_000), 10_000_000);
  assert.equal(afterTax(0), 0);
  assert.equal(afterTax(20_000_001, true), 20_000_001);
  assert.equal(afterTax(20_000_001), 20_000_000.9);
  assert.equal(afterTax(20_000_005, true), 20_000_005);
});

test("simulateYear: the average money back matches Max 3D and Bingo18's known return, and split-day Lotto ≈ 100%", async () => {
  const { simulateYear } = await import('./simulate.ts');
  const { GAMES } = await import('./schedule.ts');
  // Max 3D+/Pro are left out: most of their return is a 1–2 tỷ prize won about once in 250.000 tickets, too rare to average here.
  for (const g of ['max3d', 'bingo18'] as const) {
    const r = simulateYear({ [g]: { n: 200 } }, null, 600, 3),
      back = r.mean / r.spent;
    assert.ok(
      Math.abs(back - GAMES[g].rtp) < 0.06,
      `${g}: ${back.toFixed(3)} vs ${GAMES[g].rtp}`,
    );
    assert.equal(r.pJackpot, 0);
  }
  const L = simulateYear({ lotto535: { n: 100, split: 100 } }, null, 400, 5);
  assert.ok(
    Math.abs(L.mean / L.spent - 1) < 0.15,
    `split-day lotto ≈ 100%: ${(L.mean / L.spent).toFixed(3)}`,
  );
});

test('jackpotsAt: binary search lookup finds next jackpot or null at boundaries', async () => {
  const { jackpotsAt } = await import('./backtest.ts');
  const { DEFAULT_MARKET } = await import('./planner.ts');
  const draws = {
    power655: [
      {
        draw_id: 1,
        draw_date: '2026-11-01',
        draw_at: 1000,
        numbers: [],
        jackpot: 30_000_000_000,
      },
      {
        draw_id: 2,
        draw_date: '2026-11-03',
        draw_at: 2000,
        numbers: [],
        jackpot: 35_000_000_000,
      },
      {
        draw_id: 3,
        draw_date: '2026-11-05',
        draw_at: 3000,
        numbers: [],
        jackpot: 40_000_000_000,
      },
    ],
    mega645: [],
    lotto535: [
      {
        draw_id: 10,
        draw_date: '2026-11-02',
        draw_at: 1500,
        numbers: [],
        jackpot: null,
      },
      {
        draw_id: 11,
        draw_date: '2026-11-04',
        draw_at: 2500,
        numbers: [],
        jackpot: 12_000_000_000,
      },
    ],
  };

  const splits = new Set<string>(['2026-11-01']);
  const market = DEFAULT_MARKET;
  const jk = jackpotsAt(draws, splits, market);

  // Before first draw: returns first draw's jackpot
  const beforeFirst = jk(500);
  assert.equal(beforeFirst.power655?.jackpot1, 30_000_000_000);
  assert.equal(beforeFirst.power655?.jackpot2, null);
  assert.equal(beforeFirst.mega645?.jackpot, null); // empty draw list
  assert.equal(beforeFirst.lotto535?.jackpot, null); // draw_at 1500 has jackpot null
  assert.equal(beforeFirst.market, market);

  // Exact first draw timestamp: returns next (second) draw because condition is draw_at > t
  const atFirst = jk(1000);
  assert.equal(atFirst.power655?.jackpot1, 35_000_000_000);

  // Between draws (between draw 1 and 2): returns second draw's jackpot
  const betweenDraws = jk(1200);
  assert.equal(betweenDraws.power655?.jackpot1, 35_000_000_000);

  // Between second and third draw: returns third draw's jackpot
  const between2and3 = jk(2500);
  assert.equal(between2and3.power655?.jackpot1, 40_000_000_000);

  // Exact last draw timestamp: returns null because no draw_at > t
  const atLast = jk(3000);
  assert.equal(atLast.power655?.jackpot1, null);

  // After last draw: returns null
  const afterLast = jk(4000);
  assert.equal(afterLast.power655?.jackpot1, null);

  // Empty draw list returns null for any query timestamp
  for (const t of [0, 500, 1000, 2000, 5000]) {
    assert.equal(jk(t).mega645?.jackpot, null);
  }

  // Missing / undefined game draws return null
  const jkEmpty = jackpotsAt({}, new Set(), null);
  const emptyRes = jkEmpty(1000);
  assert.equal(emptyRes.power655?.jackpot1, null);
  assert.equal(emptyRes.power655?.jackpot2, null);
  assert.equal(emptyRes.mega645?.jackpot, null);
  assert.equal(emptyRes.lotto535?.jackpot, null);
  assert.equal(emptyRes.lotto535?.split_date, null);
  assert.equal(emptyRes.market, null);

  // Equivalence property test: binary search vs linear scan find() on arbitrary list
  const sampleDraws = Array.from({ length: 50 }, (_, i) => ({
    draw_id: i,
    draw_date: '2026-11-01',
    draw_at: 10_000 + i * 1_000,
    numbers: [],
    jackpot: (i + 1) * 1_000_000_000,
  }));
  const testJk = jackpotsAt({ power655: sampleDraws }, new Set(), null);
  for (let t = 8_000; t <= 62_000; t += 500) {
    const linearExpected =
      sampleDraws.find((d) => d.draw_at > t)?.jackpot ?? null;
    assert.equal(
      testJk(t).power655?.jackpot1,
      linearExpected,
      `Mismatch at timestamp ${t}`,
    );
  }
});

test('backtest: split days as the crawler finds them; tickets settle on the real draw at their time', async () => {
  const { backtest, splitDays } = await import('./backtest.ts');
  const { monthPlan, suggestPlan } = await import('./planner.ts');
  const { derivePick } = await import('./picks.ts');
  const { msFromVN } = await import('./schedule.ts');
  const lot = (date: string, h: number, value: number, winners = 0) => ({
    draw_id: 0,
    draw_date: date,
    draw_at: msFromVN(date, h, 0),
    numbers: [],
    prizes: [{ tier: 'J.pot', winners, value }],
  });
  // 12.5 tỷ unwon at 21:00 on the 3rd → the 4th 21:00 shares out; 13:00 on the 4th is ordinary; a later crossing counts again
  assert.deepEqual(
    [
      ...splitDays([
        lot('2026-10-03', 21, 12.5e9),
        lot('2026-10-04', 13, 12.6e9),
        lot('2026-10-04', 21, 12.7e9),
        lot('2026-10-05', 21, 6e9),
        lot('2026-10-09', 13, 12.1e9),
        lot('2026-10-10', 13, 12.2e9, 1),
      ]),
    ],
    ['2026-10-04', '2026-10-10'],
  );
  // November 2025, Trúng nhỏ đều: only Max 3D draws exist; each draw's special prize is the Max 3D ticket of that day
  const plan = monthPlan(2025, 11, {
    budget: 1_000_000,
    buyTime: '17:30',
    plan: suggestPlan('steady', 1_000_000),
  });
  const m3 = plan.games.max3d!.slots.filter((s) => !s.released);
  const draws = {
    max3d: m3.map((s, i) => ({
      draw_id: i,
      draw_date: s.date,
      draw_at: s.drawAt,
      numbers: [
        derivePick('max3d', s.key, {
          salt: 'VF-BACKTEST',
          avoidPopular: true,
          hotUnit: null,
        }) as any,
      ]
        .map((p) => p.num)
        .concat(Array(19).fill('999')),
    })),
  };
  const r = backtest(
    draws,
    [[2025, 11]],
    ['steady'],
    1_000_000,
    '17:30',
    null,
    null,
  ).results.steady;
  const plus = plan.games.max3dplus!.slots.filter(
    (s) => !s.released && m3.some((x) => x.drawAt === s.drawAt),
  ).length;
  assert.equal(r.tickets, m3.length + plus);
  assert.equal(r.spent, r.tickets * 10000); // games with no draw data are left out
  assert.ok(
    r.got >= m3.length * 1_000_000,
    `every Max 3D ticket wins the special prize: ${r.got}`,
  );
  assert.equal(r.best?.game === 'max3d' || r.best?.game === 'max3dplus', true);
  // Empirical backtest outcome (got) and theoretical mathematical expectation (expected) are distinct
  assert.ok(
    r.got !== r.expected,
    'empirical payout got reflects simulated draw outcomes while expected reflects analytical odds',
  );
  assert.ok(r.expected > 0, 'theoretical expectation is positive');
});

test('telemetry provenance: schema, age calculation, and freshness helpers', async () => {
  const { gameJackpotEntry, telemetryAgeHours, isTelemetryStale } =
    await import('./planner.ts');
  const jk = {
    power655: {
      jackpot1: 30e9,
      jackpot2: 3e9,
      fetched_at: '2026-11-10T10:00:00+07:00',
      sources: ['html:kqdt', 'html:xskt'],
      status: 'verified' as const,
    },
    mega645: {
      jackpot: 15e9,
      fetched_at: '2026-11-09T18:00:00+07:00',
      sources: ['html:xskt'],
      status: 'single_source' as const,
    },
    lotto535: {
      jackpot: 10e9,
      split_next: false,
      fetched_at: '2026-11-08T00:00:00+07:00',
      sources: ['html:xskt', 'html:kqdt'],
      status: 'conflict' as const,
    },
  };

  const pw = gameJackpotEntry('power655', jk);
  assert.equal(pw?.status, 'verified');
  assert.deepEqual(pw?.sources, ['html:kqdt', 'html:xskt']);

  const now = Date.parse('2026-11-10T12:00:00+07:00');
  // Power: 2 hours old
  assert.equal(Math.round(telemetryAgeHours(pw, now) ?? 0), 2);
  assert.equal(isTelemetryStale(pw, 12, now), false);
  assert.equal(isTelemetryStale(pw, undefined, now), false);

  // Mega: 18 hours old (> 12h, <= 24h)
  const mg = gameJackpotEntry('mega645', jk);
  assert.equal(Math.round(telemetryAgeHours(mg, now) ?? 0), 18);
  assert.equal(isTelemetryStale(mg, 12, now), true);
  assert.equal(isTelemetryStale(mg, undefined, now), true);
  assert.equal(isTelemetryStale(mg, 24, now), false);
  assert.equal(mg?.status, 'single_source');

  // Single-source telemetry within 12 hours remains active
  const mgFresh = { ...mg, fetched_at: '2026-11-10T08:00:00+07:00' };
  assert.equal(isTelemetryStale(mgFresh, 12, now), false);

  // Lotto: > 24 hours old (> 24h)
  const lt = gameJackpotEntry('lotto535', jk);
  assert.equal(isTelemetryStale(lt, 12, now), true);
  assert.equal(isTelemetryStale(lt, 24, now), true);
  assert.equal(lt?.status, 'conflict');

  // Edge cases: missing or invalid fetch timestamps evaluate as stale
  assert.equal(isTelemetryStale({ fetched_at: null }, 12, now), true);
  assert.equal(isTelemetryStale({ fetched_at: undefined }, 12, now), true);
  assert.equal(isTelemetryStale({}, 12, now), true);
  assert.equal(isTelemetryStale({ fetched_at: 'invalid-date' }, 12, now), true);
  // Null or undefined entry (e.g. fixed prize games without jackpot) returns false
  assert.equal(isTelemetryStale(null, 12, now), false);
  assert.equal(isTelemetryStale(undefined, 12, now), false);

  // freshness helper functions
  const { formatRelativeAge, formatSourceNames, isJackpotStale } = await import(
    './freshness.ts'
  );
  assert.equal(formatRelativeAge(30_000), 'vừa xong');
  assert.equal(formatRelativeAge(15 * 60_000), '15 phút trước');
  assert.equal(formatRelativeAge(4 * 3600_000), '4 giờ trước');
  assert.equal(formatRelativeAge(26 * 3600_000), '1 ngày trước');
  assert.equal(formatSourceNames(['html:xskt', 'html:kqdt']), 'xskt, kqdt');
  assert.equal(formatSourceNames(null), '');
  assert.equal(isJackpotStale(pw, 12, now), false);
  assert.equal(isJackpotStale(mg, 12, now), true);
  assert.equal(isJackpotStale(lt, 12, now), true);
  assert.equal(isJackpotStale({ fetched_at: null }, 12, now), true);
  assert.equal(isJackpotStale({ fetched_at: 'invalid-date' }, 12, now), true);
  assert.equal(isJackpotStale(null), false);
  assert.equal(isJackpotStale(undefined), false);
});

test('telemetry staleness and conflict recommendation guardrails contracts', () => {
  const freshnessCode = readFileSync(
    new URL('../app/freshness.tsx', import.meta.url),
    'utf8',
  );
  // Freshness badge must use 12 hours threshold and conflict status
  assert.ok(
    freshnessCode.includes('ageHours > 12'),
    'FreshnessBadge must evaluate age against 12 hours',
  );
  assert.ok(
    freshnessCode.includes("telemetry.status === 'conflict'"),
    'FreshnessBadge must check conflict telemetry status',
  );
  assert.ok(
    freshnessCode.includes("'wait' : 'ok'"),
    "FreshnessBadge must assign 'wait' class on stale or conflict",
  );

  const pageCode = readFileSync(
    new URL('../app/page.tsx', import.meta.url),
    'utf8',
  );
  // Dashboard must check staleness at 12 hours instead of 36 hours
  assert.ok(
    pageCode.includes('isTelemetryStale(entry, 12, now)'),
    'Dashboard must check jackpot staleness with 12 hours threshold',
  );
  assert.ok(
    !pageCode.includes('isTelemetryStale(entry, 36, now)'),
    'Dashboard must not check jackpot staleness with 36 hours',
  );

  // Dashboard must track conflictJackpots
  assert.ok(
    pageCode.includes("entry?.status === 'conflict'"),
    "Dashboard must filter entries with status === 'conflict'",
  );

  // Dashboard must alert for conflict jackpots and stale jackpots
  assert.ok(
    pageCode.includes('conflictJackpots.length > 0'),
    'Dashboard must render alert when conflicting jackpots exist',
  );
  assert.ok(
    pageCode.includes('staleJackpots.length > 0'),
    'Dashboard must render banner when stale jackpots exist',
  );

  // Next ticket guardrails: disable purchase button and render warning notice
  assert.ok(
    pageCode.includes('nextBlocked') &&
      pageCode.includes('disabled={nextBlocked}'),
    'Next ticket must pass disabled prop when telemetry is blocked',
  );
  assert.ok(
    pageCode.includes('nextConflict') && pageCode.includes('nextStale'),
    'Next ticket must identify both conflict and stale states',
  );
});

test('suggestCustomPlan: re-suggests ticket targets and splitTickets proportionally by budget', () => {
  // Tight budget (200k = 20 tickets) with Bingo18 (30 draws in Nov) + Max 3D (13 draws) + Max 3D Pro (13 draws)
  const rawPlan = {
    ...DEFAULT_PLAN,
    bingo18: { on: true, target: null },
    max3d: { on: true, target: null },
    max3dplus: { on: false, target: null },
    max3dpro: { on: true, target: null },
    lotto535: { on: true, target: null, splitTickets: 5 },
    power655: { on: false, target: null },
    mega645: { on: false, target: null },
  };
  const lowJk = {
    power655: { jackpot1: 30_000_000_000, jackpot2: 3_000_000_000 },
    mega645: { jackpot: 12_000_000_000 },
    lotto535: { jackpot: 2_000_000_000 },
  };
  const balanced200k = suggestCustomPlan(
    rawPlan,
    2026,
    11,
    200_000,
    '12:00',
    0,
    lowJk,
  );
  // Every enabled fixed game gets a positive share summing to 20 instead of Bingo18 starving Max 3D / Pro to 0
  assert.ok((balanced200k.bingo18?.target ?? 0) > 0);
  assert.ok((balanced200k.max3d?.target ?? 0) > 0);
  assert.ok((balanced200k.max3dpro?.target ?? 0) > 0);
  assert.equal(
    (balanced200k.bingo18?.target ?? 0) +
      (balanced200k.max3d?.target ?? 0) +
      (balanced200k.max3dpro?.target ?? 0),
    20,
  );
  assert.equal(balanced200k.lotto535?.splitTickets, splitFor(200_000));

  // Increasing budget to 1,000,000 clears auto-targets back to null and scales splitTickets
  const balanced1m = suggestCustomPlan(
    balanced200k,
    2026,
    11,
    1_000_000,
    '12:00',
    0,
    lowJk,
  );
  assert.equal(balanced1m.bingo18?.target, null);
  assert.equal(balanced1m.max3d?.target, null);
  assert.equal(balanced1m.max3dpro?.target, null);
  assert.equal(balanced1m.lotto535?.splitTickets, splitFor(1_000_000));

  // Respects manually pinned targets and allocates remaining capacity to unpinned games
  const pinned = suggestCustomPlan(
    { ...rawPlan, bingo18: { on: true, target: 6 } },
    2026,
    11,
    200_000,
    '12:00',
    0,
    lowJk,
    { keepTargets: { bingo18: true } },
  );
  assert.equal(pinned.bingo18?.target, 6);
  assert.equal(
    (pinned.max3d?.target ?? 0) + (pinned.max3dpro?.target ?? 0),
    14,
  );
});

test('bingoSlotById & bingoSlotAt: exact Bingo18 draw lookup and same-day open roll', () => {
  const s = bingoSlotFor('2026-11-08', '17:30');
  const byId = bingoSlotById(s.expectedId!);
  assert.equal(byId.key, s.key);
  assert.equal(byId.drawAt, s.drawAt);
  assert.equal(byId.date, '2026-11-08');

  // At 18:30 VN, next open Bingo18 draw is still on 2026-11-08 with closeAt > now
  const now1830 = msFromVN('2026-11-08', 18, 30);
  const openSlot = bingoSlotAt(now1830);
  assert.ok(openSlot);
  assert.equal(openSlot.date, '2026-11-08');
  assert.ok(openSlot.closeAt > now1830);

  // After 21:54 VN (all 159 draws closed), bingoSlotAt returns null
  assert.equal(bingoSlotAt(msFromVN('2026-11-08', 21, 55)), null);
});
