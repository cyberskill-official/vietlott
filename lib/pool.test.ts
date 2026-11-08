// node --test lib/*.test.ts — pool split rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { myPoolTotals, poolDraws, type PoolTicket } from './pool.ts';

const at = '2026-11-10T11:00:00Z';
const t = (member: string, got: number, mine = false, draw_at = at): PoolTicket => ({
  member, mine, nickname: member, game: 'power655', draw_id: 1422, draw_key: '2026-11-10', draw_at, numbers: { nums: [1, 2, 3, 4, 5, 6] },
  stake: 10000, status: 'settled', prize_label: null, prize_after_tax: got, actual_won: null, got,
});

test('Pool: 2 people contribute 1 and 2 tickets, one ticket wins 300.000 → 100.000 / 200.000', () => {
  const [d] = poolDraws([t('a', 0, true), t('b', 300_000), t('b', 0)]);
  assert.equal(d.total, 300_000); assert.equal(d.tickets, 3);
  const by = Object.fromEntries(d.shares.map((s) => [s.member, s.share]));
  assert.deepEqual(by, { a: 100_000, b: 200_000 });
  assert.deepEqual(myPoolTotals([d]), { share: 100_000, won: 0 });
});

test('Pool: no contributed tickets → nothing to split; draws are split separately', () => {
  assert.deepEqual(poolDraws([]), []);
  const ds = poolDraws([t('a', 50_000, true), t('b', 0, false, '2026-11-12T11:00:00Z')]);
  assert.equal(ds.length, 2); assert.equal(ds[0].at, '2026-11-12T11:00:00Z');
  assert.deepEqual(myPoolTotals(ds), { share: 50_000, won: 50_000 }); // b had no ticket in a's draw, so gets nothing from it
});
