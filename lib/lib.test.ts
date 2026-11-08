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
  assert.equal(expectedIdForSlot('power655', '2026-11-07', 0, { id: 1421, date: '2026-11-07' }), null);
  assert.equal(bingoIdToTime(194944), msFromVN('2026-11-07', 6, 0));
  const b = bingoSlotFor('2026-11-08', '17:30');
  assert.equal(b.drawAt, msFromVN('2026-11-08', 17, 36));
  assert.equal(b.key, String(194944 + 159 + 116));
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
