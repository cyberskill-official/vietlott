import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const NOW_ISO = '2026-11-18T10:00:00+07:00';
const FRESH_ISO = '2026-11-18T09:50:00+07:00';

const MOCK_ADMIN_DATA = {
  summary: {
    generatedAt: NOW_ISO,
    lastSyncAt: FRESH_ISO,
    currentMonth: '2026-11',
    totalAccounts: 3,
    accountsWithTickets: 3,
    activeToday: 2,
    active7d: 3,
    pushEnabledAccounts: 2,
    withinBudgetAccounts: 1,
    budgetModeAccounts: 2,
    totalTickets: 7,
    settledTickets: 5,
    pendingTickets: 2,
    wonTickets: 2,
    totalSpent: 150_900,
    settledSpent: 120_600,
    totalReturned: 310_000,
    net: 159_100,
    monthTickets: 5,
    monthSpent: 110_900,
    monthReturned: 280_000,
    byGame: [
      {
        game: 'mega645',
        tickets: 3,
        settled: 2,
        won: 1,
        spent: 60_000,
        returned: 200_000,
        net: 140_000,
      },
      {
        game: 'lotto535',
        tickets: 2,
        settled: 2,
        won: 1,
        spent: 50_600,
        returned: 110_000,
        net: 59_400,
      },
      {
        game: 'bingo18',
        tickets: 2,
        settled: 1,
        won: 0,
        spent: 40_300,
        returned: 0,
        net: -40_300,
      },
    ],
  },
  accounts: [
    {
      owner: 'u-1',
      displayName: 'Nguyễn Văn An',
      email: 'an.nguyen@example.com',
      mode: 'budget',
      strategy: 'return',
      budget: 500_000,
      buyTime: '17:30',
      pausedUntil: null,
      enabledGames: ['mega645', 'lotto535', 'bingo18'],
      hasPush: true,
      favoritesCount: 3,
      ticketCount: 4,
      settledCount: 3,
      pendingCount: 1,
      wonCount: 2,
      totalSpent: 90_600,
      settledSpent: 80_600,
      totalReturned: 310_000,
      net: 219_400,
      monthTickets: 3,
      monthSpent: 70_600,
      monthReturned: 280_000,
      withinBudgetThisMonth: true,
      createdAt: '2026-10-01T00:00:00Z',
      lastActiveAt: NOW_ISO,
      byGame: [
        {
          game: 'mega645',
          tickets: 2,
          settled: 2,
          won: 1,
          spent: 40_000,
          returned: 200_000,
          net: 160_000,
        },
        {
          game: 'lotto535',
          tickets: 2,
          settled: 1,
          won: 1,
          spent: 50_600,
          returned: 110_000,
          net: 59_400,
        },
      ],
      recentTickets: [
        {
          id: 't-1',
          game: 'mega645',
          drawId: 1589,
          drawDate: '2026-11-17',
          pickText: '04 12 19 25 38 44',
          stake: 20_000,
          fee: 0,
          got: 200_000,
          status: 'settled',
          prizeLabel: 'Giải Nhì',
        },
      ],
    },
    {
      owner: 'u-2',
      displayName: 'Trần Minh',
      email: 'minh.tran@example.com',
      mode: 'budget',
      strategy: 'steady',
      budget: 30_000,
      buyTime: '18:00',
      pausedUntil: '2026-11-25',
      enabledGames: ['bingo18', 'mega645'],
      hasPush: true,
      favoritesCount: 1,
      ticketCount: 2,
      settledCount: 1,
      pendingCount: 1,
      wonCount: 0,
      totalSpent: 40_300,
      settledSpent: 20_000,
      totalReturned: 0,
      net: -40_300,
      monthTickets: 2,
      monthSpent: 40_300,
      monthReturned: 0,
      withinBudgetThisMonth: false,
      createdAt: '2026-11-01T00:00:00Z',
      lastActiveAt: '2026-11-17T08:00:00Z',
      byGame: [
        {
          game: 'bingo18',
          tickets: 2,
          settled: 1,
          won: 0,
          spent: 40_300,
          returned: 0,
          net: -40_300,
        },
      ],
      recentTickets: [
        {
          id: 't-2',
          game: 'bingo18',
          drawId: 199123,
          drawDate: '2026-11-17',
          pickText: 'Lớn',
          stake: 40_000,
          fee: 300,
          got: 0,
          status: 'settled',
          prizeLabel: null,
        },
      ],
    },
    {
      owner: 'u-3',
      displayName: 'Lê Hương',
      email: 'huong.le@example.com',
      mode: 'free',
      strategy: null,
      budget: 0,
      buyTime: '17:00',
      pausedUntil: null,
      enabledGames: ['mega645'],
      hasPush: false,
      favoritesCount: 0,
      ticketCount: 1,
      settledCount: 1,
      pendingCount: 0,
      wonCount: 0,
      totalSpent: 20_000,
      settledSpent: 20_000,
      totalReturned: 0,
      net: -20_000,
      monthTickets: 0,
      monthSpent: 0,
      monthReturned: 0,
      withinBudgetThisMonth: null,
      createdAt: '2026-10-15T00:00:00Z',
      lastActiveAt: '2026-10-20T11:00:00Z',
      byGame: [],
      recentTickets: [],
    },
  ],
};

async function installPublicMocks(page: Page) {
  await page.addInitScript(
    ({ nowMs }) => {
      Date.now = () => nowMs;
    },
    { nowMs: Date.parse(NOW_ISO) },
  );
  await page.route('**/rest/v1/**', async (route) => {
    const url = route.request().url();
    const json = (data: unknown) => ({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(data),
    });
    if (url.includes('vietlott_draws')) {
      return route.fulfill(
        json([
          {
            game: 'power655',
            draw_id: 1425,
            draw_date: '2026-11-17',
            draw_time: '18:00:00',
            draw_at: '2026-11-17T11:00:00.000Z',
            numbers: [3, 14, 22, 35, 44, 53, 19],
            jackpot: 145_000_000_000,
            status: 'verified',
            prizes: [{ tier: 'J.pot', winners: 0, value: 145_000_000_000 }],
          },
        ]),
      );
    }
    if (url.includes('vietlott_sync_runs')) {
      return route.fulfill(
        json([
          {
            ran_at: FRESH_ISO,
            summary: {
              ran_at: FRESH_ISO,
              jackpots: {
                power655: {
                  jackpot1: 145_000_000_000,
                  jackpot2: 6_200_000_000,
                  fetched_at: FRESH_ISO,
                  status: 'verified',
                },
              },
            },
          },
        ]),
      );
    }
    return route.fulfill(json([]));
  });
}

async function assertCleanA11yAndOverflow(page: Page, label: string) {
  await page.evaluate(() => {
    for (const a of document.getAnimations()) {
      if (
        a.effect?.getComputedTiming().iterations === Number.POSITIVE_INFINITY
      ) {
        a.pause();
      } else {
        a.finish();
      }
    }
  });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(overflow, `${label} overflow`).toBe(false);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations, `${label} Axe`).toEqual([]);
}

const E2E_ADMIN_PWD = process.env.ADMIN_STATS_PASSWORD || 'e2e-admin-test-pass';

test.describe('Hidden social/group UI + Password-protected /thong-ke dashboard', () => {
  test('/thong-ke enforces password server-side, persists session cookie, and locks cleanly', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/thong-ke');

    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Thống kê tất cả tài khoản',
      }),
    ).toBeVisible();
    await expect(page.locator('#admin-pwd-input')).toBeVisible();

    // Navigation chrome must never advertise /thong-ke or /nhom
    await expect(page.locator('a[href="/thong-ke"]')).toHaveCount(0);
    await expect(page.locator('a[href="/nhom"]')).toHaveCount(0);

    // Empty submit shows inline role=alert error
    await page.getByRole('button', { name: 'Mở thống kê' }).click();
    await expect(page.locator('#admin-pwd-err')).toContainText(
      'Vui lòng nhập mật khẩu',
    );

    // Wrong password returns 401 and keeps lock screen
    await page.locator('#admin-pwd-input').fill('999999');
    await page.getByRole('button', { name: 'Mở thống kê' }).click();
    await expect(page.locator('#admin-pwd-err')).toContainText(
      'Mật khẩu không đúng',
    );

    // Correct E2E admin password unlocks dashboard
    await page.locator('#admin-pwd-input').fill(E2E_ADMIN_PWD);
    await page.getByRole('button', { name: 'Mở thống kê' }).click();
    await expect(page.locator('#admin-sum-h')).toBeVisible();
    await expect(page.locator('#admin-accts-h')).toBeVisible();

    // Reload stays unlocked via HttpOnly session cookie
    await page.reload();
    await expect(page.locator('#admin-sum-h')).toBeVisible();

    // Locking clears cookie and returns to password gate
    await page.getByRole('button', { name: 'Khóa lại' }).click();
    await expect(page.locator('#admin-pwd-input')).toBeVisible();
  });

  test('/thong-ke renders multi-account analytics cleanly across 375x812, 360x800 + AA, and 390x844 + Dark with 0 Axe violations', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'mobile matrix only');
    let sessionUnlocked = false;
    await page.route('**/api/admin-stats', async (route) => {
      const req = route.request();
      if (req.method() === 'GET') {
        if (!sessionUnlocked) {
          return route.fulfill({
            status: 401,
            contentType: 'application/json',
            body: JSON.stringify({ ok: false, locked: true }),
          });
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            configured: true,
            data: MOCK_ADMIN_DATA,
          }),
        });
      }
      const body = req.postDataJSON() as {
        action?: string;
        password?: string;
      };
      if (body.action === 'logout') {
        sessionUnlocked = false;
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, locked: true }),
        });
      }
      if (body.password === E2E_ADMIN_PWD) {
        sessionUnlocked = true;
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            configured: true,
            data: MOCK_ADMIN_DATA,
          }),
        });
      }
      return route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false, error: 'Mật khẩu không đúng.' }),
      });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/thong-ke');
    await assertCleanA11yAndOverflow(page, '/thong-ke locked 375x812');

    await page.locator('#admin-pwd-input').fill(E2E_ADMIN_PWD);
    await page.getByRole('button', { name: 'Mở thống kê' }).click();

    await expect(page.locator('.admin-acct')).toHaveCount(3);
    await expect(page.locator('.admin-kpis')).toContainText('310.000 đ');
    await expect(page.locator('.admin-kpis')).toContainText('159.100 đ');

    // Search filters accounts
    await page
      .getByLabel('Tìm tài khoản theo tên hoặc email')
      .fill('minh.tran@');
    await expect(page.locator('.admin-acct')).toHaveCount(1);
    await expect(page.locator('.admin-acct').first()).toContainText(
      'Trần Minh',
    );
    await page.getByLabel('Tìm tài khoản theo tên hoặc email').fill('');
    await expect(page.locator('.admin-acct')).toHaveCount(3);

    // Sort switching works
    await page.getByLabel('Sắp xếp danh sách tài khoản').selectOption('net');
    await expect(page.locator('.admin-acct').first()).toContainText(
      'Nguyễn Văn An',
    );

    // Expand account details fold
    await page
      .locator('.admin-acct')
      .first()
      .locator('.admin-acct__more > summary')
      .click();
    await expect(
      page.locator('.admin-acct').first().locator('.admin-recent-list'),
    ).toContainText('04 12 19 25 38 44');

    await assertCleanA11yAndOverflow(page, '/thong-ke unlocked 375x812');

    // 360x800 + AA large text
    await page.setViewportSize({ width: 360, height: 800 });
    await page.evaluate(() => {
      document.documentElement.dataset.text = 'lg';
    });
    await assertCleanA11yAndOverflow(page, '/thong-ke unlocked 360x800 AA');

    // 390x844 + Dark mode
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      delete document.documentElement.dataset.text;
      document.documentElement.dataset.theme = 'dark';
    });
    await assertCleanA11yAndOverflow(page, '/thong-ke unlocked 390x844 Dark');
  });

  test('User routes hide /nhom behind 404 and omit all social/group/family buttons', async ({
    page,
  }) => {
    await installPublicMocks(page);

    for (const path of ['/', '/ket-qua?view=check', '/so-ve', '/thiet-lap']) {
      await page.goto(path);
      await expect(page.locator('a[href="/nhom"]')).toHaveCount(0);
      await expect(page.locator('a[href="/thong-ke"]')).toHaveCount(0);
      const hiddenControls = page.getByRole('button', {
        name: /Mua chung nhóm bạn|Chia nhóm|Khoe vé trúng|Gửi ảnh lịch|Gửi ảnh bộ số|Chia sẻ kế hoạch|Chia sẻ ảnh|Gửi ảnh kết quả/i,
      });
      await expect(hiddenControls).toHaveCount(0);
    }

    await page.goto('/nhom');
    await expect(
      page.getByRole('heading', { level: 1, name: /Không tìm thấy/i }),
    ).toBeVisible();
  });
});
