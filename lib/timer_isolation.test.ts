import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { msFromVN } from './schedule.ts';
import { DEFAULT_PLAN } from './planner.ts';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'x';
const { useNow } = await import('../app/hooks.ts');
const { todayRows, monthRows, ledger } = await import('./app.ts');

const base = {
  settings: { salt: 'VF-2026', budget: 1_000_000, buyTime: '17:30', avoidPopular: true, startDate: '2026-11-08', email: null, plan: DEFAULT_PLAN },
  settlements: {}, lastSync: null, history: [], jackpotRuns: [],
  signal: { max3d: { unit: 6, weak: true, z: 2.75, pooledZ: 4.3 }, max3dpro: { unit: 6, weak: false, z: 3.43, pooledZ: 4.3 } },
  last: { power655: { draw_id: 1421, draw_date: '2026-11-07' }, mega645: { draw_id: 1585, draw_date: '2026-11-06' }, lotto535: { draw_id: 994, draw_date: '2026-11-07' },
    max3d: { draw_id: 1155, draw_date: '2026-11-06' }, max3dpro: { draw_id: 802, draw_date: '2026-11-07' }, bingo18: { draw_id: 195112, draw_date: '2026-11-07' } },
} as const;

test('useNow: default interval parameter is 60000ms', () => {
  assert.equal(typeof useNow, 'function');
  const fnStr = useNow.toString();
  assert.ok(fnStr.includes('60000') || fnStr.includes('60_000'), 'useNow defaults to 60000ms');
});

test('app/clock.tsx: accepts target closing timestamp and manages internal 1-second tick interval', () => {
  const clockSource = fs.readFileSync(path.resolve('app/clock.tsx'), 'utf-8');
  assert.ok(clockSource.includes('target?: number'), 'Clock accepts target prop');
  assert.ok(clockSource.includes('onExpire?: () => void'), 'Clock accepts onExpire callback');
  assert.ok(clockSource.includes('hết hạn'), 'Clock handles expiration with "hết hạn"');
  assert.ok(clockSource.includes('setTimeout') || clockSource.includes('setInterval'), 'Clock manages its own internal tick');
  assert.ok(clockSource.includes('onExpireRef.current?.()') || clockSource.includes('onExpire?.()'), 'Clock calls onExpire when reaching zero');
});

test('Plan & Results memoization contracts', () => {
  const ctx = { ...base, tickets: [] } as any;
  const now1 = msFromVN('2026-11-10', 10, 0);
  const now2 = now1 + 500; // 500ms later (within the same minute)

  // todayRows output only needs recomputation when minute boundary or tickets change
  const rows1 = todayRows(ctx, now1);
  const rows2 = todayRows(ctx, now2);
  assert.deepEqual(rows1, rows2, 'todayRows produce identical rows within the same minute');

  // monthRows is independent of second ticks
  const m1 = monthRows(ctx, 2026, 11);
  const m2 = monthRows(ctx, 2026, 11);
  assert.deepEqual(m1, m2, 'monthRows is identical and independent of now');

  // ledger totals only depend on ctx and minuteNow
  const L1 = ledger(ctx, now1);
  const L2 = ledger(ctx, now2);
  assert.equal(L1.cost, L2.cost);
  assert.equal(L1.actual, L2.actual);
  assert.equal(L1.net, L2.net);
});
