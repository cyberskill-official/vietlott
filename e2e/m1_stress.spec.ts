import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { autoExpandTicketSheet } from './sheet_helpers';

test.beforeEach(async ({ page }) => {
  await autoExpandTicketSheet(page);
});

const mockUser = {
  id: '00000000-0000-0000-0000-000000000001',
  email: 'player@example.com',
  app_metadata: {},
  user_metadata: { app: 'vietlott' },
  aud: 'authenticated',
  role: 'authenticated',
};

async function setupAuthenticated(page: Page) {
  await page.addInitScript((user) => {
    const payload = JSON.stringify({
      access_token: 'fake.access.token',
      refresh_token: 'fake.refresh.token',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user,
    });
    window.localStorage.setItem('sb-localhost-auth-token', payload);
    window.localStorage.setItem('sb-lvnzcwjxreamelewdwql-auth-token', payload);
  }, mockUser);

  await page.route('**/auth/v1/user*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(mockUser),
    });
  });

  await page.route('**/rest/v1/**', async (route) => {
    const url = route.request().url();
    if (url.includes('vietlott_settings_history')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      });
    }
    if (url.includes('vietlott_settings')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          owner: mockUser.id,
          email: mockUser.email,
          budget: 1000000,
          buy_time: '17:30',
          start_date: '2026-11-01',
          reminder_min: 15,
          pause_until: null,
          plan: { power655: { on: true }, mega645: { on: true } },
        }),
      });
    }
    if (url.includes('vietlott_tickets')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    });
  });
}

test.describe('Adversarial Stress: NumberGrid Ball Selection & Touch Targets', () => {
  const viewports = [
    { name: '320px (iPhone SE 1)', width: 320, height: 568 },
    { name: '360px (Galaxy Compact)', width: 360, height: 740 },
    { name: '375px (iPhone 8/SE 2)', width: 375, height: 667 },
    { name: '390px (iPhone 12/13/14)', width: 390, height: 844 },
    { name: '412px (Pixel 7)', width: 412, height: 915 },
  ];

  for (const vp of viewports) {
    test(`NumberGrid ball chip geometry on ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await setupAuthenticated(page);
      await page.goto('/');

      // Open TicketSheet free modal
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();
      const sheetDlg = page.locator('dialog[open]');
      await expect(sheetDlg).toBeVisible();

      // Switch to Lotto 5/35
      await sheetDlg.locator('select').first().selectOption('lotto535');
      const grid = sheetDlg.locator('.number-grid');
      await expect(grid).toBeVisible();

      // Check all primary ball chips
      const primaryChips = grid
        .locator('.number-grid__balls')
        .first()
        .locator('.ball-chip');
      const count = await primaryChips.count();
      expect(count).toBe(35); // Lotto 5/35: 01 to 35

      const geometries = await page.evaluate(() => {
        const chips = Array.from(
          document.querySelectorAll(
            '.number-grid__balls:not(.is-special) .ball-chip',
          ),
        );
        return chips.map((c) => {
          const r = c.getBoundingClientRect();
          return { w: r.width, h: r.height, text: c.textContent?.trim() };
        });
      });

      expect(geometries.length).toBe(35);
      for (const g of geometries) {
        // Must maintain circular aspect ratio (1:1, allowing subpixel tolerance)
        expect(Math.abs(g.w - g.h)).toBeLessThanOrEqual(1.0);
        // Minimum width and height >= 38px
        expect(g.w).toBeGreaterThanOrEqual(38.0);
        expect(g.h).toBeGreaterThanOrEqual(38.0);
        // Maximum width and height <= 43px
        expect(g.w).toBeLessThanOrEqual(43.0);
        expect(g.h).toBeLessThanOrEqual(43.0);
      }

      // Check special ball chips
      const specialChips = grid.locator(
        '.number-grid__balls.is-special .ball-chip',
      );
      const spCount = await specialChips.count();
      expect(spCount).toBe(12); // Lotto 5/35 special: 01 to 12

      const spGeometries = await page.evaluate(() => {
        const chips = Array.from(
          document.querySelectorAll(
            '.number-grid__balls.is-special .ball-chip',
          ),
        );
        return chips.map((c) => {
          const r = c.getBoundingClientRect();
          return { w: r.width, h: r.height, text: c.textContent?.trim() };
        });
      });

      for (const sg of spGeometries) {
        // Special balls have pill shape with min dimensions >= 40px
        expect(sg.h).toBeGreaterThanOrEqual(40.0);
        expect(sg.w).toBeGreaterThanOrEqual(46.0);
      }
    });
  }

  test('NumberGrid: tap selection, toggle off, selection count limit, and disabled states', async ({
    page,
  }) => {
    await setupAuthenticated(page);
    await page.goto('/');

    await page.getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i }).click();
    const sheetDlg = page.locator('dialog[open]');
    await expect(sheetDlg).toBeVisible();

    await sheetDlg.locator('select').first().selectOption('lotto535');
    const grid = sheetDlg.locator('.number-grid');
    await expect(grid).toBeVisible();

    const badge = grid.locator('.number-grid__bar .number-grid__badge').first();
    await expect(badge).toHaveText('Số chính 0/5 số');

    const ball07 = grid.getByRole('button', { name: 'Số 07', exact: true });
    await expect(ball07).toHaveAttribute('aria-pressed', 'false');
    await expect(ball07).not.toHaveClass(/is-selected/);

    // 1. Tap to select
    await ball07.click();
    await expect(ball07).toHaveAttribute('aria-pressed', 'true');
    await expect(ball07).toHaveClass(/is-selected/);
    await expect(badge).toHaveText('Số chính 1/5 số');

    // Open text sync fold when collapsed before verifying input synchronization
    const syncFold = grid.locator('.number-grid__sync-fold');
    if (
      (await syncFold.count()) > 0 &&
      (await syncFold.getAttribute('open')) === null
    ) {
      await syncFold.locator('> summary').click();
    }
    const syncInput = grid.locator('.number-grid__sync input');
    await expect(syncInput).toHaveValue('07');

    // 2. Tap again to toggle off
    await ball07.click();
    await expect(ball07).toHaveAttribute('aria-pressed', 'false');
    await expect(ball07).not.toHaveClass(/is-selected/);
    await expect(badge).toHaveText('Số chính 0/5 số');
    await expect(syncInput).toHaveValue('');

    // 3. Selection count limit: Select 5 balls (01, 02, 03, 04, 05)
    for (const n of ['01', '02', '03', '04', '05']) {
      await grid.getByRole('button', { name: `Số ${n}`, exact: true }).click();
    }
    await expect(badge).toHaveText('Số chính 5/5 số');
    await expect(badge).toHaveClass(/is-full/);

    // Unselected balls must now be disabled
    const ball06 = grid.getByRole('button', { name: 'Số 06', exact: true });
    await expect(ball06).toBeDisabled();

    // Selected balls must remain enabled so user can toggle them off!
    const ball03 = grid.getByRole('button', { name: 'Số 03', exact: true });
    await expect(ball03).toBeEnabled();

    // 4. Toggle off one ball when at limit
    await ball03.click();
    await expect(badge).toHaveText('Số chính 4/5 số');
    await expect(badge).not.toHaveClass(/is-full/);
    // Ball 06 should be re-enabled
    await expect(ball06).toBeEnabled();

    // Re-select ball 03 to reach 5/5
    await ball03.click();
    await expect(badge).toHaveText('Số chính 5/5 số');

    // 5. Special ball selection: 1 ball limit
    const spBadge = grid.locator('.number-grid__sec .number-grid__badge');
    await expect(spBadge).toHaveText('Số đặc biệt 0/1 số');

    const spBall04 = grid.getByRole('button', {
      name: 'Số đặc biệt 04',
      exact: true,
    });
    await spBall04.click();
    await expect(spBall04).toHaveAttribute('aria-pressed', 'true');
    await expect(spBadge).toHaveText('Số đặc biệt 1/1 số');
    await expect(spBadge).toHaveClass(/is-full/);

    // Other special balls must be disabled
    const spBall05 = grid.getByRole('button', {
      name: 'Số đặc biệt 05',
      exact: true,
    });
    await expect(spBall05).toBeDisabled();

    // 6. Quick clear button ("Xóa chọn")
    const clearBtn = grid.getByRole('button', { name: 'Xóa các số đã chọn' });
    await expect(clearBtn).toBeEnabled();
    await clearBtn.click();

    await expect(badge).toHaveText('Số chính 0/5 số');
    await expect(spBadge).toHaveText('Số đặc biệt 0/1 số');
    await expect(clearBtn).toBeDisabled();
    await expect(syncInput).toHaveValue('');

    // 7. Input typing two-way sync
    await syncInput.fill('08 19 23 31 34-09');
    await expect(badge).toHaveText('Số chính 5/5 số');
    await expect(
      grid.getByRole('button', { name: 'Số 08', exact: true }),
    ).toHaveClass(/is-selected/);
    await expect(
      grid.getByRole('button', { name: 'Số 19', exact: true }),
    ).toHaveClass(/is-selected/);
    await expect(
      grid.getByRole('button', { name: 'Số 23', exact: true }),
    ).toHaveClass(/is-selected/);
    await expect(
      grid.getByRole('button', { name: 'Số 31', exact: true }),
    ).toHaveClass(/is-selected/);
    await expect(
      grid.getByRole('button', { name: 'Số 34', exact: true }),
    ).toHaveClass(/is-selected/);
    await expect(
      grid.getByRole('button', { name: 'Số đặc biệt 09', exact: true }),
    ).toHaveClass(/is-selected/);
  });

  test('NumberGrid: Bingo18 bet tabs and selection', async ({ page }) => {
    await setupAuthenticated(page);
    await page.goto('/');

    await page.getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i }).click();
    const sheetDlg = page.locator('dialog[open]');
    await expect(sheetDlg).toBeVisible();

    await sheetDlg.locator('select').first().selectOption('bingo18');
    const grid = sheetDlg.locator('.number-grid[data-game="bingo18"]');
    await expect(grid).toBeVisible();

    // Verify all 6 Bingo tabs
    const tabs = grid.locator('.bingo-bets button');
    await expect(tabs).toHaveCount(6);

    // Tab 1: 1 số
    const ball3 = grid.getByRole('button', { name: 'Số 3', exact: true });
    await ball3.click();
    await expect(ball3).toHaveClass(/is-selected/);
    await expect(grid.locator('.number-grid__badge')).toContainText('1 số: 3');

    // Tab 2: 2 số trùng
    await tabs.nth(1).click();
    const double2 = grid.getByRole('button', { name: '22', exact: true });
    await double2.click();
    await expect(double2).toHaveClass(/is-selected/);
    await expect(grid.locator('.number-grid__badge')).toContainText(
      '2 số trùng: 22',
    );

    // Tab 4: Cộng tổng
    await tabs.nth(4).click();
    const sum10 = grid.getByRole('button', { name: 'Tổng 10', exact: true });
    await sum10.click();
    await expect(sum10).toHaveClass(/is-selected/);
    await expect(grid.locator('.number-grid__badge')).toContainText(
      'Cộng tổng: 10',
    );
  });
});

test.describe('Adversarial Stress: Bottom Modals, Focus Traps & Viewports', () => {
  test('TicketSheet dialog: focus trap, Esc dismissal, cancel dismissal, and focus restoration', async ({
    page,
  }) => {
    await setupAuthenticated(page);
    await page.goto('/');

    const triggerBtn = page.getByRole('button', {
      name: /^Ghi vé( \/ Dán SMS)?$/i,
    });
    await triggerBtn.focus();
    await triggerBtn.click();

    const sheetDlg = page.locator('dialog.modal.ticket-sheet[open]');
    await expect(sheetDlg).toBeVisible();

    // Verify focus trap: Active element must be inside dialog
    await page.keyboard.press('Tab');
    const activeInDialog = await page.evaluate(() => {
      const active = document.activeElement;
      const dlg = document.querySelector('dialog.modal.ticket-sheet[open]');
      return dlg?.contains(active) ?? false;
    });
    expect(activeInDialog).toBe(true);

    // Press Tab multiple times, focus must NEVER escape the dialog
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() => {
        const active = document.activeElement;
        const dlg = document.querySelector('dialog.modal.ticket-sheet[open]');
        return dlg?.contains(active) ?? false;
      });
      expect(inside).toBe(true);
    }

    // Dismissal via Escape
    await page.keyboard.press('Escape');
    await expect(sheetDlg).toHaveCount(0);
    // Focus should be restored to trigger button
    await expect(triggerBtn).toBeFocused();

    // Reopen and test Dismissal via "Hủy" button
    await triggerBtn.click();
    await expect(sheetDlg).toBeVisible();
    await sheetDlg.getByRole('button', { name: 'Hủy' }).click();
    await expect(sheetDlg).toHaveCount(0);
    await expect(triggerBtn).toBeFocused();

    // Reopen and test Dismissal via close icon button (.modal__x)
    await triggerBtn.click();
    await expect(sheetDlg).toBeVisible();
    await sheetDlg.locator('.modal__x').click();
    await expect(sheetDlg).toHaveCount(0);
    await expect(triggerBtn).toBeFocused();
  });

  test('TicketSheet on 320px viewport: zero overflow, scroll containment', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await setupAuthenticated(page);
    await page.goto('/');

    await page.getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i }).click();
    const sheetDlg = page.locator('dialog.modal.ticket-sheet[open]');
    await expect(sheetDlg).toBeVisible();

    // Check dialog bounding box
    const box = await sheetDlg.boundingBox();
    expect(box).not.toBeNull();
    if (!box) throw new Error('Missing box');

    // Dialog must not overflow 320px width
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);

    // Check that submit button is reachable inside the scrollable dialog
    const submitBtn = sheetDlg.locator(
      '.ticket-sheet__actions button[type="submit"]',
    );
    await submitBtn.scrollIntoViewIfNeeded();
    await expect(submitBtn).toBeVisible();
    const submitBox = await submitBtn.boundingBox();
    expect(submitBox).not.toBeNull();
    if (!submitBox) throw new Error('Missing submitBox');
    expect(submitBox.x + submitBox.width).toBeLessThanOrEqual(320);

    // Check dialog surface opacity
    const isOpaque = await sheetDlg.evaluate((el) => {
      const bg = window.getComputedStyle(el).backgroundColor;
      return bg !== 'transparent' && !bg.includes('rgba(0, 0, 0, 0)');
    });
    expect(isOpaque).toBe(true);
  });

  test('Auth Modal on mobile: focus trap and dismissal', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');

    const signInBtn = page.getByRole('button', { name: 'Đăng nhập' }).first();
    await signInBtn.focus();
    await signInBtn.click();

    const authDlg = page.locator('dialog.modal[open]');
    await expect(authDlg).toBeVisible();

    // Verify focus trap: focus must NEVER leak to background elements
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press('Tab');
      const leaked = await page.evaluate(() => {
        const active = document.activeElement;
        const dlg = document.querySelector('dialog.modal[open]');
        if (!active || active === document.body) return false;
        return !dlg?.contains(active);
      });
      expect(leaked).toBe(false);
    }

    // Dismiss via Escape
    await page.keyboard.press('Escape');
    await expect(authDlg).toHaveCount(0);
    await expect(signInBtn).toBeFocused();
  });
});

test.describe('Adversarial Stress: Full Phone axe-core WCAG Audits', () => {
  test('Axe audit on Open TicketSheet Modal with Lotto 5/35 NumberGrid', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupAuthenticated(page);
    await page.goto('/');

    await page.getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i }).click();
    const sheetDlg = page.locator('dialog[open]');
    await expect(sheetDlg).toBeVisible();
    await sheetDlg.locator('select').first().selectOption('lotto535');
    await expect(sheetDlg.locator('.number-grid')).toBeVisible();

    const topResults = await new AxeBuilder({ page })
      .include('dialog[open]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(topResults.violations).toEqual([]);

    await sheetDlg.locator('.number-grid__sec').scrollIntoViewIfNeeded();
    const scrolledResults = await new AxeBuilder({ page })
      .include('dialog[open]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(scrolledResults.violations).toEqual([]);
  });

  test('Axe audit on Open Auth Modal', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    await page.getByRole('button', { name: 'Đăng nhập' }).first().click();
    const authDlg = page.locator('dialog.modal[open]');
    await expect(authDlg).toBeVisible();

    const results = await new AxeBuilder({ page })
      .include('dialog.modal[open]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();

    expect(results.violations).toEqual([]);
  });

  test('Axe audit on Dò vé nhanh (/ket-qua)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/ket-qua?view=check');
    await expect(
      page.locator('.check__meta-fields select').first(),
    ).toBeVisible();

    const results = await new AxeBuilder({ page })
      .include('.check-sec')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();

    expect(results.violations).toEqual([]);
  });
});
