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

    // Check 2: Ticket view announces "khớp" for hit numbers and "không khớp" for missed numbers via .visually-hidden
    const hitBalls = page.locator('.check__row').first().locator('.ball:not(.is-miss)');
    const missBalls = page.locator('.check__row').first().locator('.ball.is-miss');
    await expect(hitBalls).toHaveCount(5);
    await expect(missBalls).toHaveCount(1);

    // Visual ball elements are aria-hidden with zero aria-label on generic span tags
    await expect(hitBalls.first()).toHaveAttribute('aria-hidden', 'true');
    await expect(hitBalls.first()).not.toHaveAttribute('aria-label');
    await expect(missBalls.first()).toHaveAttribute('aria-hidden', 'true');
    await expect(missBalls.first()).not.toHaveAttribute('aria-label');

    const ticketVhs = page.locator('.check__row').first().locator('.balls .visually-hidden');
    await expect(ticketVhs).toHaveCount(6);
    const hitTexts = await ticketVhs.filter({ hasText: /: khớp$/ }).allTextContents();
    const missTexts = await ticketVhs.filter({ hasText: /: không khớp$/ }).allTextContents();
    expect(hitTexts).toHaveLength(5);
    expect(missTexts).toHaveLength(1);
    expect(hitTexts[0]).toMatch(/Số \d+: khớp$/);
    expect(missTexts[0]).toMatch(/Số \d+: không khớp$/);

    // Check 3: Live region updates dynamically without a full page refresh
    await page.locator('.check input').fill('01 02 03 04 05 06');
    await page.getByRole('button', { name: 'Dò', exact: true }).click();
    await expect(verdict).toBeVisible();
  });

  test('Power 6/55 and Mega 6/45: special ball distinctions', async ({ page }) => {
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

  test('Max 3D: stubs announce prize tier status', async ({ page }) => {
    await page.goto('/ket-qua');
    await page.locator('button[data-game="max3d"]').click();

    const tiers = page.locator('.latest .tier');
    await expect(tiers).toHaveCount(4);

    // Visual stubs are aria-hidden with zero aria-label on generic span tags
    await expect(page.locator('.latest .stub[aria-label]')).toHaveCount(0);

    const specialTierStubs = tiers.nth(0).locator('.stub');
    await expect(specialTierStubs.first()).toHaveAttribute('aria-hidden', 'true');
    await expect(specialTierStubs.first()).not.toHaveAttribute('aria-label');
    await expect(tiers.nth(0).locator('.visually-hidden').first()).toHaveText(/^Giải đặc biệt: \d{3}$/);

    const firstTierStubs = tiers.nth(1).locator('.stub');
    await expect(firstTierStubs.first()).toHaveAttribute('aria-hidden', 'true');
    await expect(firstTierStubs.first()).not.toHaveAttribute('aria-label');
    await expect(tiers.nth(1).locator('.visually-hidden').first()).toHaveText(/^Giải nhất: \d{3}$/);

    const secondTierStubs = tiers.nth(2).locator('.stub');
    await expect(secondTierStubs.first()).toHaveAttribute('aria-hidden', 'true');
    await expect(secondTierStubs.first()).not.toHaveAttribute('aria-label');
    await expect(tiers.nth(2).locator('.visually-hidden').first()).toHaveText(/^Giải nhì: \d{3}$/);

    const thirdTierStubs = tiers.nth(3).locator('.stub');
    await expect(thirdTierStubs.first()).toHaveAttribute('aria-hidden', 'true');
    await expect(thirdTierStubs.first()).not.toHaveAttribute('aria-label');
    await expect(tiers.nth(3).locator('.visually-hidden').first()).toHaveText(/^Giải ba: \d{3}$/);
  });
});
