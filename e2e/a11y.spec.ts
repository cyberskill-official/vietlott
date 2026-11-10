import { expect, test } from '@playwright/test';

test.describe('Accessibility: ARIA Labels & Live Region', () => {
  test('Dò vé: verdict is in polite live region, ticket balls announce khớp / không khớp', async ({ page }) => {
    await page.goto('/ket-qua');
    await expect(page.locator('.check select').first()).toBeVisible();

    // Fill numbers: 5 numbers matching the draw and 1 non-matching to test both hit and miss
    const latestBalls = page.locator('.latest .ball:not(.special)');
    await expect(latestBalls.nth(5)).toBeVisible();
    const winningNums = (await latestBalls.allTextContents()).slice(0, 5);
    // Find a number from 1 to 55 that is not in the winning draw
    const allDrawn = (await page.locator('.latest .ball').allTextContents()).map(x => x.replace('ĐB', '').trim());
    let missingNum = '01';
    for (let i = 1; i <= 55; i++) {
      const candidate = String(i).padStart(2, '0');
      if (!allDrawn.includes(candidate)) {
        missingNum = candidate;
        break;
      }
    }
    const ticketNums = [...winningNums, missingNum].join(' ');

    await page.locator('.check input').fill(ticketNums);
    await page.getByRole('button', { name: 'Dò', exact: true }).click();

    // Check 1: The verification verdict is wrapped in role="status" and aria-live="polite"
    const liveRegion = page.locator('.check__res [role="status"][aria-live="polite"]');
    await expect(liveRegion).toBeVisible();
    const verdict = liveRegion.locator('.check__verdict');
    await expect(verdict).toBeVisible();
    await expect(verdict).toContainText('Trúng');

    // Check 2: Ticket view announces "khớp" for hit numbers and "không khớp" for missed numbers
    const hitBalls = page.locator('.check__row').first().locator('.ball:not(.is-miss)');
    const missBalls = page.locator('.check__row').first().locator('.ball.is-miss');
    await expect(hitBalls).toHaveCount(5);
    await expect(missBalls).toHaveCount(1);

    const hitLabel = await hitBalls.first().getAttribute('aria-label');
    expect(hitLabel).toMatch(/Số \d+: khớp/);

    const missLabel = await missBalls.first().getAttribute('aria-label');
    expect(missLabel).toMatch(/Số \d+: không khớp/);

    // Check 3: Live region updates dynamically without a full page refresh
    await page.locator('.check input').fill('01 02 03 04 05 06');
    await page.getByRole('button', { name: 'Dò', exact: true }).click();
    await expect(verdict).toBeVisible();

    // Capture screenshot for PR
    await page.screenshot({ path: '/tmp/ticket-check-a11y.png', fullPage: false });
  });

  test('Power 6/55 and Mega 6/45: special ball distinctions', async ({ page }) => {
    await page.goto('/ket-qua');

    // Power 6/55: 6 regular balls and 1 special ball
    await page.getByRole('button', { name: /^Power 6\/55/ }).click();
    const powerLatest = page.locator('.latest .ball');
    await expect(powerLatest).toHaveCount(7);

    // Regular balls have "Số XX", special ball has "Số đặc biệt XX"
    for (let i = 0; i < 6; i++) {
      const label = await powerLatest.nth(i).getAttribute('aria-label');
      expect(label).toMatch(/^Số \d{2}$/);
    }
    const specialLabel = await powerLatest.nth(6).getAttribute('aria-label');
    expect(specialLabel).toMatch(/^Số đặc biệt \d{2}$/);

    // Mega 6/45: 6 regular balls, no special ball
    await page.getByRole('button', { name: /^Mega 6\/45/ }).click();
    const megaLatest = page.locator('.latest .ball');
    await expect(megaLatest).toHaveCount(6);

    for (let i = 0; i < 6; i++) {
      const label = await megaLatest.nth(i).getAttribute('aria-label');
      expect(label).toMatch(/^Số \d{2}$/);
      expect(label).not.toContain('đặc biệt');
    }

    // Capture screenshot of results page for PR
    await page.screenshot({ path: '/tmp/results-balls-a11y.png', fullPage: false });
  });

  test('Max 3D: stubs announce prize tier status', async ({ page }) => {
    await page.goto('/ket-qua');
    await page.locator('button[data-game="max3d"]').click();

    const tiers = page.locator('.latest .tier');
    await expect(tiers).toHaveCount(4);

    const specialTierStubs = tiers.nth(0).locator('.stub');
    await expect(specialTierStubs.first()).toHaveAttribute('aria-label', /^Giải đặc biệt: \d{3}$/);

    const firstTierStubs = tiers.nth(1).locator('.stub');
    await expect(firstTierStubs.first()).toHaveAttribute('aria-label', /^Giải nhất: \d{3}$/);

    const secondTierStubs = tiers.nth(2).locator('.stub');
    await expect(secondTierStubs.first()).toHaveAttribute('aria-label', /^Giải nhì: \d{3}$/);

    const thirdTierStubs = tiers.nth(3).locator('.stub');
    await expect(thirdTierStubs.first()).toHaveAttribute('aria-label', /^Giải ba: \d{3}$/);
  });
});
