import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const NOW_ISO = '2026-11-18T10:00:00+07:00';
const FRESH_ISO = '2026-11-18T09:50:00+07:00';

const MOCK_USER = {
  id: '00000000-0000-4000-8000-000000000202',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'player.v2@example.com',
  created_at: '2026-10-01T00:00:00.000Z',
  app_metadata: { provider: 'email' },
  user_metadata: { full_name: 'Anh Minh', app: 'vietlott' },
};

const MOCK_DRAWS: Record<string, Record<string, unknown>[]> = {
  power655: [
    {
      game: 'power655',
      draw_id: 1425,
      draw_date: '2026-11-17',
      draw_time: '18:00:00',
      draw_at: '2026-11-17T11:00:00.000Z',
      numbers: [3, 14, 22, 35, 44, 53, 19],
      jackpot: 145_000_000_000,
      status: 'verified',
      prizes: [
        { tier: 'J.pot', winners: 0, value: 145_000_000_000 },
        { tier: 'G.1', winners: 12, value: 40_000_000 },
      ],
    },
  ],
  mega645: [
    {
      game: 'mega645',
      draw_id: 1589,
      draw_date: '2026-11-18',
      draw_time: '18:00:00',
      draw_at: '2026-11-18T11:00:00.000Z',
      numbers: [4, 12, 19, 25, 38, 44],
      jackpot: 52_000_000_000,
      status: 'verified',
      prizes: [{ tier: 'J.pot', winners: 0, value: 52_000_000_000 }],
    },
  ],
  lotto535: [
    {
      game: 'lotto535',
      draw_id: 1005,
      draw_date: '2026-11-17',
      draw_time: '21:00:00',
      draw_at: '2026-11-17T14:00:00.000Z',
      numbers: [5, 11, 18, 27, 34, 4],
      jackpot: 15_200_000_000,
      status: 'verified',
      prizes: [{ tier: 'J.pot', winners: 0, value: 15_200_000_000 }],
    },
  ],
  max3d: [
    {
      game: 'max3d',
      draw_id: 901,
      draw_date: '2026-11-16',
      draw_time: '18:00:00',
      draw_at: '2026-11-16T11:00:00.000Z',
      numbers: Array.from({ length: 20 }, (_, i) =>
        String(100 + i * 37).padStart(3, '0'),
      ),
      jackpot: null,
      status: 'verified',
      prizes: null,
    },
  ],
  max3dpro: [
    {
      game: 'max3dpro',
      draw_id: 620,
      draw_date: '2026-11-17',
      draw_time: '18:00:00',
      draw_at: '2026-11-17T11:00:00.000Z',
      numbers: Array.from({ length: 20 }, (_, i) =>
        String(200 + i * 29).padStart(3, '0'),
      ),
      jackpot: null,
      status: 'verified',
      prizes: null,
    },
  ],
  bingo18: [
    {
      game: 'bingo18',
      draw_id: 196732,
      draw_date: '2026-11-18',
      draw_time: '09:54:00',
      draw_at: '2026-11-18T02:54:00.000Z',
      numbers: ['1', '3', '6'],
      jackpot: null,
      status: 'verified',
      prizes: null,
    },
  ],
};

async function installV2Mocks(page: Page, signedIn: boolean) {
  await page.clock.install({ time: new Date(NOW_ISO) });
  await page.addInitScript(
    ({ nowMs, isSignedIn, user }) => {
      if (isSignedIn) {
        const payload = JSON.stringify({
          access_token: 'fake.access.token',
          refresh_token: 'fake.refresh.token',
          token_type: 'bearer',
          expires_in: 86400,
          expires_at: Math.floor(nowMs / 1000) + 86400,
          user,
        });
        window.localStorage.setItem('sb-localhost-auth-token', payload);
        window.localStorage.setItem(
          'sb-lvnzcwjxreamelewdwql-auth-token',
          payload,
        );
      }
    },
    { nowMs: Date.parse(NOW_ISO), isSignedIn: signedIn, user: MOCK_USER },
  );

  if (signedIn) {
    await page.route('**/auth/v1/user*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_USER),
      });
    });
  }

  const tickets = signedIn
    ? [
        {
          id: 'mega645_2026-11-18_v2',
          owner: MOCK_USER.id,
          game: 'mega645',
          draw_key: '2026-11-18',
          draw_date: '2026-11-18',
          draw_ti: 0,
          draw_id: 1589,
          draw_at: '2026-11-18T11:00:00.000Z',
          pick: { nums: [4, 12, 19, 25, 38, 44] },
          method: 'Chọn sẵn theo kỳ',
          stake: 10_000,
          fee: 0,
          confirmed_at: '2026-11-18T02:00:00.000Z',
          actual_won: null,
          note: null,
        },
        ...Array.from({ length: 3 }, (_, i) => ({
          id: `lotto535_cluster_${i}`,
          owner: MOCK_USER.id,
          game: 'lotto535',
          draw_key: `2026-11-17T21#${i + 1}`,
          draw_date: '2026-11-17',
          draw_ti: 1,
          draw_id: 1005,
          draw_at: '2026-11-17T14:00:00.000Z',
          pick: { nums: [2 + i, 11, 18, 27, 34], special: 4 },
          method: 'Chọn sẵn theo kỳ',
          stake: 10_000,
          fee: 0,
          confirmed_at: '2026-11-17T08:00:00.000Z',
          actual_won: null,
          note: null,
        })),
      ]
    : [];

  await page.route('**/rest/v1/**', async (route) => {
    const url = route.request().url();
    const accept = route.request().headers().accept ?? '';
    const isSingle = accept.includes('vnd.pgrst.object+json');
    const json = (d: unknown) => ({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(d),
    });

    if (url.includes('vietlott_latest_draws')) {
      return route.fulfill(
        json(
          Object.values(MOCK_DRAWS)
            .map((rows) => rows[0])
            .filter(Boolean),
        ),
      );
    }
    if (url.includes('vietlott_draws')) {
      const m = /game=eq\.([a-z0-9]+)/.exec(url);
      const rows = m
        ? (MOCK_DRAWS[m[1]] ?? [])
        : Object.values(MOCK_DRAWS).flat();
      return route.fulfill(json(isSingle ? (rows[0] ?? null) : rows));
    }
    if (url.includes('vietlott_sync_runs')) {
      const syncRow = {
        ran_at: FRESH_ISO,
        jackpots: {
          power655: {
            jackpot1: 145_000_000_000,
            jackpot2: 6_200_000_000,
            fetched_at: FRESH_ISO,
            status: 'verified',
          },
          mega645: {
            jackpot: 52_000_000_000,
            fetched_at: FRESH_ISO,
            status: 'verified',
          },
          lotto535: {
            jackpot: 15_200_000_000,
            fetched_at: FRESH_ISO,
            status: 'verified',
          },
        },
        signal: null,
        market: null,
        bingo: null,
        summary: { methods: null },
      };
      return route.fulfill(json(isSingle ? syncRow : [syncRow]));
    }
    if (url.includes('vietlott_settings_history'))
      return route.fulfill(json([]));
    if (url.includes('vietlott_settings')) {
      if (!signedIn) return route.fulfill(json(isSingle ? null : []));
      const st = {
        owner: MOCK_USER.id,
        salt: 'VF-V2AUDIT',
        budget: 1_000_000,
        buy_time: '17:30:00',
        email: MOCK_USER.email,
        avoid_popular: true,
        start_date: '2026-11-01',
        reminder_min: 15,
        pause_until: null,
        fee_pct: 0,
        plan: {
          bingo18: { on: true, target: null },
          max3d: { on: true, target: null },
          max3dpro: { on: true, target: null },
          power655: { on: true, target: null },
          mega645: { on: true, target: null },
          lotto535: { on: true, target: null, splitTickets: 12 },
          max3dplus: { on: false, target: null },
        },
      };
      return route.fulfill(json(isSingle ? st : [st]));
    }
    if (url.includes('vietlott_profiles')) {
      const pf = {
        owner: MOCK_USER.id,
        nickname: 'Anh Minh',
        share_wins: false,
      };
      return route.fulfill(json(isSingle ? pf : [pf]));
    }
    if (url.includes('vietlott_tickets')) return route.fulfill(json(tickets));
    if (url.includes('vietlott_settlements')) return route.fulfill(json([]));
    if (url.includes('vietlott_favorite_picks')) return route.fulfill(json([]));
    return route.fulfill(json(isSingle ? null : []));
  });
}

test.describe('Mobile Declutter v2 Contracts (PH-28..PH-36)', () => {
  test('PH-28, PH-29, PH-35, PH-36: Signed-in Home hierarchy, TicketSheet non-clipped stakes, Guest order & instant Axe', async ({
    page,
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await page.setViewportSize({ width: 375, height: 812 });

    // 1. Signed-in Home (PH-28) & TicketSheet (PH-29)
    await installV2Mocks(page, true);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hôm nay');

    // Card quick bar exposes <= 4 surfaced links (Đổi số + Tùy chọn vé on 1 row; Sao chép / Đọc to / Lưu số folded)
    const subBar = page.locator('section.next .ticket-sub-bar');
    await expect(subBar).toBeVisible();
    await expect(subBar.getByRole('button', { name: /Đổi số/i })).toBeVisible();
    const ticketMore = subBar.locator('details.ticket-more');
    await expect(ticketMore).toBeVisible();
    await expect(ticketMore).not.toHaveAttribute('open', '');
    await expect(
      ticketMore.getByRole('button', { name: 'Sao chép bộ số' }),
    ).toBeHidden();
    await ticketMore.locator('> summary').click();
    await expect(
      ticketMore.getByRole('button', { name: 'Sao chép bộ số' }),
    ).toBeVisible();
    await expect(
      ticketMore.getByRole('button', { name: /Đọc to/i }),
    ).toBeVisible();
    await ticketMore.locator('> summary').click();

    // LiveJackpotStrip and folded SplitSoon sit below Day, never interrupting Today's ticket flow
    const dayBox = await page.locator('section.day').boundingBox();
    const jpBox = await page.locator('.jp-strip').boundingBox();
    expect(dayBox && jpBox).toBeTruthy();
    if (dayBox && jpBox) {
      expect(jpBox.y).toBeGreaterThanOrEqual(dayBox.y + dayBox.height - 2);
    }
    const splitSoon = page.locator('details.split-soon');
    await expect(splitSoon).toBeVisible();
    await expect(splitSoon).not.toHaveAttribute('open', '');

    // Opening TicketSheet keeps text-entry fold closed by default and clears Mệnh giá chips above sticky actions
    await page.getByRole('button', { name: 'Ghi vé' }).first().click();
    const dlg = page.locator('dialog.ticket-sheet[open]');
    await expect(dlg).toBeVisible();
    const syncFold = dlg.locator('.number-grid__sync-fold');
    await expect(syncFold).not.toHaveAttribute('open', '');

    const actionsBox = await dlg
      .locator('.ticket-sheet__actions')
      .boundingBox();
    const stakeBtns = dlg.locator('fieldset[aria-label="Mệnh giá"] button');
    await expect(stakeBtns).toHaveCount(4);
    const firstStakeBox = await stakeBtns.first().boundingBox();
    expect(actionsBox && firstStakeBox).toBeTruthy();
    if (actionsBox && firstStakeBox) {
      expect(firstStakeBox.y + firstStakeBox.height).toBeLessThanOrEqual(
        actionsBox.y + 1,
      );
    }
    await dlg.getByRole('button', { name: 'Đóng' }).click();

    // 2. Guest Home ordering (PH-35) & zero-delay instant Axe scan (PH-36)
    await page.evaluate(() => window.localStorage.clear());
    const guestCtx = await browser.newContext({
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
    });
    const guestPage = await guestCtx.newPage();
    await installV2Mocks(guestPage, false);
    await guestPage.goto('/');
    await expect(guestPage.locator('h2#back-h')).toBeVisible();
    const backBox = await guestPage.locator('h2#back-h').boundingBox();
    const upFold = guestPage.locator('details.guest-upcoming');
    await expect(upFold).toBeVisible();
    await expect(upFold).not.toHaveAttribute('open', '');
    const upBox = await upFold.boundingBox();
    if (backBox && upBox) {
      expect(backBox.y).toBeLessThan(upBox.y);
    }

    const instantAxe = await new AxeBuilder({ page: guestPage })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    expect(instantAxe.violations).toEqual([]);
    await guestCtx.close();
  });

  test('PH-30, PH-32, PH-33: Check 1-line Bao chip & grid auto-close, Guide Bao fold & nowrap tax, ThietLap 44px CTA', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await page.setViewportSize({ width: 375, height: 812 });
    await installV2Mocks(page, false);

    // 1. /ket-qua?view=check (PH-30)
    await page.goto('/ket-qua?view=check');
    const peek = page.locator('.check__draw-peek');
    await expect(peek).toContainText('#01425');
    await expect(peek).not.toContainText('##');

    await page.getByRole('button', { name: /Chọn trên bảng số/i }).click();
    const firstModeChip = page.locator('.check__bao-modes button').first();
    const chipBox = await firstModeChip.boundingBox();
    expect(chipBox?.height ?? 99).toBeLessThanOrEqual(48);

    // Selecting 6 balls and clicking main Dò auto-collapses the 55-ball grid
    const balls = page.locator('.number-grid__balls button.ball-chip');
    for (let i = 0; i < 6; i++) await balls.nth(i).click();
    await page
      .locator('button[type="submit"].btn', { hasText: /^Dò$/ })
      .click();
    await expect(page.locator('.check__res')).toBeVisible();
    await expect(page.locator('.number-grid')).toHaveCount(0);

    // 2. /ket-qua?view=guide Dark Mode (PH-32)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/ket-qua?view=guide');
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'dark';
    });
    const baoFold = page.locator('.bao-calc-fold');
    await expect(baoFold).toBeVisible();
    await expect(baoFold).not.toHaveAttribute('open', '');
    const collapsedHeight = await page.evaluate(
      () => document.documentElement.scrollHeight,
    );
    expect(collapsedHeight).toBeLessThanOrEqual(2400);

    await baoFold.locator('> summary').click();
    await expect(page.locator('.system-prize-calc')).toBeVisible();
    const taxCellBox = await page
      .locator('.system-prize-calc__table tfoot td:has-text("−")')
      .boundingBox();
    expect(taxCellBox?.height ?? 99).toBeLessThanOrEqual(44);

    // 3. /thiet-lap guest (PH-33 & UX-05: untouched load stays in-flow; pins after edit)
    await page.evaluate(() => {
      delete document.documentElement.dataset.theme;
      localStorage.removeItem('vf_plan_draft_v1');
    });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/thiet-lap');
    const gamesFold = page.locator('details.wizard-games-fold');
    await expect(gamesFold).toBeVisible();
    await expect(gamesFold).not.toHaveAttribute('open', '');
    await expect(
      page.getByText('Phần ngân sách đầu tháng đã qua'),
    ).toBeVisible();

    const savePlanBtn = page.locator('.apply.is-guest .btn');
    const saveBox = await savePlanBtn.boundingBox();
    expect(saveBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await expect(page.locator('.apply.is-dirty.is-guest')).toHaveCount(0);

    await page.getByRole('button', { name: '500.000 đ' }).click();
    const dock = page.locator('.apply.is-dirty.is-guest');
    await expect(dock).toBeVisible();
    const dockBox = await dock.boundingBox();
    expect(dockBox?.height ?? 99).toBeLessThanOrEqual(56);
  });

  test('PH-31, PH-34: /so-ve 1-row header, 1-row filter chips, 2 bottom drawers & /thong-ke pwd-box alignment', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await page.setViewportSize({ width: 375, height: 812 });

    // 1. /so-ve signed-in (PH-31 + UX-M-01 + UX-M-05 + UI-M-03): header & filter chips wrap cleanly inside section bounds
    await installV2Mocks(page, true);
    await page.goto('/so-ve');
    await expect(page.locator('#mine-h')).toBeVisible();

    const sectionBox = await page
      .locator('section.section')
      .first()
      .boundingBox();
    const scopeBox = await page.locator('.month__scope').boundingBox();
    expect(sectionBox && scopeBox).toBeTruthy();
    if (sectionBox && scopeBox) {
      expect(scopeBox.x).toBeGreaterThanOrEqual(sectionBox.x - 1);
      expect(scopeBox.x + scopeBox.width).toBeLessThanOrEqual(
        sectionBox.x + sectionBox.width + 1,
      );
    }

    const chipRightMax = await page
      .locator('.mine-filters > .chips button')
      .evaluateAll((els) =>
        Math.max(
          ...els.map((e) => Math.round(e.getBoundingClientRect().right)),
        ),
      );
    if (sectionBox) {
      expect(chipRightMax).toBeLessThanOrEqual(
        Math.round(sectionBox.x + sectionBox.width + 1),
      );
    }

    const selectBox = await page.locator('.mine__game-select').boundingBox();
    const groupBtn = page.getByRole('button', {
      name: /Bung từng vé|Gộp cùng kỳ/i,
    });
    if (selectBox && (await groupBtn.count()) > 0) {
      const btnBox = await groupBtn.first().boundingBox();
      if (btnBox) {
        expect(Math.abs(selectBox.height - btnBox.height)).toBeLessThanOrEqual(
          3,
        );
      }
    }

    const drawerCount = await page.locator('.mine__more > details').count();
    expect(drawerCount).toBeLessThanOrEqual(2);

    // 2. /thong-ke password toggle alignment & 360x800 AA account details (PH-34)
    await page.route('**/api/admin-stats', async (route) => {
      if (route.request().method() === 'GET') {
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
          data: {
            summary: {
              generatedAt: NOW_ISO,
              lastSyncAt: FRESH_ISO,
              currentMonth: '2026-11',
              totalAccounts: 1,
              accountsWithTickets: 1,
              budgetModeAccounts: 1,
              withinBudgetAccounts: 1,
              pushEnabledAccounts: 1,
              activeToday: 1,
              active7d: 1,
              totalTickets: 3,
              settledTickets: 1,
              pendingTickets: 2,
              wonTickets: 1,
              totalSpent: 30_000,
              totalReturned: 50_000,
              net: 20_000,
              monthTickets: 3,
              monthSpent: 30_000,
              monthReturned: 50_000,
              byGame: [],
            },
            accounts: [
              {
                owner: 'u-1',
                displayName: 'Anh Minh',
                email: 'anh.minh@example.com',
                mode: 'budget',
                strategy: 'return',
                budget: 500_000,
                buyTime: '17:30',
                pausedUntil: null,
                enabledGames: ['power655', 'mega645'],
                hasPush: true,
                favoritesCount: 2,
                ticketCount: 3,
                settledCount: 1,
                pendingCount: 2,
                wonCount: 1,
                totalSpent: 30_000,
                settledSpent: 10_000,
                totalReturned: 50_000,
                net: 20_000,
                monthTickets: 3,
                monthSpent: 30_000,
                monthReturned: 50_000,
                withinBudgetThisMonth: true,
                createdAt: '2026-10-01T00:00:00Z',
                lastActiveAt: NOW_ISO,
                byGame: [],
                recentTickets: [],
              },
            ],
          },
        }),
      });
    });

    await page.goto('/thong-ke');
    const pwdInput = page.locator('#admin-pwd-input');
    const pwdToggle = page.locator('.admin-gate__form .pwd-box .pwd-toggle');
    await expect(pwdInput).toBeVisible();
    await expect(pwdToggle).toBeVisible();
    const inBox = await pwdInput.boundingBox();
    const togBox = await pwdToggle.boundingBox();
    expect(inBox && togBox).toBeTruthy();
    if (inBox && togBox) {
      expect(Math.abs(inBox.y - togBox.y)).toBeLessThan(6);
      expect(togBox.x).toBeGreaterThan(inBox.x + inBox.width / 2);
    }

    await pwdInput.fill(
      process.env.ADMIN_STATS_PASSWORD || 'e2e-admin-test-pass',
    );
    await page.getByRole('button', { name: 'Mở thống kê' }).click();
    await expect(page.locator('.admin-acct__head')).toBeVisible();

    await page.setViewportSize({ width: 360, height: 800 });
    await page.evaluate(() => {
      document.documentElement.dataset.text = 'lg';
    });
    await page.locator('.admin-acct__more > summary').click();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    expect(axe.violations).toEqual([]);
  });

  test('UX-01, UX-03, UX-06, UX-07, UI-05: 503 retry recovery, check order above grid, non-red 0 đ tax, wordmark at 360px/375px & 1-row 7 Power balls', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await installV2Mocks(page, false);

    // 1. UX-01: 503 failure surfaces localized retry UI & recovers immediately when unblocked
    let fail503 = true;
    await page.route('**/rest/v1/**', async (route) => {
      if (fail503) {
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Service unavailable' }),
        });
      }
      return route.fallback();
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    const retryBtn = page.getByRole('button', { name: 'Thử lại' });
    await expect(retryBtn).toBeVisible({ timeout: 5_000 });
    await expect(
      page.getByText('Không kết nối được máy chủ kết quả lúc này.'),
    ).toBeVisible();
    fail503 = false;
    await retryBtn.click();
    await expect(page.getByRole('heading', { name: /Gợi ý vé/ })).toBeVisible({
      timeout: 5_000,
    });

    // 2. UX-07: Wordmark remains visible at 375x812 and 360x800 with 0 horizontal overflow
    for (const vp of [
      { width: 375, height: 812 },
      { width: 360, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      const wm = page.locator('.wordmark__t');
      await expect(wm).toBeVisible();
      const wmBox = await wm.boundingBox();
      expect(wmBox?.width ?? 0).toBeGreaterThan(60);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow).toBe(false);
    }

    // 3. UI-05: Power 6/55 7 balls sit cleanly on 1 horizontal row at 375x812
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/ket-qua');
    await expect(page.locator('.latest .ball').nth(6)).toBeVisible();
    const ballYs = await page
      .locator('.latest .ball')
      .evaluateAll((els) =>
        els.map((el) => Math.round(el.getBoundingClientRect().top / 6)),
      );
    expect(ballYs).toHaveLength(7);
    expect(new Set(ballYs).size).toBe(1);

    // 4. UX-03: Selecting "Chọn trên bảng số" keeps Trò chơi & Kỳ quay above the number grid
    await page.getByRole('button', { name: 'Dò vé', exact: true }).click();
    await page.getByRole('button', { name: 'Chọn trên bảng số' }).click();
    const metaBox = await page.locator('.check__meta-fields').boundingBox();
    const gridBox = await page
      .locator('.check__grid-wrap .number-grid')
      .boundingBox();
    expect(metaBox && gridBox).toBeTruthy();
    if (metaBox && gridBox) {
      expect(metaBox.y + metaBox.height).toBeLessThanOrEqual(gridBox.y);
    }

    // 5. UX-06: Pre-filled 40M shows live 38M net immediately; 20M uses non-error tax-free styling
    await page
      .getByRole('button', { name: 'Giải & Thuế', exact: true })
      .click();
    await expect(page.locator('.prize-tax-calc__net-val')).toContainText(
      '38.000.000 đ',
    );
    await page.locator('.prize-tax-calc__input').fill('20000000');
    await expect(page.locator('.prize-tax-calc__tax-free')).toContainText(
      '0 đ (Miễn thuế)',
    );
    await expect(page.locator('.prize-tax-calc__tax-amt')).toHaveCount(0);
  });
});
