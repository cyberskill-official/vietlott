// node --test lib/*.test.ts — Today rows and ledger on fake data (no network).
import test from 'node:test';
import assert from 'node:assert/strict';
import { msFromVN } from './schedule.ts';
import { DEFAULT_PLAN } from './planner.ts';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'x';
const { todayRows, ledger } = await import('./app.ts');
type LedgerRow = import('./app.ts').LedgerRow;

const base = {
  settings: { salt: 'VF-2026', budget: 1_000_000, buyTime: '17:30', avoidPopular: true, startDate: '2026-11-08', email: null, plan: DEFAULT_PLAN },
  settlements: {}, conflicts: {}, lastSync: null, history: [], jackpotRuns: [],
  signal: { max3d: { unit: 6, weak: true, z: 2.75, pooledZ: 4.3 }, max3dpro: { unit: 6, weak: false, z: 3.43, pooledZ: 4.3 } },
  last: { power655: { draw_id: 1421, draw_date: '2026-11-07' }, mega645: { draw_id: 1585, draw_date: '2026-11-06' }, lotto535: { draw_id: 994, draw_date: '2026-11-07' },
    max3d: { draw_id: 1155, draw_date: '2026-11-06' }, max3dpro: { draw_id: 802, draw_date: '2026-11-07' }, bingo18: { draw_id: 195112, draw_date: '2026-11-07' } },
} as const;

test('Today: next planned slot per game with the fixed pick', () => {
  const rows = todayRows({ ...base, tickets: [] } as any, msFromVN('2026-11-08', 10, 0));
  const by = Object.fromEntries(rows.map((r) => [r.game, r]));
  assert.ok(!by.max3dplus, 'Max 3D+ is off by default');
  assert.ok(rows.every((r, i) => i === 0 || rows[i - 1].slot.closeAt <= r.slot.closeAt), 'sorted by sale close');
  assert.equal(by.power655.slot.key, '2026-11-10'); assert.equal(by.power655.slot.expectedId, 1422);
  assert.deepEqual(by.max3dpro.pick, { a: '156', b: '036' }); // test vector: max3dpro 2026-11-10, units 6
});

test('Ledger: bought ticket costs stake + fee (10.300), planned slot not bought is "không chơi" at 0', () => {
  const t = { id: 'power655_2026-11-10', game: 'power655', draw_key: '2026-11-10', draw_date: '2026-11-10', draw_ti: 0, draw_id: 1422, draw_at: new Date(msFromVN('2026-11-10', 18)).toISOString(),
    pick: { nums: [26, 28, 33, 41, 46, 49] }, method: 'm', stake: 10000, fee: 300, confirmed_at: new Date(msFromVN('2026-11-10', 17, 30)).toISOString(), actual_won: null };
  const ctx = { ...base, tickets: [t], settlements: { [t.id]: { ticket_id: t.id, status: 'settled', prize_label: 'Trúng 3/6', prize_rule: 50000, prize_after_tax: 50000 } } } as any;
  const L = ledger(ctx, msFromVN('2026-11-12', 9, 0));
  assert.equal(L.cost, 10300); assert.equal(L.actual, 50000); assert.equal(L.n.settled, 1);
  const skipped = L.rows.filter((r) => r.kind === 'skipped');
  assert.ok(skipped.length > 0 && skipped.every((r) => r.kind === 'skipped' && !(r.game === 'power655' && r.slot.key === '2026-11-10')));
  assert.ok(skipped.some((r) => r.kind === 'skipped' && r.game === 'mega645' && r.slot.key === '2026-11-08'));
  // ticket bought before close stays on Today after close until the draw
  const rows = todayRows(ctx, msFromVN('2026-11-10', 17, 50));
  assert.equal(rows.find((r) => r.game === 'power655')?.ticket?.id, t.id);
});

test('parseResult: canonical format or null', async () => {
  const { parseResult, icsText } = await import('./app.ts');
  assert.deepEqual(parseResult('power655', '20 6 34 41 49 52 36'), [6, 20, 34, 41, 49, 52, 36]);
  assert.equal(parseResult('power655', '1 12 21 28 30 44'), null);          // 6 numbers: the known mis-crawl shape
  assert.equal(parseResult('power655', '6 20 34 41 49 52 20'), null);       // special repeats a main number
  assert.deepEqual(parseResult('lotto535', '07 09 10 16 19 09'), [7, 9, 10, 16, 19, 9]);
  assert.equal(parseResult('lotto535', '07 09 10 16 19 13'), null);
  assert.equal(parseResult('mega645', '1 2 3 4 5 46'), null);
  assert.deepEqual(parseResult('bingo18', '2,4,6'), [2, 4, 6]);
  const m = '478 131 273 921 479 617 266 626 519 555 548 546 959 827 782 648 151 103 534 523';
  assert.deepEqual(parseResult('max3dpro', m), m.split(' '));
  assert.equal(parseResult('max3d', m.replace('478', '47')), null);
  const ics = icsText({ buyTime: '17:30', email: 'a@b.c' }, 15);
  assert.ok(ics.includes('DTSTART;TZID=Asia/Ho_Chi_Minh:20261108T173000') && ics.includes('TRIGGER:-PT15M') && ics.includes('ATTENDEE:mailto:a@b.c'));
});

test('jackpots: released draws are not "không chơi", split draw shows one row per ticket', () => {
  const run = (date: string, h: number, jackpots: any) => ({ at: msFromVN(date, h), jackpots });
  const plan = { ...DEFAULT_PLAN, power655: { on: true, target: null, minJackpot: 40e9 }, lotto535: { on: true, target: null, splitTickets: 4 } };
  const ctx = { ...base, tickets: [], settings: { ...base.settings, budget: 1_020_000, plan }, jackpotRuns: [
    run('2026-11-01', 7, { power655: { jackpot1: 31e9, jackpot2: 3e9 }, mega645: { jackpot: 20e9 }, lotto535: { jackpot: 7e9, split_next: false } }),
    run('2026-11-09', 7, { power655: { jackpot1: 31e9, jackpot2: 3e9 }, mega645: { jackpot: 20e9 }, lotto535: { jackpot: 12.5e9, split_next: true } }),
  ] } as any;
  const L = ledger(ctx, msFromVN('2026-11-12', 9, 0));
  const skipped = L.rows.filter((r) => r.kind === 'skipped') as Extract<LedgerRow, { kind: 'skipped' }>[];
  assert.ok(!skipped.some((r) => r.game === 'power655'), 'Power draws released by the jackpot rule are not "không chơi"');
  assert.ok(skipped.some((r) => r.game === 'mega645'));
  assert.ok(skipped.filter((r) => r.game === 'lotto535' && r.slot.date === '2026-11-09').length === 4, 'the split draw\'s 4 unbought tickets are "không chơi"');
  const rows = todayRows(ctx, msFromVN('2026-11-09', 10, 0));
  const lotto = rows.filter((r) => r.game === 'lotto535');
  assert.deepEqual(lotto.map((r) => r.slot.key), ['2026-11-09T21', '2026-11-09T21#2', '2026-11-09T21#3', '2026-11-09T21#4']);
  assert.ok(lotto.every((r) => r.slot.split) && new Set(lotto.map((r) => JSON.stringify(r.pick))).size === 4);
  const power = rows.find((r) => r.game === 'power655')!;
  assert.ok(power.slot.released && power.jackpots?.power655?.jackpot1 === 31e9);
});
