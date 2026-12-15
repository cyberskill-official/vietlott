import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  aggregateAdminStats,
  formatTicketPickSummary,
  getAdminSigningSecret,
  getExpectedAdminPassword,
  signAdminSession,
  verifyAdminPassword,
  verifyAdminSession,
} from './admin_stats.ts';

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

test('Admin stats password & session HMAC verification contracts', () => {
  assert.equal(getExpectedAdminPassword({}), '');
  assert.equal(
    getExpectedAdminPassword({ ADMIN_STATS_PASSWORD: '  custom-999  ' }),
    'custom-999',
  );
  assert.equal(getAdminSigningSecret({}), '');

  assert.equal(verifyAdminPassword('170971', '170971'), true);
  assert.equal(verifyAdminPassword(' 170971 ', '170971'), true);
  assert.equal(verifyAdminPassword('170972', '170971'), false);
  assert.equal(verifyAdminPassword('', '170971'), false);
  assert.equal(verifyAdminPassword('   ', '170971'), false);
  assert.equal(verifyAdminPassword('170971', ''), false);

  const secret = getAdminSigningSecret({ SNOOZE_SECRET: 'test-secret' });
  assert.ok(secret.length >= 64 && secret !== 'test-secret');
  const nowSec = 1_800_000_000;
  const tok = signAdminSession(nowSec, secret, 3600);
  assert.equal(verifyAdminSession(tok, nowSec + 100, secret), true);
  assert.equal(verifyAdminSession(tok, nowSec + 3601, secret), false);
  assert.equal(
    verifyAdminSession(`${tok.slice(0, -2)}00`, nowSec, secret),
    false,
  );
  assert.equal(verifyAdminSession(tok, nowSec, 'wrong-secret'), false);
  assert.equal(verifyAdminSession(tok, nowSec, ''), false);
  assert.equal(verifyAdminSession(null, nowSec, secret), false);
});

test('formatTicketPickSummary handles all Vietlott game pick formats', () => {
  assert.equal(
    formatTicketPickSummary({ nums: [1, 5, 12, 23, 34, 45] }),
    '01 05 12 23 34 45',
  );
  assert.equal(
    formatTicketPickSummary({ nums: [2, 8, 15, 21, 30], specials: [3, 9] }),
    'Bao ĐB: 02 08 15 21 30 ĐB 03 09',
  );
  assert.equal(formatTicketPickSummary({ num: '516' }), '516');
  assert.equal(formatTicketPickSummary({ a: '123', b: '456' }), '123 456');
  assert.equal(
    formatTicketPickSummary({ bet: { type: 'hilow', side: 'high' } }),
    'Lớn',
  );
  assert.equal(formatTicketPickSummary(null), '—');
});

test('aggregateAdminStats filters shared Auth users, reconciles settlements, and avoids private note/salt leaks', () => {
  const nowMs = Date.parse('2026-11-18T10:00:00+07:00');
  const payload = aggregateAdminStats(
    {
      authUsers: [
        {
          id: 'u-anh',
          email: 'anh@example.com',
          created_at: '2026-10-01T00:00:00Z',
          last_sign_in_at: '2026-11-18T02:00:00Z',
          user_metadata: { full_name: 'Anh Auth' },
        },
        {
          id: 'u-minh',
          email: 'minh@example.com',
          created_at: '2026-11-01T00:00:00Z',
          last_sign_in_at: '2026-11-10T02:00:00Z',
        },
        {
          id: 'u-other-app',
          email: 'stranger-other-app@example.com',
          created_at: '2026-11-05T00:00:00Z',
        },
      ],
      settings: [
        {
          owner: 'u-anh',
          budget: 500_000,
          buy_time: '17:45:00',
          plan: {
            power655: { on: true },
            mega645: { on: true },
          },
        },
        {
          owner: 'u-minh',
          budget: 1_000_000,
          buy_time: '18:00:00',
          plan: {
            _mode: 'free',
            bingo18: { on: true },
          },
        },
      ],
      profiles: [{ owner: 'u-anh', nickname: 'Anh Tên Riêng' }],
      tickets: [
        {
          id: 't-1',
          owner: 'u-anh',
          game: 'mega645',
          draw_date: '2026-11-17',
          draw_id: 1589,
          draw_at: '2026-11-17T11:00:00Z',
          pick: { nums: [1, 2, 3, 4, 5, 6] },
          stake: 10_000,
          fee: 300,
          confirmed_at: '2026-11-17T09:00:00Z',
          actual_won: null,
        },
        {
          id: 't-2',
          owner: 'u-anh',
          game: 'lotto535',
          draw_date: '2026-11-18',
          draw_id: 1005,
          draw_at: '2026-11-18T14:00:00Z',
          pick: { nums: [1, 2, 3, 4, 5], special: 7 },
          stake: 10_000,
          fee: 0,
          confirmed_at: '2026-11-18T02:30:00Z',
          actual_won: null,
        },
        {
          id: 't-3',
          owner: 'u-minh',
          game: 'bingo18',
          draw_date: '2026-11-14',
          draw_id: 199001,
          draw_at: '2026-11-14T10:00:00Z',
          pick: { bet: { type: 'one', num: 6 } },
          stake: 50_000,
          fee: 1_500,
          confirmed_at: '2026-11-14T09:50:00Z',
          actual_won: 120_000,
        },
        // Orphan ticket owner without an Auth row should still aggregate cleanly
        {
          id: 't-4',
          owner: 'u-seed',
          game: 'max3d',
          draw_date: '2026-11-12',
          draw_id: 900,
          draw_at: '2026-11-12T11:00:00Z',
          pick: { num: '777' },
          stake: 10_000,
          fee: 0,
          confirmed_at: '2026-11-12T08:00:00Z',
          actual_won: null,
        },
      ],
      settlements: [
        {
          ticket_id: 't-1',
          status: 'settled',
          prize_label: 'Giải Ba',
          prize_rule: 30_000,
          prize_after_tax: 30_000,
        },
        {
          ticket_id: 't-3',
          status: 'provisional',
          prize_label: 'Jackpot chia',
          prize_rule: null,
          prize_after_tax: null,
        },
      ],
      favorites: [{ owner: 'u-anh' }, { owner: 'u-anh' }],
      pushes: [{ owner: 'u-anh' }],
      lastSyncAt: '2026-11-18T02:45:00Z',
    },
    nowMs,
  );

  // Other-app Auth user must be filtered out; Anh, Minh, Seed remain
  assert.equal(payload.summary.totalAccounts, 3);
  assert.equal(
    payload.accounts.some((a) => a.email === 'stranger-other-app@example.com'),
    false,
  );
  assert.equal(payload.summary.activeToday, 1);
  assert.equal(payload.summary.active7d, 3);
  assert.equal(payload.summary.totalTickets, 4);
  assert.equal(payload.summary.settledTickets, 2);
  assert.equal(payload.summary.pendingTickets, 2);
  assert.equal(payload.summary.wonTickets, 2);
  assert.equal(payload.summary.totalSpent, 81_800);
  assert.equal(payload.summary.settledSpent, 61_800);
  assert.equal(payload.summary.totalReturned, 150_000);
  assert.equal(payload.summary.net, 68_200);
  assert.equal(payload.summary.withinBudgetAccounts, 1);
  assert.equal(payload.summary.budgetModeAccounts, 1);

  const minh = payload.accounts.find((a) => a.owner === 'u-minh');
  assert.ok(minh);
  assert.equal(minh.mode, 'free');
  assert.equal(minh.totalSpent, 51_500);
  assert.equal(minh.totalReturned, 120_000);
  assert.equal(minh.net, 68_500);

  const anh = payload.accounts.find((a) => a.owner === 'u-anh');
  assert.ok(anh);
  assert.equal(anh.displayName, 'Anh Tên Riêng');
  assert.equal(anh.hasPush, true);
  assert.equal(anh.favoritesCount, 2);
  assert.equal(anh.withinBudgetThisMonth, true);
  assert.equal('salt' in anh, false);
});

test('User-facing UI removes all group/community/family/social sharing and keeps /thong-ke private', () => {
  const page = read('app/page.tsx');
  const sheet = read('app/ticket-sheet.tsx');
  const mine = read('app/ket-qua/mine.tsx');
  const check = read('app/ket-qua/check.tsx');
  const year = read('app/ket-qua/year.tsx');
  const thietLap = read('app/thiet-lap/page.tsx');
  const nhom = read('app/nhom/page.tsx');
  const shell = read('app/shell.tsx');
  const robots = read('app/robots.ts');
  const sitemap = read('app/sitemap.ts');

  for (const src of [page, sheet, mine, check, year, thietLap]) {
    assert.doesNotMatch(
      src,
      /Mua chung nhóm bạn|Chia sẻ phiếu nhóm|Link dò chung|Chia nhóm|Sửa nhóm|Lưu nhóm|Bỏ chia nhóm|Khoe vé trúng|Gửi ảnh lịch|Gửi ảnh bộ số|Gửi ảnh kết quả|Chia sẻ kế hoạch|Chia sẻ ảnh|Mua cho ai/,
    );
  }
  assert.doesNotMatch(mine, /mine__family-filters/);
  assert.doesNotMatch(sheet, /ticket-sheet__family-tags/);
  assert.doesNotMatch(shell, /thong-ke/);
  assert.doesNotMatch(sitemap, /thong-ke/);
  assert.match(robots, /'\/thong-ke'/);
  assert.match(robots, /'\/nhom'/);
  assert.match(nhom, /notFound\(\)/);
});
