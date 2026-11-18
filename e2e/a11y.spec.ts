import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

/** Opens a "Thêm" / "Lọc" disclosure (details.more) the way a user would, if it is still closed. */
async function openMore(page: Page, selector: string) {
  const d = page.locator(selector).first();
  if ((await d.getAttribute('open')) === null)
    await d.locator('> summary').click();
}

test.describe('Accessibility: ARIA Labels & Live Region', () => {
  test('Skip navigation: bypass block routes keyboard focus to main content', async ({
    page,
  }) => {
    await page.goto('/');

    const skipLink = page.locator('a.skip-link');
    await expect(skipLink).toHaveAttribute('href', '#main-content');
    await expect(skipLink).toHaveText('Chuyển đến nội dung chính');

    // Initially unfocused: element is visually hidden (clipped to 1px)
    const boxBefore = await skipLink.boundingBox();
    if (boxBefore) {
      expect(boxBefore.width).toBeLessThanOrEqual(1);
      expect(boxBefore.height).toBeLessThanOrEqual(1);
    }

    // First Tab press from page load focuses the skip navigation link before navigation items
    await page.keyboard.press('Tab');
    await expect(skipLink).toBeFocused();
    await expect(skipLink).toBeVisible();

    // Verify skip link is revealed with visible dimensions
    const boxAfter = await skipLink.boundingBox();
    expect(boxAfter).not.toBeNull();
    expect(boxAfter?.width).toBeGreaterThan(50);
    expect(boxAfter?.height).toBeGreaterThan(20);

    // Capture screenshot of the revealed skip link for verification
    await page.screenshot({ path: '/tmp/skip_navigation_link.png' });

    // Activating skip link via Enter routes browser focus directly to #main-content
    await page.keyboard.press('Enter');
    const mainContent = page.locator('#main-content');
    await expect(mainContent).toBeFocused();
    await expect(mainContent).toHaveAttribute('tabindex', '-1');
  });
  test('Dò vé: verdict is in polite live region, ticket balls announce khớp / không khớp', async ({
    page,
  }) => {
    await page.goto('/ket-qua');

    // Fill numbers: 5 numbers matching the draw and 1 non-matching to test both hit and miss
    const latestBalls = page.locator('.latest .ball:not(.special)');
    await expect(latestBalls.nth(5)).toBeVisible();
    const winningNums = (await latestBalls.allTextContents()).slice(0, 5);
    // Find a number from 1 to 55 that is not in the winning draw
    const allDrawn = (
      await page.locator('.latest .ball').allTextContents()
    ).map((x) => x.replace('ĐB', '').trim());
    let missingNum = '01';
    for (let i = 1; i <= 55; i++) {
      const candidate = String(i).padStart(2, '0');
      if (!allDrawn.includes(candidate)) {
        missingNum = candidate;
        break;
      }
    }
    const ticketNums = [...winningNums, missingNum].join(' ');

    await page.getByRole('button', { name: 'Dò kỳ này' }).first().click();
    await expect(page.locator('.check select').first()).toBeVisible();
    await page.locator('.check input').fill(ticketNums);
    await page.getByRole('button', { name: 'Dò', exact: true }).click();

    // Check 1: The verification verdict is wrapped in role="status" and aria-live="polite"
    const liveRegion = page.locator(
      '.check__res [role="status"][aria-live="polite"]',
    );
    await expect(liveRegion).toBeVisible();
    const verdict = liveRegion.locator('.check__verdict');
    await expect(verdict).toBeVisible();
    await expect(verdict).toContainText('Trúng');

    // Check 2: Ticket view announces "khớp" for hit numbers and "không khớp" for missed numbers via .visually-hidden
    const hitBalls = page
      .locator('.check__row')
      .first()
      .locator('.ball:not(.is-miss)');
    const missBalls = page
      .locator('.check__row')
      .first()
      .locator('.ball.is-miss');
    await expect(hitBalls).toHaveCount(5);
    await expect(missBalls).toHaveCount(1);

    // Visual ball elements are aria-hidden with zero aria-label on generic span tags
    await expect(hitBalls.first()).toHaveAttribute('aria-hidden', 'true');
    await expect(hitBalls.first()).not.toHaveAttribute('aria-label');
    await expect(missBalls.first()).toHaveAttribute('aria-hidden', 'true');
    await expect(missBalls.first()).not.toHaveAttribute('aria-label');

    const ticketVhs = page
      .locator('.check__row')
      .first()
      .locator('.balls .visually-hidden');
    await expect(ticketVhs).toHaveCount(6);
    const hitTexts = await ticketVhs
      .filter({ hasText: /: khớp$/ })
      .allTextContents();
    const missTexts = await ticketVhs
      .filter({ hasText: /: không khớp$/ })
      .allTextContents();
    expect(hitTexts).toHaveLength(5);
    expect(missTexts).toHaveLength(1);
    expect(hitTexts[0]).toMatch(/Số \d+: khớp$/);
    expect(missTexts[0]).toMatch(/Số \d+: không khớp$/);

    // Check 3: Live region updates dynamically without a full page refresh
    await page.locator('.check input').fill('01 02 03 04 05 06');
    await page.getByRole('button', { name: 'Dò', exact: true }).click();
    await expect(verdict).toBeVisible();
  });

  test('Power 6/55 and Mega 6/45: special ball distinctions', async ({
    page,
  }) => {
    await page.goto('/ket-qua');

    // Power 6/55: 6 regular balls and 1 special ball
    await page.getByRole('button', { name: /^Power 6\/55/ }).click();
    const powerLatest = page.locator('.latest .ball');
    await expect(powerLatest).toHaveCount(7);

    // Visual balls are aria-hidden with zero aria-label on generic span tags
    await expect(powerLatest.first()).toHaveAttribute('aria-hidden', 'true');
    await expect(powerLatest.first()).not.toHaveAttribute('aria-label');
    await expect(page.locator('.latest .ball[aria-label]')).toHaveCount(0);

    // Regular balls have "Số XX", special ball has "Số đặc biệt XX" in .visually-hidden
    const powerVhs = page.locator('.latest .balls .visually-hidden');
    await expect(powerVhs).toHaveCount(7);
    for (let i = 0; i < 6; i++) {
      const text = await powerVhs.nth(i).textContent();
      expect(text).toMatch(/^Số \d{2}$/);
    }
    const specialText = await powerVhs.nth(6).textContent();
    expect(specialText).toMatch(/^Số đặc biệt \d{2}$/);

    // Mega 6/45: 6 regular balls, no special ball
    await page.getByRole('button', { name: /^Mega 6\/45/ }).click();
    const megaLatest = page.locator('.latest .ball');
    await expect(megaLatest).toHaveCount(6);
    await expect(megaLatest.first()).toHaveAttribute('aria-hidden', 'true');
    await expect(megaLatest.first()).not.toHaveAttribute('aria-label');

    const megaVhs = page.locator('.latest .balls .visually-hidden');
    await expect(megaVhs).toHaveCount(6);
    for (let i = 0; i < 6; i++) {
      const text = await megaVhs.nth(i).textContent();
      expect(text).toMatch(/^Số \d{2}$/);
      expect(text).not.toContain('đặc biệt');
    }
  });

  test('Dò với mọi kỳ (backtest): focuses the result when done and announces results in polite live region', async ({
    page,
  }) => {
    await page.goto('/ket-qua?view=check');
    await expect(page.locator('.check select').first()).toBeVisible();

    const backtestBtn = page.getByRole('button', { name: /Dò với mọi kỳ/ });
    // Empty input: button is natively disabled
    await expect(backtestBtn).toBeDisabled();

    // Fill valid ticket numbers
    const ticketNums = '05 14 27 28 33 36';
    await page.locator('.check input').fill(ticketNums);
    await expect(backtestBtn).toBeEnabled();

    // Focus and click the backtest trigger button
    await backtestBtn.focus();
    await expect(backtestBtn).toBeFocused();
    await backtestBtn.click();

    // Results container resolves with polite live region semantics (WCAG 4.1.3)
    const hist = page.locator('.check__hist');
    await expect(hist).toBeVisible({ timeout: 15_000 });

    // Once done, focus moves to the result so it is not left under the fold on phones
    await expect(hist).toBeFocused();
    await expect(hist).toBeInViewport();

    await expect(hist).toHaveAttribute('role', 'status');
    await expect(hist).toHaveAttribute('aria-live', 'polite');

    // Complete backtest statistics are present
    await expect(hist).toContainText('Mua bộ số này');
    await expect(hist).toContainText('chi');
    await expect(hist).toContainText('nhận');
    await expect(hist).toContainText('Chọn bừa 20 bộ số');

    // Capture screenshot for PR artifact
    await page.screenshot({
      path: '/tmp/backtest_live_region.png',
      fullPage: true,
    });
  });

  test('Max 3D: stubs announce prize tier status', async ({ page }) => {
    await page.goto('/ket-qua');
    await page.locator('button[data-game="max3d"]').click();

    const tiers = page.locator('.latest .tier');
    await expect(tiers).toHaveCount(4);

    // Visual stubs are aria-hidden with zero aria-label on generic span tags
    await expect(page.locator('.latest .stub[aria-label]')).toHaveCount(0);

    const specialTierStubs = tiers.nth(0).locator('.stub');
    await expect(specialTierStubs.first()).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    await expect(specialTierStubs.first()).not.toHaveAttribute('aria-label');
    await expect(tiers.nth(0).locator('.visually-hidden').first()).toHaveText(
      /^Giải đặc biệt: \d{3}$/,
    );

    const firstTierStubs = tiers.nth(1).locator('.stub');
    await expect(firstTierStubs.first()).toHaveAttribute('aria-hidden', 'true');
    await expect(firstTierStubs.first()).not.toHaveAttribute('aria-label');
    await expect(tiers.nth(1).locator('.visually-hidden').first()).toHaveText(
      /^Giải nhất: \d{3}$/,
    );

    const secondTierStubs = tiers.nth(2).locator('.stub');
    await expect(secondTierStubs.first()).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    await expect(secondTierStubs.first()).not.toHaveAttribute('aria-label');
    await expect(tiers.nth(2).locator('.visually-hidden').first()).toHaveText(
      /^Giải nhì: \d{3}$/,
    );

    const thirdTierStubs = tiers.nth(3).locator('.stub');
    await expect(thirdTierStubs.first()).toHaveAttribute('aria-hidden', 'true');
    await expect(thirdTierStubs.first()).not.toHaveAttribute('aria-label');
    await expect(tiers.nth(3).locator('.visually-hidden').first()).toHaveText(
      /^Giải ba: \d{3}$/,
    );
  });

  test('Dò vé: winning result renders dedicated celebration replay button "Bắn lại pháo hoa" navigable via keyboard Tab, Enter, and Space', async ({
    page,
  }) => {
    await page.goto('/ket-qua');

    const latest = page.locator('.latest .ball:not(.special)');
    await expect(latest.nth(5)).toBeVisible();
    const balls = (await latest.allTextContents()).slice(0, 6);
    const nums = balls.join(' ');

    await page.getByRole('button', { name: 'Dò kỳ này' }).first().click();
    await expect(page.locator('.check select').first()).toBeVisible();
    await page.locator('.check input').fill(nums);
    await page.getByRole('button', { name: 'Dò', exact: true }).click();

    // 1. Winning container renders
    const winContainer = page.locator('.check__res.is-win');
    await expect(winContainer).toBeVisible();

    // 2. Non-interactive container does not have fake button roles or keyboard focusability (Requirement 6, WCAG F54)
    await expect(winContainer).not.toHaveAttribute('role', 'button');
    await expect(winContainer).not.toHaveAttribute('tabindex', '0'); // -1 only: focused by script after a check, never a tab stop

    // 3. Dedicated replay button exists with accessible name "Bắn lại pháo hoa" (Requirements 1, 3, 4)
    await openMore(page, '.check__res-more');
    const replayBtn = page.getByRole('button', { name: 'Bắn lại pháo hoa' });
    await expect(replayBtn).toBeVisible();
    await expect(replayBtn).toHaveAttribute('type', 'button');
    await expect(replayBtn).toHaveClass(/linkish/);
    await expect(replayBtn).toHaveClass(/tk__replay/);

    // Initial fireworks attached
    const fireworks = winContainer.locator('.fw');
    await expect(fireworks).toBeAttached();

    // 4. Keyboard focus and activation (Scenario 1, Requirement 5)
    await replayBtn.focus();
    await expect(replayBtn).toBeFocused();

    // Activating via Enter key
    await page.keyboard.press('Enter');
    await expect(winContainer.locator('.fw')).toBeAttached();

    // Activating via Space key
    await page.keyboard.press('Space');
    await expect(winContainer.locator('.fw')).toBeAttached();

    // Activating via Pointer Click
    await replayBtn.click();
    await expect(winContainer.locator('.fw')).toBeAttached();

    // Verify share button also remains operational next to replay button
    const shareBtn = page.getByRole('button', { name: 'Khoe vé trúng' });
    await expect(shareBtn).toBeVisible();

    // Capture screenshot for PR artifact
    await page.screenshot({
      path: '/tmp/celebration_replay_button.png',
      fullPage: true,
    });
  });

  test('MyStats: spending scale decoupled from large returns, budget threshold marker on over-budget months, and visible legend on mobile', async ({
    page,
  }) => {
    const mockJwt =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJtb2NrLXVzZXItMTIzIiwiZW1haWwiOiJwbGF5ZXJAZXhhbXBsZS5jb20iLCJyb2xlIjoiYXV0aGVudGljYXRlZCIsImV4cCI6MjUwMDAwMDAwMH0.mock';

    await page.addInitScript(
      ({ token }) => {
        localStorage.setItem(
          'sb-lvnzcwjxreamelewdwql-auth-token',
          JSON.stringify({
            access_token: token,
            refresh_token: 'mock-refresh-token',
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            expires_in: 3600,
            token_type: 'bearer',
            user: {
              id: 'mock-user-123',
              email: 'player@example.com',
              aud: 'authenticated',
              role: 'authenticated',
              user_metadata: { app: 'vietlott' },
            },
          }),
        );
      },
      { token: mockJwt },
    );

    await page.route('**/*', async (route) => {
      const url = route.request().url();
      if (route.request().method() === 'OPTIONS') {
        return route.fulfill({
          status: 204,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
            'access-control-allow-headers': '*',
          },
        });
      }
      if (url.includes('/auth/v1/user')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: {
            'access-control-allow-origin': '*',
          },
          body: JSON.stringify({
            id: 'mock-user-123',
            email: 'player@example.com',
            aud: 'authenticated',
            role: 'authenticated',
            user_metadata: { app: 'vietlott' },
          }),
        });
      }
      if (
        url.includes('/rest/v1/vietlott_settings?') ||
        url.endsWith('/rest/v1/vietlott_settings')
      ) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: {
            'access-control-allow-origin': '*',
            'content-range': '0-0/1',
          },
          body: JSON.stringify({
            owner: 'mock-user-123',
            salt: 'VF-123456',
            budget: 1000000,
            buy_time: '17:30',
            avoid_popular: true,
            start_date: '2026-09-01',
            email: 'player@example.com',
            reminder_min: 30,
            pause_until: null,
            plan: { power655: true },
          }),
        });
      }
      if (url.includes('/rest/v1/vietlott_tickets')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: {
            'access-control-allow-origin': '*',
          },
          body: JSON.stringify([
            {
              id: 'ticket-oct-1',
              game: 'power655',
              draw_key: '2026-10-15',
              draw_date: '2026-10-15',
              draw_ti: 1,
              draw_id: 1410,
              draw_at: '2026-10-15T18:00:00.000Z',
              pick: { nums: [5, 14, 27, 28, 33, 36] },
              method: 'Tự chọn',
              stake: 500000,
              fee: 0,
              confirmed_at: '2026-10-15T10:00:00.000Z',
              actual_won: null,
            },
            {
              id: 'ticket-nov-1',
              game: 'power655',
              draw_key: '2026-11-05',
              draw_date: '2026-11-05',
              draw_ti: 1,
              draw_id: 1420,
              draw_at: '2026-11-05T18:00:00.000Z',
              pick: { nums: [1, 2, 3, 4, 5, 6] },
              method: 'Tự chọn',
              stake: 1200000,
              fee: 0,
              confirmed_at: '2026-11-05T10:00:00.000Z',
              actual_won: null,
            },
          ]),
        });
      }
      if (url.includes('/rest/v1/vietlott_settlements')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: {
            'access-control-allow-origin': '*',
          },
          body: JSON.stringify([
            {
              ticket_id: 'ticket-oct-1',
              status: 'settled',
              prize_label: 'Jackpot 1',
              prize_rule: 45000000000,
              prize_after_tax: 40500000000,
            },
            {
              ticket_id: 'ticket-nov-1',
              status: 'settled',
              prize_label: 'Không trúng',
              prize_rule: 0,
              prize_after_tax: 0,
            },
          ]),
        });
      }
      if (url.includes('/rest/v1/vietlott_settings_history')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: {
            'access-control-allow-origin': '*',
          },
          body: JSON.stringify([
            {
              effective_from: '2026-09-01',
              settings: {
                budget: 1000000,
                buyTime: '17:30',
                plan: { power655: true },
              },
            },
          ]),
        });
      }
      if (url.includes('/rest/v1/vietlott_profiles')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: {
            'access-control-allow-origin': '*',
          },
          body: JSON.stringify({ nickname: 'Nguyen Van A', share_wins: false }),
        });
      }
      const anonKey =
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx2bnpjd2p4cmVhbWVsZXdkd3FsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE2NTYwNjIsImV4cCI6MjEwNzIzMjA2Mn0.dDKcFIJF0QCRUxeU6Tcwy0OhY75kkNBcCRzY5uwgkCI';
      const headers = {
        ...route.request().headers(),
        authorization: `Bearer ${anonKey}`,
      };
      return route.continue({ headers });
    });

    try {
      await page.goto('/so-ve');

      // Open "Thống kê của tôi" section
      const statsDetails = page.locator('details.stats');
      await expect(statsDetails).toBeVisible();
      await statsDetails.locator('summary').click();

      // 1. Visible bar legend displayed before the monthly list
      const legend = page.locator('.stats__months .months__legend');
      await expect(legend).toBeVisible();
      await expect(legend.getByText('Đã chi')).toBeVisible();
      await expect(legend.getByText('Nhận lại')).toBeVisible();
      await expect(legend.getByText(/Hạn mức|Ngân sách/)).toBeVisible();

      // 2. Large returns do not compress spend bars
      // In Oct 2026: spent = 500k, budget = 1M, got = 40.5B.
      // spendScale is Math.max(budget, spent) = 1M (not 40.5B).
      // The bar width ratio is 500k / 1M = 0.5.
      const octRow = page
        .locator('.months__row')
        .filter({ hasText: 'Tháng 10/2026' });
      await expect(octRow).toBeVisible();
      const octBars = octRow.locator('.months__bars');
      await expect(octBars).toHaveAttribute('aria-label', /trong ngân sách/);
      const octSpendBar = octRow.locator('.months__bar').first();
      await expect(octSpendBar).not.toHaveClass(/is-over/);
      await expect(octSpendBar.locator('.months__marker')).toHaveCount(0);
      const octSpendBarFill = octSpendBar.locator('i');
      const octStyle = await octSpendBarFill.getAttribute('style');
      expect(octStyle).toContain('--w: 0.5');

      // Confirm that the spend bar width is proportional (~50% width), not a 4px sliver
      const octBarBox = await octSpendBar.boundingBox();
      const octFillBox = await octSpendBarFill.boundingBox();
      expect(octBarBox).not.toBeNull();
      expect(octFillBox).not.toBeNull();
      if (octBarBox && octFillBox) {
        expect(octFillBox.width).toBeGreaterThan(20);
        expect(Math.abs(octFillBox.width / octBarBox.width - 0.5)).toBeLessThan(
          0.08,
        );
      }

      // 3. Over-budget month renders warning state and threshold marker
      // In Nov 2026: spent = 1.2M, budget = 1M -> is-over
      const novRow = page
        .locator('.months__row')
        .filter({ hasText: 'Tháng 11/2026' });
      await expect(novRow).toBeVisible();
      const novBars = novRow.locator('.months__bars');
      await expect(novBars).toHaveAttribute('aria-label', /vượt ngân sách/);
      const novSpendBar = novRow.locator('.months__bar').first();
      await expect(novSpendBar).toHaveClass(/is-over/);
      const novMarker = novSpendBar.locator('.months__marker');
      await expect(novMarker).toBeVisible();
      const novMarkerStyle = await novMarker.getAttribute('style');
      expect(novMarkerStyle).toMatch(/83\.33/); // 1,000,000 / 1,200,000 * 100%

      // 4. Capture screenshot
      await page.screenshot({
        path: '/tmp/budget_threshold_marker_legend.png',
        fullPage: true,
      });
    } finally {
      await page.evaluate(() => localStorage.clear());
      await page.unrouteAll();
    }
  });

  test('Phương pháp: statistical trial results table has scope="col" on column headers and scope="row" on row headers', async ({
    page,
  }) => {
    await page.goto('/phuong-phap');

    // Wait for async Supabase data to load
    const detailsSection = page.locator('details.fold-sec');
    await expect(detailsSection).toBeVisible({ timeout: 15_000 });
    await detailsSection.locator('> summary').click();

    // Expand the first game method's trial table (Power 6/55)
    const methodItem = detailsSection.locator('ul.methods > li').first();
    await expect(methodItem).toBeVisible();
    await methodItem.locator('details.method > summary').click();
    const innerMethod = methodItem.locator('details:not(.method) > summary');
    if ((await innerMethod.count()) > 0) await innerMethod.click();

    const table = methodItem.locator('table');
    await expect(table).toBeVisible();

    // Check 1: All column headers in thead have scope="col"
    const colHeaders = table.locator('thead th');
    const colCount = await colHeaders.count();
    expect(colCount).toBeGreaterThan(0);
    for (let i = 0; i < colCount; i++) {
      await expect(colHeaders.nth(i)).toHaveAttribute('scope', 'col');
    }

    // Check 2: All method row title cells in tbody are th elements with scope="row" and class "full"
    const rowHeaders = table.locator('tbody th');
    const rowCount = await rowHeaders.count();
    expect(rowCount).toBeGreaterThan(0);
    for (let i = 0; i < rowCount; i++) {
      const header = rowHeaders.nth(i);
      await expect(header).toHaveAttribute('scope', 'row');
      await expect(header).toHaveClass(/full/);
    }

    // Check 3: Verify Bingo 18 conditional column also has scope="col"
    const bingoItem = detailsSection.locator('li[data-game="bingo18"]');
    await bingoItem.locator('details.method > summary').click();
    const innerBingo = bingoItem.locator('details:not(.method) > summary');
    if ((await innerBingo.count()) > 0) await innerBingo.click();
    const bingoTable = bingoItem.locator('table');
    await expect(bingoTable).toBeVisible();

    const bingoSpecialCol = bingoTable.locator('thead th', {
      hasText: 'Nhận lại thực tế, lý thuyết',
    });
    await expect(bingoSpecialCol).toHaveCount(1);
    await expect(bingoSpecialCol).toHaveAttribute('scope', 'col');

    const bingoColHeaders = bingoTable.locator('thead th');
    const bingoColCount = await bingoColHeaders.count();
    for (let i = 0; i < bingoColCount; i++) {
      await expect(bingoColHeaders.nth(i)).toHaveAttribute('scope', 'col');
    }

    const bingoRowHeaders = bingoTable.locator('tbody th');
    const bingoRowCount = await bingoRowHeaders.count();
    expect(bingoRowCount).toBeGreaterThan(0);
    for (let i = 0; i < bingoRowCount; i++) {
      await expect(bingoRowHeaders.nth(i)).toHaveAttribute('scope', 'row');
      await expect(bingoRowHeaders.nth(i)).toHaveClass(/full/);
    }

    // Capture screenshot for PR artifact
    const isMobile = (page.viewportSize()?.width ?? 1280) < 768;
    const screenshotPath = isMobile
      ? '/tmp/table_header_scopes_mobile.png'
      : '/tmp/table_header_scopes.png';
    await page.screenshot({ path: screenshotPath, fullPage: true });
  });

  test('Theme toggle: announces active mode and exposes aria-pressed state transitions', async ({
    page,
  }) => {
    await page.goto('/');

    // 1. Initial state (light theme by default)
    const toggleBtn = page
      .locator('button.iconbtn')
      .filter({ has: page.locator('.if-light') });
    await expect(toggleBtn).toBeVisible();
    await expect(toggleBtn).toHaveAttribute('type', 'button');
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(toggleBtn).toHaveAttribute(
      'aria-label',
      'Giao diện sáng, chuyển sang giao diện tối',
    );
    await expect(toggleBtn).toHaveAttribute(
      'title',
      'Giao diện sáng, chuyển sang giao diện tối',
    );

    // 2. Click to toggle to dark mode
    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(toggleBtn).toHaveAttribute(
      'aria-label',
      'Giao diện tối, chuyển sang giao diện sáng',
    );
    await expect(toggleBtn).toHaveAttribute(
      'title',
      'Giao diện tối, chuyển sang giao diện sáng',
    );
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // 3. Click again to toggle back to light mode
    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(toggleBtn).toHaveAttribute(
      'aria-label',
      'Giao diện sáng, chuyển sang giao diện tối',
    );
    await expect(toggleBtn).toHaveAttribute(
      'title',
      'Giao diện sáng, chuyển sang giao diện tối',
    );
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // 4. Keyboard activation via Enter and Space
    await toggleBtn.focus();
    await expect(toggleBtn).toBeFocused();

    // Toggle to dark with Enter
    await page.keyboard.press('Enter');
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Toggle back to light with Space
    await page.keyboard.press('Space');
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // Toggle back to dark to capture screenshot in dark mode
    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({
      path: '/tmp/theme_toggle_a11y.png',
      fullPage: true,
    });
  });

  test('TextSize: accessible name contains visible label AA (WCAG 2.2 SC 2.5.3 Label in Name)', async ({
    page,
  }) => {
    await page.goto('/');

    const textSizeBtn = page.locator('button.textsize');
    await expect(textSizeBtn).toBeVisible();

    // Visual label contains "AA"
    const visibleText =
      (await textSizeBtn.textContent())?.replace(/\s+/g, '') ?? '';
    expect(visibleText).toBe('AA');

    // Accessible name contains the visible label string "AA" (Technique G208, Failure F96)
    await expect(textSizeBtn).toHaveAttribute('aria-label', 'AA, chữ to');
    await expect(textSizeBtn).toHaveAccessibleName(/AA/);
    await expect(textSizeBtn).toHaveAccessibleName('AA, chữ to');

    const accessibleName = await textSizeBtn.getAttribute('aria-label');
    expect(accessibleName).toContain(visibleText);

    // Initial title and state
    await expect(textSizeBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(textSizeBtn).toHaveAttribute('title', 'AA, chữ to');

    // Toggling updates state and title
    await textSizeBtn.click();
    await expect(textSizeBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(textSizeBtn).toHaveAttribute('title', 'AA, chữ to đang bật');

    // Reverting toggle
    await textSizeBtn.click();
    await expect(textSizeBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(textSizeBtn).toHaveAttribute('title', 'AA, chữ to');

    // Capture screenshot for PR artifact
    await page.screenshot({ path: '/tmp/text_size_button.png' });
  });
});

test.describe('Accessibility: Semantic Visible Page Headers (WCAG 2.2 SC 1.3.1, SC 2.4.6)', () => {
  const routes = [
    {
      path: '/so-ve',
      expectedHeading: 'Sổ vé',
      name: 'Tickets Ledger',
    },
    { path: '/ket-qua', expectedHeading: 'Kết quả', name: 'Results' },
    {
      path: '/phuong-phap',
      expectedHeading: 'Phương pháp chọn vé',
      name: 'Methods',
    },
    {
      path: '/thiet-lap',
      expectedHeading: 'Kế hoạch',
      name: 'Settings',
    },
    {
      path: '/',
      expectedHeading: 'Chơi Vietlott có kế hoạch',
      name: 'Guest Home',
    },
  ];

  for (const { path, expectedHeading, name } of routes) {
    test(`${name} (${path}) renders visible level-one heading and has zero axe page-has-heading-one violations`, async ({
      page,
    }) => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');

      const h1 = page.getByRole('heading', { level: 1 });
      await expect(h1).toHaveCount(1);
      await expect(h1).toBeVisible();
      await expect(h1).toHaveText(expectedHeading);

      const accessibilityScanResults = await new AxeBuilder({ page })
        .withRules(['page-has-heading-one'])
        .analyze();
      expect(accessibilityScanResults.violations).toEqual([]);
    });
  }

  test('Authenticated home view renders visible level-one heading "Hôm nay" and has zero axe page-has-heading-one violations', async ({
    page,
  }) => {
    const mockUser = {
      id: '00000000-0000-0000-0000-000000000001',
      email: 'player@example.com',
      app_metadata: {},
      user_metadata: { app: 'vietlott' },
      aud: 'authenticated',
      role: 'authenticated',
    };

    const anonKey =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx2bnpjd2p4cmVhbWVsZXdkd3FsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE2NTYwNjIsImV4cCI6MjEwNzIzMjA2Mn0.dDKcFIJF0QCRUxeU6Tcwy0OhY75kkNBcCRzY5uwgkCI';

    await page.addInitScript((user) => {
      window.localStorage.setItem(
        'sb-lvnzcwjxreamelewdwql-auth-token',
        JSON.stringify({
          access_token: 'fake.access.token',
          refresh_token: 'fake.refresh.token',
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user,
        }),
      );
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
      if (url.includes('vietlott_profiles')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ nickname: 'PlayerOne', share_wins: false }),
        });
      }
      if (url.includes('vietlott_tickets')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([]),
        });
      }
      const headers = {
        ...route.request().headers(),
        authorization: `Bearer ${anonKey}`,
      };
      return route.continue({ headers });
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toHaveText('Hôm nay', { timeout: 15_000 });
    await expect(h1).toBeVisible();

    const accessibilityScanResults = await new AxeBuilder({ page })
      .withRules(['page-has-heading-one'])
      .analyze();
    expect(accessibilityScanResults.violations).toEqual([]);

    await page.screenshot({ path: '/tmp/page_header_home_authenticated.png' });
  });

  test('Primary views maintain hierarchical heading outline without skipping levels', async ({
    page,
  }) => {
    for (const { path } of routes) {
      await page.goto(path);
      await page
        .getByRole('heading', { level: 1 })
        .waitFor({ state: 'visible' });

      const headingLevels = await page.evaluate(() => {
        const headings = Array.from(
          document.querySelectorAll(
            'main h1, main h2, main h3, main h4, main h5, main h6',
          ),
        );
        return headings.map((h) => Number.parseInt(h.tagName.slice(1), 10));
      });

      expect(headingLevels.length).toBeGreaterThan(0);
      expect(headingLevels[0]).toBe(1);

      for (let i = 1; i < headingLevels.length; i++) {
        const prev = headingLevels[i - 1];
        const curr = headingLevels[i];
        expect(curr).toBeLessThanOrEqual(prev + 1);
      }
    }
  });

  test('Capture visual screenshots of all primary view page headers', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('heading', { level: 1 }).waitFor({ state: 'visible' });
    await page.screenshot({ path: '/tmp/page_header_home_guest.png' });

    await page.goto('/ket-qua');
    await page.getByRole('heading', { level: 1 }).waitFor({ state: 'visible' });
    await page.screenshot({ path: '/tmp/page_header_results.png' });

    await page.goto('/phuong-phap');
    await page.getByRole('heading', { level: 1 }).waitFor({ state: 'visible' });
    await page.screenshot({ path: '/tmp/page_header_methods.png' });

    await page.goto('/thiet-lap');
    await page.getByRole('heading', { level: 1 }).waitFor({ state: 'visible' });
    await page.screenshot({ path: '/tmp/page_header_settings.png' });
  });
});

test.describe('Accessibility: Auth Modal Focus Restoration (WCAG 2.4.3)', () => {
  test('dismissing modal via close button restores focus to invoking button', async ({
    page,
  }) => {
    await page.goto('/');
    const signInBtn = page.getByRole('button', {
      name: 'Đăng nhập',
      exact: true,
    });
    await expect(signInBtn).toBeVisible();

    await signInBtn.click();
    const dlg = page.locator('dialog.modal');
    await expect(dlg).toHaveAttribute('open', '');

    const closeBtn = dlg.getByRole('button', { name: 'Đóng' });
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();

    await expect(dlg).not.toHaveAttribute('open');
    await expect(signInBtn).toBeFocused();
  });

  test('dismissing modal via Escape key restores focus to invoking button', async ({
    page,
  }) => {
    await page.goto('/');
    const signInBtn = page.getByRole('button', {
      name: 'Đăng nhập',
      exact: true,
    });
    await expect(signInBtn).toBeVisible();

    await signInBtn.focus();
    await page.keyboard.press('Enter');
    const dlg = page.locator('dialog.modal');
    await expect(dlg).toHaveAttribute('open', '');

    await page.keyboard.press('Escape');
    await expect(dlg).not.toHaveAttribute('open');
    await expect(signInBtn).toBeFocused();
  });

  test('dismissing modal when trigger unmounts falls back to topbar wordmark', async ({
    page,
  }) => {
    await page.goto('/');
    const signInBtn = page.getByRole('button', {
      name: 'Đăng nhập',
      exact: true,
    });
    await expect(signInBtn).toBeVisible();

    await signInBtn.click();
    const dlg = page.locator('dialog.modal');
    await expect(dlg).toHaveAttribute('open', '');

    // Capture screenshot of auth modal dialog for PR artifact
    await page.screenshot({
      path: '/tmp/auth_modal_dialog.png',
      fullPage: true,
    });

    // Unmount/detach the invoking button while modal is open
    await page.evaluate(() => {
      const btn = document.querySelector('.topbar__user button.btn');
      btn?.remove();
    });

    // Dismiss via Escape key
    await page.keyboard.press('Escape');
    await expect(dlg).not.toHaveAttribute('open');

    // Focus falls back to the topbar wordmark link (.wordmark)
    const wordmark = page.locator('header.topbar .wordmark');
    await expect(wordmark).toBeFocused();

    // Capture screenshot of wordmark focus fallback
    await page.screenshot({
      path: '/tmp/auth_modal_wordmark_fallback.png',
      fullPage: true,
    });
  });
});
