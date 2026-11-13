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
    Object.entries(p.games).map(([g, v]) => [g, [v?.n, v?.eligible]]),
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
  assert.ok(p.games.lotto535?.slots.every((s) => s.key.endsWith('T21'))); // 13:00 closes 12:30, before the 17:30 session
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
    Object.entries(pFee.games).map(([g, v]) => [g, [v?.n, v?.eligible]]),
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
  assert.equal(p.games.power655?.n, 0);
  assert.equal(p.games.power655?.released, 12); // only fixed-prize tickets
  assert.equal(
    monthPlan(2026, 11, s, { ...low, mega645: { jackpot: null } }).games.mega645
      ?.n,
    13,
  ); // unknown jackpot: play
  const q = monthPlan(2026, 11, s, megaHigh);
  assert.equal(q.games.mega645?.n, 13);
  assert.equal(q.total, 68);
  assert.ok(
    q.loss < p.loss + 13 * 10000 * (1 - 0.6),
    'a good Mega draw costs less than its price in expectation',
  );
  // Time-dependent: Mega is good only from 15/11; earlier decisions stay as they were.
  const jk = (ms: number) => (ms < msFromVN('2026-11-15') ? low : megaHigh);
  const r = monthPlan(2026, 11, s, jk);
  assert.deepEqual(
    r.games.mega645?.slots.filter((x) => x.released).map((x) => x.date),
    [
      '2026-11-01',
      '2026-11-04',
      '2026-11-06',
      '2026-11-08',
      '2026-11-11',
      '2026-11-13',
    ],
  );
  assert.equal(r.games.mega645?.n, 7);
  // Small budget: a good Mega draw displaces the lowest-return later ticket (Bingo18), never a past one.
  const t = monthPlan(2026, 11, { ...s, budget: 300_000 }, megaHigh);
  assert.equal(t.total, 30);
  assert.ok((t.games.mega645?.n ?? 0) > 0);
  assert.ok((t.games.bingo18?.n ?? 99) < 30);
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
  const split = (p.games.lotto535?.slots ?? []).filter(
    (x) => x.split && !x.released,
  );
  assert.deepEqual(
    split.map((x) => x.key),
    [
      '2026-11-09T21',
      ...[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `2026-11-09T21#${n}`),
    ],
  );
  assert.equal(p.total, 65);
  assert.equal(p.games.lotto535?.n, 10);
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
        (monthPlan(2026, 11, s, sd).games.lotto535?.slots ?? [])
          .filter((x) => x.split)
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
    (monthPlan(2026, 11, s, at).games.lotto535?.slots ?? [])
      .filter((x) => x.split)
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
  const L: ReturnType<typeof lotto>[] = [];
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
  assert.equal(m.special?.special, 1);
  assert.ok((m.special?.ratio ?? 1) < 0.5);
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
  assert.equal(j.games.power655?.n, j.games.power655?.eligible);
  assert.ok(
    !j.games.bingo18,
    'săn jackpot: no fixed-prize game, every jackpot draw',
  );
  assert.ok(
    !st.games.power655 && st.games.lotto535?.n === 0,
    'ổn định: Lotto only on split days',
  );
  assert.ok(1 - st.loss / st.cost > 0.55 && 1 - j.loss / j.cost < 0.4);
});

test('breakEven: the smallest whole-tỷ jackpot at which a Mega ticket returns the floor', () => {
  const floor = 0.569;
  const J = breakEven('mega645', null, floor);
  assert.ok(J != null);
  assert.ok(
    expectedReturn('mega645', {
      mega645: { jackpot: J },
    } as Parameters<typeof expectedReturn>[1]) >= floor,
  );
  assert.ok(
    expectedReturn('mega645', {
      mega645: { jackpot: J - 1e9 },
    } as Parameters<typeof expectedReturn>[1]) < floor,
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
  const m3 = (plan.games.max3d?.slots ?? []).filter((s) => !s.released);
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
        }) as { num: string },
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
  assert.equal(plan.games.max3dplus, undefined);
  assert.equal(r.tickets, m3.length);
  assert.equal(r.spent, r.tickets * 10000); // games with no draw data are left out
  assert.ok(
    r.got >= m3.length * 1_000_000,
    `every Max 3D ticket wins the special prize: ${r.got}`,
  );
  assert.equal(r.best?.game, 'max3d');
  assert.equal(r.salts, 200);
  assert.ok(r.p5 <= r.median && r.median <= r.p95);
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
  assert.ok(s.expectedId != null);
  const byId = bingoSlotById(s.expectedId);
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

test('OPT-01: cumulative Max 3D / 3D+ / Pro settlement, identical pairs (a === b), and date-aware PIT tax', async () => {
  const { settle, afterTax } = await import('./prizes.ts');
  const drawMulti = [
    '123',
    '456', // DB
    '999',
    '999',
    '999',
    '999', // G1
    '999',
    '999',
    '999',
    '999',
    '999',
    '999', // G2
    '123',
    '999',
    '999',
    '999',
    '999',
    '999',
    '999',
    '999', // G3
  ];
  // Max 3D cumulative across DB + G3
  assert.deepEqual(settle('max3d', { num: '123' }, drawMulti), {
    label: 'Giải Đặc biệt (+1 giải)',
    amount: 1_100_000,
  });
  // Max 3D repeated in same tier (G3 twice)
  const drawSameTier = Array(20).fill('999');
  drawSameTier[12] = '777';
  drawSameTier[13] = '777';
  assert.deepEqual(settle('max3d', { num: '777' }, drawSameTier), {
    label: 'Giải Ba (x2)',
    amount: 200_000,
  });
  // Max 3D+ identical pair a === b: single DB appearance yields 2 × Giải Năm (0 pairHits), double DB yields 2 × ĐB + 2 × Tư + 4 × Năm
  const drawSingleDb = ['555', ...Array(19).fill('999')];
  assert.deepEqual(settle('max3dplus', { a: '555', b: '555' }, drawSingleDb), {
    label: 'Giải Năm (x2)',
    amount: 300_000,
  });
  // Max 3D Pro ordered DB + Giải Tư + 2 × Giải Năm
  const drawProDb = ['123', '456', ...Array(18).fill('999')];
  assert.deepEqual(settle('max3dpro', { a: '123', b: '456' }, drawProDb), {
    label: 'Giải Đặc biệt (+3 giải)',
    amount: 2_001_200_000,
  });
  assert.deepEqual(settle('max3dpro', { a: '456', b: '123' }, drawProDb), {
    label: 'Giải Phụ Đặc biệt (+3 giải)',
    amount: 401_200_000,
  });
  // Date-aware PIT threshold: 10,000,000 đ before 2026-07-01 vs 20,000,000 đ from 2026-07-01 (Law 109/2025/QH15)
  assert.equal(afterTax(15_000_000, true, '2026-06-30'), 14_500_000);
  assert.equal(afterTax(15_000_000, true, '2026-07-01'), 15_000_000);
  assert.equal(afterTax(30_000_000, true, '2026-06-30'), 28_000_000);
  assert.equal(afterTax(30_000_000, true, '2026-07-01'), 29_000_000);
});

test('OPT-03: Lotto 5/35 algebraic TD(5, 7) covering wheel and Smooth Weighted Round-Robin specials', () => {
  const specials = [
    { special: 2, ratio: 0.5 },
    { special: 11, ratio: 0.75 },
    { special: 4, ratio: 0.88 },
  ];
  const overlap = (a: number[], b: number[]) =>
    a.filter((x) => b.includes(x)).length;

  // 49 split tickets (#1..#49) on the same base key: 0 overlap inside each 7-ticket parallel class, ≤ 1 across all 49
  const picks49 = Array.from({ length: 49 }, (_, i) =>
    lotto535Pick(S, `2026-11-09T21#${i + 1}`, 2, {
      avoidPopular: true,
      specials,
      splitCount: 49,
    }),
  );
  for (let block = 0; block < 7; block++) {
    const seen = new Set<number>();
    for (let s = 0; s < 7; s++) {
      const p = picks49[block * 7 + s];
      for (const x of p.nums) seen.add(x);
      for (let s2 = s + 1; s2 < 7; s2++) {
        assert.equal(
          overlap(p.nums, picks49[block * 7 + s2].nums),
          0,
          `parallel class ${block} tickets must be disjoint`,
        );
      }
    }
    assert.equal(
      seen.size,
      35,
      `7-ticket block ${block} covers all 35 numbers`,
    );
  }
  for (let i = 0; i < 49; i++) {
    for (let j = i + 1; j < 49; j++) {
      assert.ok(
        overlap(picks49[i].nums, picks49[j].nums) <= 1,
        `tickets #${i + 1} and #${j + 1} share at most 1 ball`,
      );
    }
  }

  // Adaptive SWRR: < 6 tickets stick to Top-1 least-picked special; ≥ 6 distribute across Top-3 inversely to ratio
  const small5 = Array.from(
    { length: 5 },
    (_, i) =>
      lotto535Pick(S, `2026-11-09T21#${i + 1}`, 2, {
        avoidPopular: true,
        specials,
        splitCount: 5,
      }).special,
  );
  assert.deepEqual(small5, [2, 2, 2, 2, 2]);

  const counts = new Map<number, number>();
  for (let i = 0; i < 30; i++) {
    const sp = lotto535Pick(S, `2026-11-09T21#${i + 1}`, 2, {
      avoidPopular: true,
      specials,
      splitCount: 30,
    }).special;
    counts.set(sp, (counts.get(sp) ?? 0) + 1);
  }
  assert.equal(counts.size, 3);
  assert.ok((counts.get(2) ?? 0) > (counts.get(11) ?? 0));
  assert.ok((counts.get(11) ?? 0) >= (counts.get(4) ?? 0));
});

test('OPT-04: parametric isPopular across 6/55, 6/45, and 5/35', async () => {
  const { isPopular } = await import('./picks.ts');
  // Birthday/calendar concentration
  assert.equal(isPopular([2, 7, 14, 19, 25, 31], 55), true);
  assert.equal(isPopular([2, 7, 14, 19, 24], 35), true);
  assert.equal(isPopular([2, 9, 17, 26, 34], 35), false);
  // Runs of ≥ 3 consecutive numbers
  assert.equal(isPopular([3, 14, 15, 16, 29, 44], 45), true);
  // ≥ 4 numbers with the same tail digit
  assert.equal(isPopular([4, 14, 24, 34, 41, 52], 55), true);
  // Superstitious {6, 8, 9} tail concentration or multiples of 5
  assert.equal(isPopular([6, 16, 28, 39, 48, 53], 55), true);
  assert.equal(isPopular([5, 15, 25, 35, 33], 35), true);
  // Tight span (≤ 9 on 5/35, ≤ 12 on 6/45 & 6/55)
  assert.equal(isPopular([25, 27, 29, 32, 34], 35), true);
  assert.equal(isPopular([1, 8, 19, 27, 35], 35), false);
  assert.equal(isPopular([3, 14, 23, 35, 42, 53], 55), false);
});

test('OPT-05: Duan-smeared market sales fit, sharedAfterTax per-winner exemption, and Power 6/55 >300 tỷ overflow', async () => {
  const { evalMarket } = await import('./methods.ts');
  const { sharedAfterTax } = await import('./planner.ts');
  const { afterTax } = await import('./prizes.ts');

  // Per-winner tax exemption: when shared among co-winners, each winner deducts their own 20M exemption
  const pot = 30_000_000_000;
  const oldApprox = afterTax(pot, false) * ((1 - Math.exp(-2)) / 2);
  assert.ok(
    sharedAfterTax(pot, 2) > oldApprox,
    'per-winner exemption yields strictly higher after-tax EV than post-tax pot sharing',
  );

  // Power 6/55 unwon JP1 > 300 tỷ overflow boosts JP2 expected return
  const mk = {
    sales: { power655: [0.127, 0.655] as [number, number] },
    splitReturn: 1.0,
  };
  const r300 = expectedReturn('power655', {
    market: mk,
    power655: { jackpot1: 300e9, jackpot2: 5e9 },
  });
  const r360 = expectedReturn('power655', {
    market: mk,
    power655: { jackpot1: 360e9, jackpot2: 5e9 },
  });
  // Without overflow, JP1 only adds (60e9 after tax)/28,989,675; with overflow, unwon JP1 spills 60e9 onto JP2 (odds 3.22M)
  const naiveGain = (60e9 * 0.9) / 28_989_675 / 10_000;
  assert.ok(
    r360 - r300 > naiveGain * 2,
    `overflow onto JP2 substantially boosts EV (${r360 - r300} vs ${naiveGain})`,
  );

  // Lotto 5/35 ordinary sales fit + Top-3 specials in evalMarket
  const lottoDraws = Array.from({ length: 60 }, (_, i) => {
    const j = (6 + (i % 10) * 0.6) * 1e9;
    const g5 = Math.round(1500 * (j / 6e9) ** 0.7 * (i % 2 === 0 ? 1.2 : 0.85));
    const sp = (i % 3) + 1; // 20 draws each? Need ≥ 30 per special for specials!
    return {
      id: i + 1,
      date: '2026-03-01',
      time: '13:00:00',
      res: [1, 2, 3, 4, 5, sp],
      prizes: [
        { tier: 'J.pot', winners: 0, value: j },
        { tier: 'G.5', winners: g5, value: 30_000 },
        {
          tier: 'KK',
          winners: sp === 1 ? 6000 : sp === 2 ? 7500 : 12000,
          value: 10_000,
        },
      ],
    };
  });
  // Duplicate to ≥ 30 per special
  const allLotto = [
    ...lottoDraws,
    ...lottoDraws.map((d, k) => ({ ...d, id: 100 + k })),
  ];
  const em = evalMarket({ power655: [], mega645: [], lotto535: allLotto });
  const lottoSales = em.market.sales.lotto535;
  assert.ok(lottoSales, 'fits Lotto 5/35 ordinary sales curve');
  assert.ok(lottoSales[1] > 0.5 && lottoSales[1] < 0.9);
  assert.ok(em.specials.length >= 2 && em.specials[0].special === 1);
});

test('OPT-06: steady skewness-aware allocation, 1Y median retention, and unscaled Lotto split Khuyến khích', async () => {
  const { suggestPlan, FIXED, returnFloor } = await import('./planner.ts');
  const { TYPICAL_1Y_MEDIAN, simulateYear } = await import('./simulate.ts');

  // Steady enables only low-skew games: bingo18, max3d, lotto535
  const steady = suggestPlan('steady', 1_000_000);
  assert.equal(steady.bingo18?.on, true);
  assert.equal(steady.max3d?.on, true);
  assert.equal(steady.lotto535?.on, true);
  assert.equal(steady.max3dplus?.on, false);
  assert.equal(steady.max3dpro?.on, false);

  // FIXED orders max3d ahead of max3dplus/max3dpro, while returnFloor remains pure mathematical expectedReturn
  assert.deepEqual(FIXED, ['bingo18', 'max3d', 'max3dplus', 'max3dpro']);
  const floorProOnly = returnFloor(
    {
      budget: 100_000,
      buyTime: '17:30',
      plan: { max3d: { on: true }, max3dpro: { on: true } },
    },
    null,
  );
  assert.equal(floorProOnly, expectedReturn('max3dpro', null));
  assert.ok(TYPICAL_1Y_MEDIAN.max3d > TYPICAL_1Y_MEDIAN.max3dpro * 2);

  // Tight 32-ticket budget (320.000 đ) fills 30 Bingo18 slots and allocates remaining 2 to Max 3D ahead of Max 3D Pro
  const tight = monthPlan(2026, 11, {
    budget: 320_000,
    buyTime: '17:30',
    plan: {
      bingo18: { on: true, target: null },
      max3d: { on: true, target: null },
      max3dpro: { on: true, target: null },
    },
  });
  assert.equal(tight.games.bingo18?.n, 30);
  assert.equal(tight.games.max3d?.n, 2);
  assert.equal(tight.games.max3dpro?.n, 0);

  // Split-day Lotto simulation keeps Khuyến khích fixed at 10,000 đ while scaling G1..G5
  const sim1 = simulateYear(
    { lotto535: { n: 1, split: 1 } },
    { market: { sales: {}, splitReturn: 1.5 } },
    800,
    11,
  );
  const nonZero = sim1.got.filter((v) => v > 0);
  assert.ok(
    nonZero.includes(10_000),
    'Khuyến khích remains unscaled at 10,000 đ on split days',
  );
  assert.ok(
    nonZero.every((v) => v === 10_000 || v > 150_000),
    'all non-KK split-day prizes (G5+) are scaled above 150,000 đ when splitReturn = 1.5',
  );
});

test('OPT-02 & OPT-07: causal pre-month market calibration, Jpot2 lookup, and audit chi-square / batch L2-logistic', async () => {
  const { causalMarketAt, jackpotsAt } = await import('./backtest.ts');
  const { evalLotto } = await import('./methods.ts');

  // causalMarketAt strictly ignores draws on or after YYYY-MM-01 (zero look-ahead)
  const makeDraw = (
    id: number,
    date: string,
    sp: number,
    kkWinners: number,
  ) => ({
    draw_id: id,
    draw_date: date,
    draw_at: Date.parse(`${date}T06:00:00Z`),
    numbers: [1, 2, 3, 4, 5, sp],
    prizes: [
      { tier: 'J.pot', winners: 0, value: 7e9 },
      { tier: 'G.5', winners: 3000, value: 30_000 },
      { tier: 'KK', winners: kkWinners, value: 10_000 },
    ],
  });
  const preOct = Array.from({ length: 35 }, (_, i) =>
    makeDraw(i + 1, '2026-09-15', 3, 5000),
  ).concat(
    Array.from({ length: 35 }, (_, i) =>
      makeDraw(40 + i, '2026-09-16', 8, 20000),
    ),
  );
  // Future November draws try to make special 8 look rare — October causal market must NOT see them
  const futureNov = Array.from({ length: 80 }, (_, i) =>
    makeDraw(100 + i, '2026-11-10', 8, 1000),
  );
  const cm = causalMarketAt({ lotto535: [...preOct, ...futureNov] });
  assert.equal(cm.forMonth('2026-10').special, 3);
  assert.equal(cm.forMonth('2026-12').special, 8);

  // jackpotsAt extracts Power 6/55 jackpot2 from Jpot2 prize tier
  const jkFn = jackpotsAt(
    {
      power655: [
        {
          draw_id: 1,
          draw_date: '2026-10-01',
          draw_at: Date.parse('2026-10-01T11:00:00Z'),
          numbers: [1, 2, 3, 4, 5, 6, 7],
          jackpot: 45e9,
          prizes: [
            { tier: 'J.pot', winners: 0, value: 45e9 },
            { tier: 'Jpot2', winners: 0, value: 4.2e9 },
          ],
        },
      ],
    },
    new Set(),
    null,
  );
  const snap = jkFn(Date.parse('2026-10-01T09:00:00Z'));
  assert.equal(snap?.power655?.jackpot1, 45e9);
  assert.equal(snap?.power655?.jackpot2, 4.2e9);

  // OPT-07: evalLotto on 250 pseudo-random 6/45 draws reports chi-square uniformity and does not false-trigger ml
  const rnd = ref.mulberry32(42);
  const synth45 = Array.from({ length: 250 }, (_, i) => ({
    id: i + 1,
    res: ref.sampleK(45, 6, rnd),
  }));
  const res45 = evalLotto('mega645', synth45);
  assert.equal(res45.active, null);
  assert.equal(
    res45.table.find((x) => x.key === 'ml')?.pass,
    false,
    'standardized L2 batch logistic does not false-trigger on uniform draws',
  );
  assert.equal(res45.uniformity?.df, 44);
  assert.ok(
    (res45.uniformity?.pApprox ?? 0) > 0.01 &&
      (res45.uniformity?.pApprox ?? 0) < 1,
  );
});

test('Wave 2 (#7 & #8): crowdScore optimization and 0-overlap disjoint multi-ticket wheels on Mega 6/45 and Power 6/55', async () => {
  const { crowdScore, isPopular } = await import('./picks.ts');

  // Salient human pattern (consecutive calendar birthday balls + lucky tails) scores much higher than dispersed high set
  assert.ok(
    crowdScore([6, 7, 8, 16, 18, 28], 55) >
      crowdScore([3, 14, 23, 37, 43, 52], 55) + 40,
  );

  // Average crowdScore with avoidPopular=true must be substantially lower than avoidPopular=false across 200 draws
  let sumAvoid = 0,
    sumRaw = 0;
  for (let i = 0; i < 200; i++) {
    const k = `2026-12-${String((i % 28) + 1).padStart(2, '0')}-${i}`;
    sumAvoid += crowdScore(lottoPick(S, 'power655', k, true), 55);
    sumRaw += crowdScore(lottoPick(S, 'power655', k, false), 55);
  }
  assert.ok(
    sumAvoid / 200 + 8 < sumRaw / 200,
    `Expected avoidPopular crowdScore (${sumAvoid / 200}) << raw (${sumRaw / 200})`,
  );

  // Mega 6/45: #1..#7 form 7 completely disjoint 6-ball lines covering 42/45 distinct balls (0 overlap)
  const megaBlock = Array.from({ length: 7 }, (_, i) =>
    lottoPick(S, 'mega645', i === 0 ? '2026-11-15' : `2026-11-15#${i + 1}`),
  );
  const megaUnion = new Set(megaBlock.flat());
  assert.equal(megaUnion.size, 42);
  for (const line of megaBlock) {
    assert.equal(line.length, 6);
    assert.equal(isPopular(line, 45), false);
    assert.deepEqual(
      line,
      ref.lottoPick(
        S,
        'mega645',
        megaBlock.indexOf(line) === 0
          ? '2026-11-15'
          : `2026-11-15#${megaBlock.indexOf(line) + 1}`,
        45,
      ),
    );
  }

  // Power 6/55: #1..#9 form 9 completely disjoint 6-ball lines covering 54/55 distinct balls (0 overlap)
  const powerBlock = Array.from({ length: 9 }, (_, i) =>
    lottoPick(S, 'power655', i === 0 ? '2026-11-17' : `2026-11-17#${i + 1}`),
  );
  const powerUnion = new Set(powerBlock.flat());
  assert.equal(powerUnion.size, 54);
  for (let i = 0; i < powerBlock.length; i++) {
    assert.equal(powerBlock[i].length, 6);
    assert.equal(isPopular(powerBlock[i], 55), false);
    assert.deepEqual(
      powerBlock[i],
      ref.lottoPick(
        S,
        'power655',
        i === 0 ? '2026-11-17' : `2026-11-17#${i + 1}`,
        55,
      ),
    );
  }
});

test('Wave 2 (#5 & #6): EWLS sales recency + dowFactor, Empirical Bayes splitReturn shrinkage, and dynamic split pool scaling', async () => {
  const { evalMarket } = await import('./methods.ts');
  const { isSplitDraw } = await import('./planner.ts');

  // 1. Empirical Bayes shrinkage: 1 extreme split draw (raw 1.8) shrinks toward prior 1.0 by n/(n+3) = 1/4 -> 1.2
  const oneSplit = [
    {
      id: 1,
      date: '2026-10-01',
      time: '13:00:00',
      res: [1, 2, 3, 4, 5, 1],
      prizes: [
        { tier: 'J.pot', winners: 0, value: 13_000_000_000 },
        { tier: 'G.5', winners: 3000, value: 30_000 },
        { tier: 'KK', winners: 10_000, value: 10_000 },
      ],
    },
    {
      id: 2,
      date: '2026-10-02',
      time: '21:00:00',
      res: [1, 2, 3, 4, 5, 2],
      prizes: [
        { tier: 'J.pot', winners: 0, value: 14_000_000_000 },
        { tier: 'G.1', winners: 1, value: 2_655_157_280 },
        { tier: 'G.5', winners: 3000, value: 90_000 },
        { tier: 'KK', winners: 10_000, value: 10_000 },
      ],
    },
  ];
  const { market: mkShrink } = evalMarket({
    power655: [],
    mega645: [],
    lotto535: oneSplit as Parameters<typeof evalMarket>[0]['lotto535'],
  });
  assert.ok(
    mkShrink.splitReturn > 1.0 && mkShrink.splitReturn < 1.35,
    `Expected shrunk splitReturn in (1.0, 1.35), got ${mkShrink.splitReturn}`,
  );
  assert.equal(mkShrink.splitJackpot, 14_000_000_000);

  // 2. Dynamic split pool scaling: a 22 tỷ split pool yields higher expectedReturn than a 13 tỷ split pool
  const r13 = expectedReturn(
    'lotto535',
    {
      lotto535: { jackpot: 13_000_000_000, split_next: true },
      market: mkShrink,
    },
    true,
    '2026-11-10',
  );
  const r22 = expectedReturn(
    'lotto535',
    {
      lotto535: { jackpot: 22_000_000_000, split_next: true },
      market: mkShrink,
    },
    true,
    '2026-11-10',
  );
  assert.ok(r22 > r13, `Expected r22 (${r22}) > r13 (${r13})`);

  // 3. Weekday elasticity (dowFactor): higher weekend sales increase co-winner crowding and slightly lower net jackpot EV
  const mkDow = {
    ...mkShrink,
    sales: { mega645: [2.597, 0.536] as [number, number] },
    dowFactor: { mega645: { 0: 1.25, 3: 0.85, 5: 1.0 } },
  };
  const rWed = expectedReturn(
    'mega645',
    { mega645: { jackpot: 80_000_000_000 }, market: mkDow },
    false,
    '2026-11-11', // Wednesday (UTC day 3)
  );
  const rSun = expectedReturn(
    'mega645',
    { mega645: { jackpot: 80_000_000_000 }, market: mkDow },
    false,
    '2026-11-15', // Sunday (UTC day 0)
  );
  assert.ok(
    rWed > rSun,
    `Expected lower-crowding Wednesday (${rWed}) > Sunday (${rSun})`,
  );

  // 4. isSplitDraw checks split_date / split_next on 21:00 Lotto 5/35 draws only
  assert.equal(
    isSplitDraw('lotto535', '2026-11-12', 1, msFromVN('2026-11-12', 20, 30), {
      lotto535: { jackpot: 14e9, split_next: true, split_date: '2026-11-12' },
    }),
    true,
  );
  assert.equal(
    isSplitDraw('lotto535', '2026-11-12', 0, msFromVN('2026-11-12', 12, 30), {
      lotto535: { jackpot: 14e9, split_next: true, split_date: '2026-11-12' },
    }),
    false,
  );
});
