// node --test lib/*.test.ts   (Node ≥ 22.18 runs .ts directly)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { bingoNum, derivePick, lotto535Pick, lottoPick, pick3d, seedOf, sha256u32 } from './picks.ts';
import { bingoIdToTime, bingoSlotFor, expectedIdForSlot, msFromVN } from './schedule.ts';
import { DEFAULT_PLAN, monthPlan, nextPlanned } from './planner.ts';

const V = JSON.parse(readFileSync(new URL('../reference/test_vectors.json', import.meta.url), 'utf8'));
const ref = createRequire(import.meta.url)('../reference/picks_reference.js');
const S = 'VF-2026';

test('test_vectors.json', () => {
  assert.equal(seedOf(S, 'power655', '2026-11-07', 0), V.seed);
  assert.deepEqual(lottoPick(S, 'power655', '2026-11-07'), V.power655);
  assert.deepEqual(lottoPick(S, 'mega645', '2026-11-08'), V.mega645);
  assert.deepEqual(lotto535Pick(S, '2026-11-09T21'), V.lotto535);
  assert.equal(pick3d(S, 'max3d', '2026-11-09', null), V.max3d_nosig);
  assert.equal(pick3d(S, 'max3d', '2026-11-09', 6), V.max3d_hot6);
  assert.deepEqual(pick3d(S, 'max3dpro', '2026-11-10', 6), V.max3dpro_hot6);
  assert.deepEqual(pick3d(S, 'max3dplus', '2026-11-09', 6), V.max3dplus_hot6);
  assert.equal(bingoNum(S, '195219'), V.bingo);
  assert.deepEqual(derivePick('max3dpro', '2026-11-10', { salt: S, avoidPopular: true, hotUnit: 6 }), { a: '156', b: '036' });
});

test('bit-exact with reference JS on 2000 keys, sha256 matches node:crypto', () => {
  for (let i = 0; i < 2000; i++) {
    const key = `2027-${String(1 + (i % 12)).padStart(2, '0')}-${i}ñ`;
    assert.equal(sha256u32(key), createHash('sha256').update(key).digest().readUInt32BE(0));
    assert.deepEqual(lottoPick(S, 'power655', key), ref.lottoPick(S, 'power655', key, 55));
    assert.deepEqual(lottoPick(S, 'mega645', key, false), ref.lottoPick(S, 'mega645', key, 45, false));
    assert.deepEqual(lotto535Pick(S, key), ref.lotto535Pick(S, key));
    assert.deepEqual(pick3d(S, 'max3dpro', key, null), ref.pick3d(S, 'max3dpro', key, null, true));
    assert.equal(bingoNum(S, key), ref.bingoNum(S, key));
  }
});

test('schedule: expected ids and Bingo18 mapping', () => {
  assert.equal(expectedIdForSlot('power655', '2026-11-10', 0, { id: 1421, date: '2026-11-07' }), 1422);
  assert.equal(expectedIdForSlot('lotto535', '2026-11-08', 0, { id: 994, date: '2026-11-07' }), 995);
  assert.equal(expectedIdForSlot('lotto535', '2026-11-08', 1, { id: 994, date: '2026-11-07' }), 996);
  assert.equal(expectedIdForSlot('max3dplus', '2026-11-09', 0, { id: 1155, date: '2026-11-06' }), 1156);
  assert.equal(expectedIdForSlot('power655', '2026-11-07', 0, { id: 1421, date: '2026-11-07' }), 1421); // the last known draw itself
  assert.equal(expectedIdForSlot('power655', '2026-11-03', 0, { id: 1421, date: '2026-11-07' }), 1419); // past "không chơi" slot: count back
  assert.equal(expectedIdForSlot('lotto535', '2026-11-07', 0, { id: 994, date: '2026-11-07' }), 993);
  assert.equal(bingoIdToTime(194944), msFromVN('2026-11-07', 6, 6));
  assert.equal(bingoIdToTime(195384), msFromVN('2026-11-09', 18, 18)); // MoMo sold #195384 until ≈18:17
  const b = bingoSlotFor('2026-11-08', '17:30');
  assert.equal(b.drawAt, msFromVN('2026-11-08', 17, 36));
  assert.equal(b.key, String(194944 + 159 + 115));
});

test('planner: default 1,000,000 đ in Nov 2026 = 100 tickets', () => {
  const p = monthPlan(2026, 11, { budget: 1_000_000, buyTime: '17:30', plan: DEFAULT_PLAN });
  const n = Object.fromEntries(Object.entries(p.games).map(([g, v]) => [g, [v!.n, v!.eligible]]));
  assert.deepEqual(n, { bingo18: [30, 30], max3d: [13, 13], max3dpro: [12, 12], power655: [12, 12], mega645: [13, 13], lotto535: [20, 30] });
  assert.equal(p.total, 100);
  assert.ok(Math.abs(p.loss - 623_000) < 1000, `loss ${p.loss}`);
  assert.ok(p.games.lotto535!.slots.every((s) => s.key.endsWith('T21'))); // 13:00 closes 12:30, before the 17:30 session
  const next = nextPlanned('power655', msFromVN('2026-11-08', 10, 0), { budget: 1_000_000, buyTime: '17:30', plan: DEFAULT_PLAN });
  assert.equal(next?.key, '2026-11-10');
});

test('methods: units-digit signal turns on only for a real, stable bias', async () => {
  const { evalMax3dFamily, signalOf } = await import('./methods.ts');
  const { mulberry32 } = await import('./picks.ts');
  const make = (n: number, seed: number, bias: number) => {
    const r = mulberry32(seed);
    return Array.from({ length: n }, (_, i) => ({ id: i + 1, res: Array.from({ length: 20 }, () => {
      const u = r() < bias ? 6 : Math.floor(r() * 10); return `${Math.floor(r() * 10)}${Math.floor(r() * 10)}${u}`; }) }));
  };
  const fair = signalOf(evalMax3dFamily({ max3d: make(800, 1, 0), max3dpro: make(800, 2, 0) }));
  assert.deepEqual(fair, { max3d: null, max3dpro: null });
  const biased = signalOf(evalMax3dFamily({ max3d: make(800, 3, 0.03), max3dpro: make(800, 4, 0.03) }));
  assert.equal(biased.max3d?.unit, 6); assert.equal(biased.max3dpro?.unit, 6);
});

test('settings history: a change in December never re-plans November', async () => {
  const { settingsFor, plannedSlots } = await import('./planner.ts');
  const nov = { budget: 1_000_000, buyTime: '17:30', plan: DEFAULT_PLAN }; const dec = { ...nov, budget: 200_000 };
  const hist = [{ effective_from: '2026-11-01', settings: nov }, { effective_from: '2026-12-03', settings: dec }];
  assert.equal(settingsFor(hist, 2026, 11, dec).budget, 1_000_000);
  assert.equal(settingsFor(hist, 2026, 12, nov).budget, 200_000);
  assert.equal(settingsFor(hist, 2026, 10, dec).budget, 1_000_000); // before the first entry: earliest one
  const slots = plannedSlots('power655', '2026-11-01', '2026-12-31', (y, m) => settingsFor(hist, y, m, dec));
  assert.equal(slots.filter((s) => s.date < '2026-12-01').length, 12); // November keeps its 12 Power tickets
});

test('jackpot EV: fixed RTP + jackpot / odds per 10,000 đ', async () => {
  const { expectedReturn } = await import('./planner.ts');
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.0005, `${a} vs ${b}`);
  near(expectedReturn('power655', null), 0.1345);
  near(expectedReturn('power655', { power655: { jackpot1: 45e9, jackpot2: null } }), 0.1345 + 45e9 / 28_989_675 / 10000); // ≈ 29.0%
  near(expectedReturn('power655', { power655: { jackpot1: 45e9, jackpot2: 3e9 } }), 0.2897 + 3e9 * 6 / 28_989_675 / 10000);
  near(expectedReturn('mega645', { mega645: { jackpot: 12e9 } }), 0.137 + 12e9 / 8_145_060 / 10000); // ≈ 28.4%
  near(expectedReturn('lotto535', { lotto535: { jackpot: 6e9 } }), 0.1735 + 6e9 / 3_895_584 / 10000); // ≈ 32.8%
  near(expectedReturn('max3d', { lotto535: { jackpot: 6e9 } }), 0.546);
});

test('minJackpot: released Power draws hand their budget to the next unplanned draws in priority', () => {
  const s = { budget: 1_000_000, buyTime: '17:30', plan: { ...DEFAULT_PLAN, power655: { on: true, target: null, minJackpot: 40e9 } } };
  const low = { power655: { jackpot1: 30e9, jackpot2: 3e9 } };
  assert.equal(monthPlan(2026, 11, s).total, 100);                                   // no jackpot data: unchanged
  assert.equal(monthPlan(2026, 11, s, { power655: { jackpot1: 50e9, jackpot2: null } }).total, 100);
  assert.equal(monthPlan(2026, 11, s, { power655: { jackpot1: null, jackpot2: null } }).total, 100); // unknown jackpot: play
  const p = monthPlan(2026, 11, s, low);
  assert.equal(p.games.power655!.n, 0); assert.equal(p.games.power655!.released, 12);
  assert.ok(p.games.power655!.slots.every((x) => x.released));
  // Lotto 5/35 had 20 of 30 eligible 21:00 draws; each released Power ticket buys the next unplanned Lotto draw after its own close.
  assert.equal(p.games.lotto535!.n, 29); assert.equal(p.total, 97);
  const lotto = p.games.lotto535!.slots; assert.ok(!lotto.some((x) => x.date === '2026-11-02'), 'nothing was freed before 02/11');
  // Time-dependent jackpots: released only while below the threshold; past decisions never change.
  const jk = (ms: number) => (ms < msFromVN('2026-11-15') ? low : { power655: { jackpot1: 50e9, jackpot2: 3e9 } });
  const q = monthPlan(2026, 11, s, jk);
  assert.deepEqual(q.games.power655!.slots.filter((x) => x.released).map((x) => x.date), ['2026-11-03', '2026-11-05', '2026-11-07', '2026-11-10', '2026-11-12', '2026-11-14']);
  assert.equal(q.games.power655!.n, 6); assert.equal(q.total, 100);
});

test('split draw: splitTickets deterministic, distinct extra picks keyed T21#n, within the remaining budget', async () => {
  const { derivePick } = await import('./picks.ts');
  const jk = (ms: number) => ({ lotto535: { jackpot: 13e9, split_next: msFromVN('2026-11-09') <= ms && ms < msFromVN('2026-11-10') } });
  const s = { budget: 1_050_000, buyTime: '17:30', plan: { ...DEFAULT_PLAN, lotto535: { on: true, target: null, splitTickets: 10 } } };
  const p = monthPlan(2026, 11, s, jk), p2 = monthPlan(2026, 11, s, jk);
  const split = p.games.lotto535!.slots.filter((x) => x.split);
  assert.deepEqual(split.map((x) => x.key), ['2026-11-09T21', ...[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `2026-11-09T21#${n}`)]);
  assert.equal(p.total, 105); assert.equal(p.games.lotto535!.n, 25); assert.deepEqual(p, p2); // paid by Lotto's own later draws
  assert.equal(p.games.lotto535!.slots.filter((x) => !x.split).at(-1)!.date, '2026-11-18');
  const picks = split.map((x) => JSON.stringify(derivePick('lotto535', x.key, { salt: S, avoidPopular: true, hotUnit: null })));
  assert.equal(new Set(picks).size, picks.length);
  assert.equal(monthPlan(2026, 11, { ...s, budget: 1_000_000 }, jk).total, 100);
  // split_next from a crawl applies to the first 21:00 draw after that crawl only
  const at = (ms: number) => ({ at: msFromVN('2026-11-08', 21, 47), lotto535: { jackpot: 13e9, split_next: true } });
  assert.deepEqual(monthPlan(2026, 11, s, at).games.lotto535!.slots.filter((x) => x.split).map((x) => x.date), Array(10).fill('2026-11-09'));
});
