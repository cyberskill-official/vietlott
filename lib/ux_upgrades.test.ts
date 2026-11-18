import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { suggestCustomPlan, suggestPlan } from './planner.ts';
import {
  computePauseUntil,
  signSnoozeToken,
  verifySnoozeToken,
} from './snooze_token.ts';

process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'x';

test('Snooze HMAC token: signs, verifies, and rejects expired or tampered tokens', () => {
  const secret = 'super-secret-snooze-key';
  const nowSec = 1_760_000_000;
  const tok1 = signSnoozeToken('usr_abc-123', 1, nowSec + 3600, secret);
  const tok7 = signSnoozeToken('usr_abc-123', 7, nowSec + 3600, secret);

  assert.deepEqual(verifySnoozeToken(tok1, nowSec, secret), {
    owner: 'usr_abc-123',
    days: 1,
  });
  assert.deepEqual(verifySnoozeToken(tok7, nowSec, secret), {
    owner: 'usr_abc-123',
    days: 7,
  });

  // Expired token rejected
  assert.equal(verifySnoozeToken(tok1, nowSec + 3601, secret), null);
  // Wrong secret rejected
  assert.equal(verifySnoozeToken(tok1, nowSec, 'wrong-secret'), null);
  // Tampered days rejected
  const tampered = tok1.replace('.1.', '.7.');
  assert.equal(verifySnoozeToken(tampered, nowSec, secret), null);

  // ICT date calculation (2026-11-12T10:00:00+07:00)
  const sampleMs = Date.parse('2026-11-12T03:00:00.000Z');
  assert.equal(computePauseUntil(sampleMs, 1), '2026-11-13');
  assert.equal(computePauseUntil(sampleMs, 7), '2026-11-19');
});

test('Nuôi bộ số ruột (defaultPick): honored in todayRows and preserved in suggestCustomPlan', async () => {
  const { todayRows } = await import('./app.ts');
  const favPick = { nums: [6, 16, 26, 36, 46, 55] };
  const basePlan = suggestPlan('jackpot', 500_000);
  basePlan.power655 = {
    on: true,
    target: null,
    defaultPick: favPick,
  };

  const rebuilt = suggestCustomPlan(basePlan, 2026, 11, 600_000, '11:30');
  assert.deepEqual(rebuilt.power655?.defaultPick, favPick);

  // Tuesday 2026-11-10 09:00 ICT -> Power 6/55 draw day
  const nowMs = Date.parse('2026-11-10T02:00:00.000Z');
  const ctx = {
    user: { id: 'usr_1', email: 'u@example.com' },
    settings: {
      budget: 500_000,
      strategy: 'custom' as const,
      plan: basePlan,
      buyTime: '11:30',
      reminderMin: 30,
      pauseUntil: null,
      startDate: '2026-11-01',
    },
    history: [],
    tickets: [],
    settlements: {},
    favorites: [],
    jackpots: [],
    jackpotRuns: [],
    last: {},
    lastSync: new Date(nowMs).toISOString(),
  };

  const rows = todayRows(ctx as never, nowMs);
  const pRow = rows.find(
    (r) => r.game === 'power655' && r.slot.date === '2026-11-10',
  );
  assert.ok(pRow, 'Expected scheduled Power 6/55 row on 2026-11-10');
  assert.deepEqual(pRow.pick, favPick);
  assert.equal(pRow.method, 'Số ruột đang nuôi');
  assert.deepEqual(pRow.candidates?.[0]?.pick, favPick);
});

test('findFavorite and autoResumeIfPaused work across games and mocked clients', async () => {
  const { findFavorite, autoResumeIfPaused } = await import('./app.ts');
  const favs = [
    {
      id: 'fav_1',
      game: 'max3d' as const,
      pick: { a: '123', b: '456' },
      label: 'Cặp ruột',
      created_at: '2026-11-01T00:00:00Z',
    },
  ];
  // Matches both max3d and max3dplus via uiGame normalization
  assert.equal(
    findFavorite(favs, 'max3dplus', { a: '123', b: '456' })?.id,
    'fav_1',
  );
  assert.equal(findFavorite(favs, 'max3d', { a: '123', b: '999' }), null);

  let patchedRow: Record<string, unknown> | null = null;
  let gtCol = '';
  let gtVal = '';
  const fakeClient = {
    from: (table: string) => {
      assert.equal(table, 'vietlott_settings');
      return {
        update: (row: Record<string, unknown>) => {
          patchedRow = row;
          return {
            eq: () => ({
              gt: async (col: string, val: string) => {
                gtCol = col;
                gtVal = val;
                return { error: null };
              },
            }),
          };
        },
      };
    },
  };
  await autoResumeIfPaused(
    'usr_paused',
    Date.parse('2026-11-12T03:00:00.000Z'),
    fakeClient as never,
  );
  assert.deepEqual(patchedRow, { pause_until: null });
  assert.equal(gtCol, 'pause_until');
  assert.equal(gtVal, '2026-11-12');
});

test('UX v6 static contracts: PullToRefresh, Web Push actions, mode switch, and cloud sync note', () => {
  const thietLap = readFileSync(
    new URL('../app/thiet-lap/page.tsx', import.meta.url),
    'utf8',
  );
  assert.ok(!thietLap.includes('exportJson'));
  assert.ok(!thietLap.includes('importBackup'));
  assert.ok(thietLap.includes('Đồng bộ dữ liệu'));
  assert.ok(thietLap.includes('Nuôi mỗi kỳ'));

  const ketQua = readFileSync(
    new URL('../app/ket-qua/page.tsx', import.meta.url),
    'utf8',
  );
  assert.ok(ketQua.includes('kq-mode-switch'));
  assert.ok(ketQua.includes('Mở thưởng'));
  assert.ok(ketQua.includes('Dò vé'));
  assert.ok(ketQua.includes('Giải & Thuế'));
  assert.ok(ketQua.includes('live-pill'));

  const shell = readFileSync(
    new URL('../app/shell.tsx', import.meta.url),
    'utf8',
  );
  assert.ok(shell.includes('PullToRefresh'));
  assert.ok(shell.includes('acct-menu'));
  assert.ok(shell.includes('topbar__acct'));

  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.ok(sw.includes('skip_today'));
  assert.ok(sw.includes('snooze_7d'));
});
