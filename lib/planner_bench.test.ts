import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import type { Ctx, Ticket } from './app.ts';
import type { Pick } from './picks.ts';
import {
  DEFAULT_PLAN,
  expectedReturn,
  isSplitDraw,
  plannedSlots,
  type SettingsHistory,
} from './planner.ts';
import { GAME_ORDER, GAMES, msFromVN, pad } from './schedule.ts';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'x';

const { monthRows, ledger, ticketIndex, ticketFor, jackpotsAt, planFor } =
  await import('./app.ts');

const baseCtx: Ctx = {
  user: null,
  profile: { nickname: null, share_wins: false },
  feed: [],
  settings: {
    salt: 'VF-2026',
    budget: 1_000_000,
    buyTime: '17:30',
    avoidPopular: true,
    startDate: '2026-11-01',
    email: null,
    reminderMin: 15,
    pauseUntil: null,
    plan: DEFAULT_PLAN,
  },
  history: [],
  favorites: [],
  tickets: [],
  settlements: {},
  lastSync: null,
  signal: {
    max3d: { unit: 6, weak: true, z: 2.75, pooledZ: 4.3 },
    max3dpro: { unit: 6, weak: false, z: 3.43, pooledZ: 4.3 },
    lotto535: { special: 7, ratio: 0.05 },
  },
  last: {
    power655: { draw_id: 1421, draw_date: '2026-11-07' },
    mega645: { draw_id: 1585, draw_date: '2026-11-06' },
    lotto535: { draw_id: 994, draw_date: '2026-11-07' },
    max3d: { draw_id: 1155, draw_date: '2026-11-06' },
    max3dpro: { draw_id: 802, draw_date: '2026-11-07' },
    bingo18: { draw_id: 195112, draw_date: '2026-11-07' },
  },
  jackpotRuns: [],
};

/** Reference monthRows generator using multi-pass plannedSlots (the unoptimized baseline). */
function referenceMonthRows(ctx: Ctx, y: number, m: number) {
  const jk = jackpotsAt(ctx);
  const from = `${y}-${pad(m)}-01`;
  const to = `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
  const rows = GAME_ORDER.flatMap((g) =>
    plannedSlots(g, from, to, planFor(ctx), jk).map((slot) => {
      const ticket = ticketFor(ctx, g, slot.key);
      const jAt = jk(slot.closeAt);
      const split =
        !!slot.split || isSplitDraw(g, slot.date, slot.ti, slot.closeAt, jAt);
      const rtp = expectedReturn(g, jAt, split, slot.date);
      return { game: g, slot, rtp, ticket, jackpots: jAt };
    }),
  );
  const seen = new Set(rows.map((r) => `${r.game}|${r.slot.key}`));
  for (const t of ctx.tickets ?? []) {
    if (
      t.draw_date >= from &&
      t.draw_date <= to &&
      !seen.has(`${t.game}|${t.draw_key}`)
    ) {
      const drawAt = Date.parse(t.draw_at);
      const closeAt = drawAt - GAMES[t.game].cutoffMin * 60_000;
      const jAt = jk(closeAt) ?? jk(drawAt);
      const split =
        (t.game === 'lotto535' && t.draw_key.includes('T21#')) ||
        isSplitDraw(t.game, t.draw_date, t.draw_ti, closeAt, jAt);
      rows.push({
        game: t.game,
        slot: {
          game: t.game,
          date: t.draw_date,
          ti: t.draw_ti,
          drawAt,
          closeAt,
          key: t.draw_key,
          expectedId: t.draw_id,
        },
        rtp: expectedReturn(t.game, jAt, split, t.draw_date),
        ticket: t,
        jackpots: jAt,
      });
    }
  }
  return rows.sort(
    (a, b) =>
      a.slot.drawAt - b.slot.drawAt ||
      a.slot.key.length - b.slot.key.length ||
      (a.slot.key < b.slot.key ? -1 : 1),
  );
}

test('Static contract: monthRows imports and executes monthPlan once directly', () => {
  const appSource = fs.readFileSync(
    new URL('./app.ts', import.meta.url),
    'utf-8',
  );

  // Verify monthPlan is imported from planner.ts
  assert.match(
    appSource,
    /import\s+\{[^}]*monthPlan[^}]*\}\s+from\s+['"]\.\/planner(\.ts)?['"]/,
    'lib/app.ts must import monthPlan from ./planner.ts',
  );

  // Extract monthRows function implementation
  const start = appSource.indexOf('export function monthRows(');
  assert.ok(start !== -1, 'monthRows function must exist in lib/app.ts');
  const end = appSource.indexOf('export const ticketFor =');
  const monthRowsBody = appSource.slice(start, end);

  // Must call monthPlan directly inside monthRows
  assert.ok(
    monthRowsBody.includes('monthPlan('),
    'monthRows must call monthPlan directly',
  );

  // Must NOT call plannedSlots inside monthRows
  assert.ok(
    !monthRowsBody.includes('plannedSlots('),
    'monthRows must not call plannedSlots (to avoid redundant multi-game passes)',
  );

  // Must extract planned slots directly from plan.games[g]?.slots
  assert.match(
    monthRowsBody,
    /plan\.games\[g\]\?\.slots/,
    'monthRows must extract slots directly from plan.games[g]?.slots',
  );

  // Must use ticket indexing
  assert.ok(
    monthRowsBody.includes('ticketIndex(') ||
      monthRowsBody.includes('ticketsByKey'),
    'monthRows must use ticket indexing',
  );
});

test('Static contract: ledger uses ticket indexing instead of linear scan', () => {
  const appSource = fs.readFileSync(
    new URL('./app.ts', import.meta.url),
    'utf-8',
  );
  const start = appSource.indexOf('export function ledger(');
  assert.ok(start !== -1, 'ledger function must exist in lib/app.ts');
  const end = appSource.indexOf('export type TicketStatusFilter');
  const ledgerBody = appSource.slice(start, end);

  assert.ok(
    ledgerBody.includes('ticketIndex('),
    'ledger must build indexed ticket map using ticketIndex',
  );
  assert.ok(
    !ledgerBody.includes('ticketFor(ctx, g, slot.key)'),
    'ledger must not call ticketFor in slot loop',
  );
});

test('Dynamic execution: monthPlan runs exactly once per month in monthRows', () => {
  let settingsAccessCount = 0;
  const trackingHistory = [
    {
      effective_from: '2026-11-01',
      get settings() {
        settingsAccessCount++;
        return baseCtx.settings;
      },
    },
  ];

  const testCtx: Ctx = {
    ...baseCtx,
    history: trackingHistory as unknown as SettingsHistory,
  };

  // Calling monthRows for 2026-11
  const rows = monthRows(testCtx, 2026, 11);
  assert.ok(rows.length > 0, 'monthRows should return rows');
  assert.equal(
    settingsAccessCount,
    1,
    `settingsFor in monthRows should only be resolved once per month, got ${settingsAccessCount}`,
  );
});

test('ticketIndex: constant-time lookup map construction and edge cases', () => {
  // Empty list
  const emptyMap = ticketIndex([]);
  assert.equal(emptyMap.size, 0);
  assert.equal(emptyMap.get('power655|2026-11-10T18'), undefined);

  // Multiple tickets with unique keys
  const t1: Ticket = {
    id: 'power655_2026-11-10T18_user1',
    game: 'power655',
    draw_key: '2026-11-10T18',
    draw_date: '2026-11-10',
    draw_ti: 1,
    draw_id: 1422,
    draw_at: '2026-11-10T11:00:00.000Z',
    pick: { nums: [1, 2, 3, 4, 5, 6] },
    method: 'Chọn ngẫu nhiên',
    stake: 10000,
    fee: 0,
    confirmed_at: '2026-11-10T09:00:00.000Z',
    actual_won: null,
  };
  const t2: Ticket = {
    ...t1,
    id: 'mega645_2026-11-11T18_user1',
    game: 'mega645',
    draw_key: '2026-11-11T18',
    draw_date: '2026-11-11',
  };

  const map = ticketIndex([t1, t2]);
  assert.equal(map.size, 2);
  assert.equal(map.get('power655|2026-11-10T18'), t1);
  assert.equal(map.get('mega645|2026-11-11T18'), t2);
  assert.equal(map.get('power655|unknown'), undefined);

  // Duplicate key preserves first match (exact parity with Array.prototype.find)
  const t1Duplicate: Ticket = { ...t1, stake: 20000 };
  const mapWithDup = ticketIndex([t1, t1Duplicate]);
  assert.equal(mapWithDup.size, 1);
  assert.equal(mapWithDup.get('power655|2026-11-10T18')?.stake, 10000);
});

test('Parity: monthRows matches reference output across various ticket configurations', () => {
  // Scenario 1: Empty tickets
  const ctxEmpty: Ctx = { ...baseCtx, tickets: [] };
  const rowsEmpty = monthRows(ctxEmpty, 2026, 11);
  const refEmpty = referenceMonthRows(ctxEmpty, 2026, 11);
  assert.equal(rowsEmpty.length, refEmpty.length);
  for (let i = 0; i < rowsEmpty.length; i++) {
    assert.equal(rowsEmpty[i].game, refEmpty[i].game);
    assert.equal(rowsEmpty[i].slot.key, refEmpty[i].slot.key);
    assert.equal(rowsEmpty[i].slot.drawAt, refEmpty[i].slot.drawAt);
    assert.equal(rowsEmpty[i].ticket, null);
    assert.equal(rowsEmpty[i].rtp, refEmpty[i].rtp);
  }

  // Scenario 2: With on-plan bought ticket
  const powerRow = rowsEmpty.find((r) => r.game === 'power655');
  assert.ok(powerRow, 'Expected power655 row in rowsEmpty');
  const targetSlot = powerRow.slot;
  const boughtTicket: Ticket = {
    id: `power655_${targetSlot.key}_u1`,
    game: 'power655',
    draw_key: targetSlot.key,
    draw_date: targetSlot.date,
    draw_ti: targetSlot.ti,
    draw_id: targetSlot.expectedId ?? null,
    draw_at: new Date(targetSlot.drawAt).toISOString(),
    pick: { nums: [1, 2, 3, 4, 5, 6] },
    method: 'Tự chọn',
    stake: 10000,
    fee: 300,
    confirmed_at: '2026-11-02T10:00:00.000Z',
    actual_won: null,
  };

  // Scenario 3: With off-plan ticket (date/slot outside plan)
  const offPlanTicket: Ticket = {
    id: 'max3d_2026-11-15T18_offplan_u1',
    game: 'max3d',
    draw_key: '2026-11-15T18_extra',
    draw_date: '2026-11-15',
    draw_ti: 1,
    draw_id: 9999,
    draw_at: '2026-11-15T11:00:00.000Z',
    pick: { nums: [123, 456] } as unknown as Pick,
    method: 'Tự chọn',
    stake: 20000,
    fee: 0,
    confirmed_at: '2026-11-15T09:00:00.000Z',
    actual_won: null,
  };

  // Scenario 4: Split draw tickets for Lotto 5/35 (#2, #3)
  const splitTicket1: Ticket = {
    id: 'lotto535_2026-11-20T21_u1',
    game: 'lotto535',
    draw_key: '2026-11-20T21',
    draw_date: '2026-11-20',
    draw_ti: 1,
    draw_id: 1010,
    draw_at: '2026-11-20T14:00:00.000Z',
    pick: { nums: [1, 2, 3, 4, 5], special: 7 } as unknown as Pick,
    method: 'Ngày chia giải: số đặc biệt 07',
    stake: 10000,
    fee: 0,
    confirmed_at: '2026-11-20T10:00:00.000Z',
    actual_won: null,
  };
  const splitTicket2: Ticket = {
    ...splitTicket1,
    id: 'lotto535_2026-11-20T21#2_u1',
    draw_key: '2026-11-20T21#2',
  };

  const ctxFull: Ctx = {
    ...baseCtx,
    tickets: [boughtTicket, offPlanTicket, splitTicket1, splitTicket2],
  };

  const rowsFull = monthRows(ctxFull, 2026, 11);
  const refFull = referenceMonthRows(ctxFull, 2026, 11);

  assert.equal(
    rowsFull.length,
    refFull.length,
    'Row counts must match exactly',
  );
  for (let i = 0; i < rowsFull.length; i++) {
    const actual = rowsFull[i];
    const expected = refFull[i];
    assert.equal(actual.game, expected.game);
    assert.equal(actual.slot.key, expected.slot.key);
    assert.equal(actual.slot.drawAt, expected.slot.drawAt);
    assert.equal(actual.rtp, expected.rtp);
    assert.equal(actual.ticket?.id, expected.ticket?.id);
  }

  // Verify off-plan ticket is present and sorted correctly
  const foundOffPlan = rowsFull.find(
    (r) => r.slot.key === '2026-11-15T18_extra',
  );
  assert.ok(foundOffPlan, 'Off-plan ticket must be present in monthRows');
  assert.equal(foundOffPlan.ticket?.id, offPlanTicket.id);

  // Verify split tickets match
  const foundSplit1 = rowsFull.find((r) => r.slot.key === '2026-11-20T21');
  const foundSplit2 = rowsFull.find((r) => r.slot.key === '2026-11-20T21#2');
  assert.ok(foundSplit1, 'Base split ticket must be present');
  assert.ok(foundSplit2, 'Additional split ticket #2 must be present');
  assert.equal(foundSplit1.ticket?.id, splitTicket1.id);
  assert.equal(foundSplit2.ticket?.id, splitTicket2.id);
});

test('Performance benchmark: ticketIndex scales linearly and ledger executes in O(1) per slot', () => {
  // Generate 2,000 synthetic tickets across multiple games
  const tickets: Ticket[] = [];
  const games = GAME_ORDER;
  for (let i = 0; i < 2000; i++) {
    const game = games[i % games.length];
    const day = (i % 28) + 1;
    const dateStr = `2026-11-${pad(day)}`;
    const key = `${dateStr}T18_${i}`;
    tickets.push({
      id: `${game}_${key}_user1`,
      game,
      draw_key: key,
      draw_date: dateStr,
      draw_ti: 1,
      draw_id: 1000 + i,
      draw_at: `${dateStr}T11:00:00.000Z`,
      pick: { nums: [1, 2, 3, 4, 5, 6] },
      method: 'Chọn ngẫu nhiên',
      stake: 10000,
      fee: 0,
      confirmed_at: `${dateStr}T09:00:00.000Z`,
      actual_won: null,
    });
  }

  const ctxLarge: Ctx = {
    ...baseCtx,
    tickets,
  };

  // Warm up JIT
  ticketIndex(tickets);

  // Benchmark ticketIndex
  const t0 = performance.now();
  const index = ticketIndex(tickets);
  const tIndex = performance.now() - t0;
  assert.equal(index.size, 2000);
  assert.ok(
    tIndex < 50,
    `ticketIndex on 2,000 tickets took ${tIndex.toFixed(2)}ms, expected < 50ms`,
  );

  // Warm up JIT
  monthRows(ctxLarge, 2026, 11);

  // Benchmark monthRows with 2,000 tickets
  const t1 = performance.now();
  const rows = monthRows(ctxLarge, 2026, 11);
  const tMonthRows = performance.now() - t1;
  assert.ok(rows.length > 0);
  assert.ok(
    tMonthRows < 500,
    `monthRows with 2,000 tickets took ${tMonthRows.toFixed(2)}ms, expected < 500ms`,
  );

  // Benchmark ledger with 2,000 tickets
  const now = msFromVN('2026-11-20', 12, 0);
  ledger(ctxLarge, now);
  const t2 = performance.now();
  const led = ledger(ctxLarge, now);
  const tLedger = performance.now() - t2;
  assert.ok(led.rows.length >= 2000);
  assert.ok(
    tLedger < 500,
    `ledger with 2,000 tickets took ${tLedger.toFixed(2)}ms, expected < 500ms`,
  );
});
