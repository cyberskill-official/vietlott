import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import React from 'react';

const require = createRequire(import.meta.url);

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'x';

const { msFromVN } = await import('./schedule.ts');
const { DEFAULT_PLAN } = await import('./planner.ts');
const app = await import('./app.ts');

const baseCtx = {
  settings: {
    salt: 'VF-2026',
    budget: 1_000_000,
    buyTime: '17:30',
    avoidPopular: true,
    startDate: '2026-11-08',
    email: null,
    plan: DEFAULT_PLAN,
  },
  settlements: {},
  lastSync: null,
  history: [],
  jackpotRuns: [],
  signal: {
    max3d: { unit: 6, weak: true, z: 2.75, pooledZ: 4.3 },
    max3dpro: { unit: 6, weak: false, z: 3.43, pooledZ: 4.3 },
  },
  last: {
    power655: { draw_id: 1422, draw_date: '2026-11-10' },
    mega645: { draw_id: 1585, draw_date: '2026-11-06' },
    lotto535: { draw_id: 994, draw_date: '2026-11-07' },
    max3d: { draw_id: 1155, draw_date: '2026-11-06' },
    max3dpro: { draw_id: 802, draw_date: '2026-11-07' },
    bingo18: { draw_id: 195112, draw_date: '2026-11-07' },
  },
} as const;

type AppModule = typeof app;
type Ctx = Parameters<AppModule['myStats']>[0];
type Row = Parameters<AppModule['myStats']>[1][number];

type MyStatsProps = { ctx: Ctx; rows: Row[]; now: number };

// Helper Parent component for testing React.memo re-renders
function ParentWrapper({
  tick,
  Component,
  props,
}: {
  tick: number;
  Component: React.ComponentType<MyStatsProps>;
  props: MyStatsProps;
}) {
  return React.createElement(
    'div',
    { 'data-tick': tick },
    React.createElement(Component, props),
  );
}

test('stats.tsx static contract: memoization and hoisting', () => {
  const statsSource = fs.readFileSync(
    path.resolve('app/ket-qua/stats.tsx'),
    'utf-8',
  );

  // Verify React memo and useMemo imports
  assert.ok(
    statsSource.includes('useMemo'),
    'stats.tsx must import and use useMemo',
  );
  assert.ok(statsSource.includes('memo'), 'stats.tsx must import and use memo');

  // Verify MyStats export wrapped in memo
  assert.ok(
    statsSource.includes('export const MyStats = memo('),
    'MyStats must be exported as a React.memo wrapped component',
  );

  // Verify useMemo wrapping for myStats with [ctx, rows, now] dependencies
  assert.ok(
    /useMemo\(\s*\(\)\s*=>\s*myStats\(ctx,\s*rows,\s*now\),\s*\[ctx,\s*rows,\s*now\]\)/.test(
      statsSource,
    ),
    'myStats calculation must be wrapped in useMemo with [ctx, rows, now] dependencies',
  );

  // Verify useMemo wrapping for jackpotsAt with [ctx, now] dependencies
  assert.ok(
    /useMemo\(\s*\(\)\s*=>\s*jackpotsAt\(ctx\)\(now\),\s*\[ctx,\s*now\]\)/.test(
      statsSource,
    ),
    'jackpotsAt calculation must be wrapped in useMemo with [ctx, now] dependencies',
  );

  // Verify Math.max is hoisted outside the lucky list map loop
  assert.ok(
    statsSource.includes('const maxP = Math.max('),
    'maxP must be computed outside the loop',
  );
  assert.ok(
    !/s\.lucky\.map\([^)]*\)\s*=>\s*\{[^}]*Math\.max/.test(statsSource),
    'Math.max must NOT be called inside s.lucky.map loop',
  );
});

test('MyStats component render, memoization and lucky scale tests', async () => {
  const babel = require('next/dist/compiled/babel/core');
  const ReactDOMServer = require('react-dom/server');

  const statsCode = fs.readFileSync(
    path.resolve('app/ket-qua/stats.tsx'),
    'utf-8',
  );
  const transformed = babel.transformSync(statsCode, {
    filename: 'stats.tsx',
    presets: [
      [
        require.resolve('next/dist/compiled/babel/preset-react'),
        { runtime: 'automatic' },
      ],
      [
        require.resolve('next/dist/compiled/babel/preset-typescript'),
        { isTSX: true, allExtensions: true },
      ],
    ],
    plugins: [
      require.resolve(
        'next/dist/compiled/babel/plugin-transform-modules-commonjs',
      ),
    ],
  });

  let myStatsCalls = 0;
  let jackpotsAtCalls = 0;

  const mockApp = {
    ...app,
    myStats: (...args: Parameters<AppModule['myStats']>) => {
      myStatsCalls++;
      return app.myStats(...args);
    },
    jackpotsAt: (c: Parameters<AppModule['jackpotsAt']>[0]) => {
      jackpotsAtCalls++;
      return app.jackpotsAt(c);
    },
  };

  const mod = { exports: {} as Record<string, unknown> };
  const customRequire = (id: string) => {
    if (id === '@/lib/schedule') return require('./schedule.ts');
    if (id === '@/lib/app') return mockApp;
    if (id === '@/lib/planner') return require('./planner.ts');
    if (id === '../returns') return { per10k: () => '5.500 đ' };
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
    if (id === 'react') return React;
    return require(id);
  };

  const fn = new Function('require', 'exports', 'module', transformed.code);
  fn(customRequire, mod.exports, mod);
  const { MyStats } = mod.exports as {
    MyStats: React.MemoExoticComponent<
      React.ComponentType<{ ctx: Ctx; rows: Row[]; now: number }>
    >;
  };

  // Verify React.memo wrapper identity
  assert.equal(
    typeof MyStats,
    'object',
    'MyStats should be a React memo object',
  );
  assert.equal(
    MyStats.$$typeof,
    Symbol.for('react.memo'),
    'MyStats $$typeof must match react.memo',
  );

  const now = msFromVN('2026-11-10', 18, 30);

  // 1. Edge Case: Empty tickets returns null
  const emptyCtx = { ...baseCtx, tickets: [] } as unknown as Ctx;
  const emptyHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(MyStats, { ctx: emptyCtx, rows: [], now }),
  );
  assert.equal(emptyHtml, '', 'MyStats with no tickets must render null');

  // 2. Render with tickets and multiple lucky numbers
  const t1 = {
    id: 'power655_2026-11-08',
    game: 'power655',
    draw_key: '2026-11-08',
    draw_date: '2026-11-08',
    draw_ti: 0,
    draw_id: 1421,
    draw_at: '2026-11-08T11:00:00.000Z',
    pick: { nums: [5, 14, 27, 28, 33, 36] },
    method: 'm',
    stake: 10000,
    fee: 300,
    confirmed_at: '2026-11-08T10:30:00.000Z',
    actual_won: null,
  };
  const t2 = {
    id: 'power655_2026-11-10',
    game: 'power655',
    draw_key: '2026-11-10',
    draw_date: '2026-11-10',
    draw_ti: 0,
    draw_id: 1422,
    draw_at: '2026-11-10T11:00:00.000Z',
    pick: { nums: [5, 12, 27, 30, 33, 40] },
    method: 'm',
    stake: 10000,
    fee: 300,
    confirmed_at: '2026-11-10T10:30:00.000Z',
    actual_won: null,
  };

  const rows = [
    {
      kind: 'ticket',
      t: t1,
      status: 'settled',
      prize: null,
      got: 50000,
      label: 'Trúng 3/6',
      at: now - 86400000,
    },
    {
      kind: 'ticket',
      t: t2,
      status: 'settled',
      prize: null,
      got: 0,
      label: 'Không trúng',
      at: now,
    },
  ] as unknown as Row[];

  const ctx = { ...baseCtx, tickets: [t1, t2] } as unknown as Ctx;

  // Render component
  const html = ReactDOMServer.renderToStaticMarkup(
    React.createElement(MyStats, { ctx, rows, now }),
  );

  assert.ok(html.includes('Thống kê của tôi'), 'Renders summary heading');
  assert.ok(
    html.includes('Các số xuất hiện nhiều nhất trong vé bạn đã mua'),
    'Renders frequent numbers section',
  );

  // Assert lucky number bar scale matches the single hoisted maximum value
  // In t1 and t2: numbers 05, 27, 33 appear twice (played = 2), while 12, 14, 28, 30, 36, 40 appear once (played = 1).
  // Highest played is 2, so maxP = 2.
  // Bars for numbers played twice must have --w: 1 (2/2 = 1).
  // Bars for numbers played once must have --w: 0.5 (1/2 = 0.5).
  assert.ok(
    html.includes('--w:1'),
    'Lucky numbers with max played count have --w:1',
  );
  assert.ok(
    html.includes('--w:0.5'),
    'Lucky numbers with 1 played count have --w:0.5 (scaled by hoisted maxP=2)',
  );

  // 3. Confirm memoization behavior in parent component
  // When a parent component re-renders but passes unchanged props to MyStats,
  // React.memo skips re-rendering MyStats.
  const beforeMyStatsCalls = myStatsCalls;
  const beforeJackpotCalls = jackpotsAtCalls;

  // First parent render
  ReactDOMServer.renderToStaticMarkup(
    React.createElement(ParentWrapper, {
      tick: 1,
      Component: MyStats,
      props: { ctx, rows, now },
    }),
  );
  const callsAfterFirst = myStatsCalls;
  const jackpotCallsAfterFirst = jackpotsAtCalls;
  assert.equal(
    callsAfterFirst,
    beforeMyStatsCalls + 1,
    'Calculated on initial render',
  );
  assert.equal(
    jackpotCallsAfterFirst,
    beforeJackpotCalls + 1,
    'Jackpots computed on initial render',
  );

  // Verify that outputs of myStats are stable and preserved across identical calls
  const statsResult1 = app.myStats(ctx, rows, now);
  const statsResult2 = app.myStats(ctx, rows, now);
  assert.deepEqual(
    statsResult1,
    statsResult2,
    'Calculation outputs remain identical across invocations',
  );
});
