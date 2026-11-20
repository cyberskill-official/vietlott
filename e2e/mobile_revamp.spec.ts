import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const NOW_ISO = '2026-11-12T10:00:00+07:00';
const FRESH_ISO = '2026-11-12T09:50:00+07:00';

const MOCK_DRAWS: Record<string, Record<string, unknown>[]> = {
  power655: [
    {
      game: 'power655',
      draw_id: 1423,
      draw_date: '2026-11-10',
      draw_time: '18:00:00',
      draw_at: '2026-11-10T11:00:00.000Z',
      numbers: [3, 14, 22, 35, 44, 53, 19],
      jackpot: 145_000_000_000,
      status: 'verified',
      prizes: [{ tier: 'J.pot', winners: 0, value: 145_000_000_000 }],
    },
    {
      game: 'power655',
      draw_id: 1422,
      draw_date: '2026-11-07',
      draw_time: '18:00:00',
      draw_at: '2026-11-07T11:00:00.000Z',
      numbers: [5, 11, 20, 31, 40, 50, 12],
      jackpot: 138_000_000_000,
      status: 'verified',
      prizes: [{ tier: 'J.pot', winners: 0, value: 138_000_000_000 }],
    },
  ],
  mega645: [
    {
      game: 'mega645',
      draw_id: 1586,
      draw_date: '2026-11-11',
      draw_time: '18:00:00',
      draw_at: '2026-11-11T11:00:00.000Z',
      numbers: [4, 12, 19, 25, 38, 41],
      jackpot: 52_000_000_000,
      status: 'verified',
      prizes: [{ tier: 'J.pot', winners: 0, value: 52_000_000_000 }],
    },
  ],
  lotto535: [
    {
      game: 'lotto535',
      draw_id: 1002,
      draw_date: '2026-11-11',
      draw_time: '21:00:00',
      draw_at: '2026-11-11T14:00:00.000Z',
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
      draw_date: '2026-11-11',
      draw_time: '18:00:00',
      draw_at: '2026-11-11T11:00:00.000Z',
      numbers: [
        '123',
        '456',
        '111',
        '222',
        '333',
        '444',
        '555',
        '666',
        '777',
        '888',
        '999',
        '001',
        '002',
        '003',
        '004',
        '005',
        '006',
        '007',
        '008',
        '009',
      ],
      jackpot: null,
      status: 'verified',
      prizes: null,
    },
  ],
  max3dpro: [
    {
      game: 'max3dpro',
      draw_id: 401,
      draw_date: '2026-11-10',
      draw_time: '18:00:00',
      draw_at: '2026-11-10T11:00:00.000Z',
      numbers: [
        '123',
        '456',
        '111',
        '222',
        '333',
        '444',
        '555',
        '666',
        '777',
        '888',
        '999',
        '001',
        '002',
        '003',
        '004',
        '005',
        '006',
        '007',
        '008',
        '009',
      ],
      jackpot: null,
      status: 'verified',
      prizes: null,
    },
  ],
  bingo18: [
    {
      game: 'bingo18',
      draw_id: 22100,
      draw_date: '2026-11-12',
      draw_time: '10:00:00',
      draw_at: '2026-11-12T03:00:00.000Z',
      numbers: ['1', '3', '6'],
      jackpot: null,
      status: 'verified',
      prizes: null,
    },
  ],
};

async function installPublicMocks(page: Page) {
  await page.clock.install({ time: new Date(NOW_ISO) });
  await page.route('**/rest/v1/**', (route) => {
    const url = route.request().url();
    const json = (body: unknown) => ({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
    if (url.includes('vietlott_draws')) {
      const m = /game=eq\.([a-z0-9]+)/.exec(url);
      const game = m?.[1] ?? 'power655';
      return route.fulfill(json(MOCK_DRAWS[game] ?? MOCK_DRAWS.power655));
    }
    if (url.includes('vietlott_sync_runs')) {
      return route.fulfill(
        json([
          {
            id: 600,
            ran_at: FRESH_ISO,
            jackpots: {
              power655: {
                jackpot1: 145_000_000_000,
                jackpot2: 6_200_000_000,
                fetched_at: FRESH_ISO,
                sources: ['html:kqdt'],
                status: 'verified',
              },
              mega645: {
                jackpot: 52_000_000_000,
                fetched_at: FRESH_ISO,
                sources: ['html:kqdt'],
                status: 'verified',
              },
              lotto535: {
                jackpot: 15_200_000_000,
                fetched_at: FRESH_ISO,
                sources: ['html:kqdt'],
                status: 'verified',
              },
            },
            signal: null,
            counts: { saved: 1 },
          },
        ]),
      );
    }
    if (url.includes('vietlott_shared_wins')) return route.fulfill(json([]));
    if (url.includes('vietlott_latest_draws')) {
      return route.fulfill(json([MOCK_DRAWS.power655[0]]));
    }
    return route.fulfill(json([]));
  });
}

async function assertCleanMobile(page: Page, label: string) {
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
  expect(overflow, `${label} horizontal overflow`).toBe(false);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations, `${label} Axe violations`).toEqual([]);
}

test.describe('Mobile revamp (PH-01..PH-27)', () => {
  test('PH-04, PH-05, PH-09, PH-10, PH-11, PH-12, PH-13, PH-23: /ket-qua 3-tab mobile UX, NumberGrid dock, diagnostics, and drafts', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await page.setViewportSize({ width: 375, height: 812 });
    await installPublicMocks(page);

    await page.goto('/ket-qua');

    // Tab 1 (Mở thưởng): only draws panel visible; .sync-btn is directly in card header; no duplicate jump link
    await expect(page.locator('#draws-h')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Kiểm tra kết quả mới' }),
    ).toBeVisible();
    await expect(page.locator('#check-h')).not.toBeVisible();
    await expect(page.locator('.prize-guide:visible')).toHaveCount(0);
    await assertCleanMobile(page, '/ket-qua tab draws 375x812');

    // Switch to Tab 2 (Dò vé) -> URL updates ?view=check and persists across reload
    await page.getByRole('button', { name: 'Dò vé', exact: true }).click();
    await expect(page).toHaveURL(/view=check/);
    await expect(page.locator('#check-h')).toBeVisible();
    await expect(page.locator('#draws-h')).not.toBeVisible();
    await expect(page.locator('.check__draw-peek')).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Dò với mọi kỳ/ }),
    ).toBeVisible();

    // 1-col .check__form on mobile
    const formCols = await page
      .locator('.check__form')
      .evaluate(
        (el) =>
          getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length,
      );
    expect(formCols).toBe(1);

    // PH-09: specific actionable error + ARIA invalid/describedby
    const input = page.locator('#check-nums-input');
    await input.fill('01 02 03 04 05 60');
    await page.getByRole('button', { name: 'Dò', exact: true }).click();
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    const errEl = page.locator('#check-err-msg');
    await expect(errEl).toBeVisible();
    await expect(errEl).toContainText('60');
    await expect(errEl).toContainText('01–55');

    // PH-12: open NumberGrid, pick 6 balls, submit via sticky "Dò ngay" button
    await input.fill('');
    await page.getByRole('button', { name: 'Chọn trên bảng số' }).click();
    const grid = page.locator('.check__grid-wrap .number-grid');
    await expect(grid).toBeVisible();
    const balls = grid.locator('fieldset.number-grid__balls button.ball-chip');
    for (let i = 0; i < 6; i++) await balls.nth(i).click();
    const doNgayBtn = page
      .locator('.check__grid-dock')
      .getByRole('button', { name: 'Dò ngay', exact: true });
    await expect(doNgayBtn).toBeEnabled();
    await doNgayBtn.click();
    await expect(page.locator('.check__res')).toBeVisible();
    await expect(grid).toHaveCount(0);

    // PH-10: + Thêm dãy (;) and Bingo18 inputMode="text" + sessionStorage draft persistence
    await page.getByRole('button', { name: '+ Thêm dãy (;)' }).click();
    await expect(input).toHaveValue(/;\s*$/);
    await page
      .locator('.check__meta-fields select')
      .first()
      .selectOption('bingo18');
    await expect(input).toHaveAttribute('inputMode', 'text');
    await input.fill('lon');
    await page.reload();
    await expect(page.locator('#check-h')).toBeVisible();
    await expect(page.locator('#check-nums-input')).toHaveValue('lon');
    await assertCleanMobile(page, '/ket-qua tab check 375x812');

    // Tab 3 (Giải & Thuế): standalone PrizeGuide already visible & stacked Bao cards clean
    await page
      .getByRole('button', { name: 'Giải & Thuế', exact: true })
      .click();
    await expect(page).toHaveURL(/view=guide/);
    const guide = page.locator('.prize-guide--standalone');
    await expect(guide).toBeVisible();
    await expect(guide).toContainText('109/2025/QH15');
    await assertCleanMobile(page, '/ket-qua tab guide 375x812');
  });

  test('PH-01, PH-02, PH-06, PH-16, PH-24, PH-26: /thiet-lap 3 cards, non-overlapping dock, small budget, and guest draft sync', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await page.setViewportSize({ width: 375, height: 812 });
    await installPublicMocks(page);

    // Pick 1.000.000đ on Guest / then verify sync to /thiet-lap via vf_plan_draft_v1
    await page.goto('/');
    await page.getByRole('button', { name: /1\.000\.000/ }).click();
    await page.goto('/thiet-lap');

    await expect(page.locator('.wizard-card')).toHaveCount(3);
    await expect(page.locator('.app-info')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Theo ngân sách', exact: true }),
    ).toBeVisible();
    await expect(
      page.locator('details summary', { hasText: /^Cách trả tiền/ }),
    ).not.toContainText('ngày bắt đầu');

    // Budget synced from /
    const budgetInput = page.locator('input[aria-label="Ngân sách khác (đ)"]');
    await expect(budgetInput).toHaveValue('1.000.000');

    // Fixed dock height <= 56px and zero overlap at scroll bottom
    const dock = page.locator('.apply.is-dirty.is-guest');
    await expect(dock).toBeVisible();
    const dockBox = await dock.boundingBox();
    expect(dockBox?.height ?? 0).toBeLessThanOrEqual(56);

    // Small budget 10.000đ never shows "nhận lại khoảng 0 đ" in Kiểu chơi
    await budgetInput.fill('10000');
    const choiceReturns = await page.locator('.choice__n b').allTextContents();
    expect(choiceReturns.length).toBeGreaterThan(0);
    for (const val of choiceReturns) {
      expect(val.trim()).not.toBe('0 đ');
    }

    // Free mode .smart toggle aligns switch horizontally beside label
    await page.getByRole('button', { name: 'Tự do theo trò' }).click();
    const smartBox = await page.locator('.done.smart').boundingBox();
    expect(smartBox?.height ?? 999).toBeLessThan(80);
    await page.getByRole('button', { name: 'Theo ngân sách' }).click();

    // YearSim displays legend when expanded and clears dock cleanly at max scroll
    const simSummary = page.getByText('Thử chơi 1 năm');
    await simSummary.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await simSummary.click();
    await expect(page.locator('.sim__legend')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const simBodyBox = await page.locator('.sim__body').boundingBox();
    const dockBottomBox = await dock.boundingBox();
    expect(
      (simBodyBox?.y ?? 0) + (simBodyBox?.height ?? 0),
    ).toBeLessThanOrEqual((dockBottomBox?.y ?? 0) + 1);

    // Opening auth from Lưu kế hoạch passes contextual reason
    await page.getByRole('button', { name: 'Lưu kế hoạch' }).click();
    await expect(page.locator('dialog[open] .auth__reason')).toContainText(
      'đồng bộ sang Hôm nay',
    );
    await page
      .locator('dialog[open]')
      .getByRole('button', { name: 'Đóng' })
      .click();
    await assertCleanMobile(page, '/thiet-lap 375x812');
  });

  test('PH-03, PH-07, PH-08, PH-15, PH-18, PH-20, PH-27: A11y Tab trap, inline auth errors, 360x800 AA, Dark Mode contrast, /so-ve, /ung-ho', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await installPublicMocks(page);

    // 1. 360x800 + AA (Chữ to) on /: 1-row budget chips + zero overflow + Axe clean
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/');
    await page.evaluate(() => {
      document.documentElement.dataset.text = 'lg';
    });
    const chips = page.locator('.guest-preview__chips button');
    await expect(chips).toHaveCount(3);
    const chipBoxes = await chips.evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect()),
    );
    expect(chipBoxes).toHaveLength(3);
    const chipRowY = new Set(chipBoxes.map((b) => Math.round(b.top)));
    expect(chipRowY.size).toBe(1);
    await assertCleanMobile(page, '/ 360x800 AA');

    // Reset data-text for standard size tests below
    await page.evaluate(() => {
      delete document.documentElement.dataset.text;
    });

    // 2. Auth modal Tab trap & inline Vietnamese errors (PH-07, PH-08)
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    const dlg = page.locator('dialog[open]');
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(dlg.locator('#auth-email-err')).toContainText(
      'Hãy nhập địa chỉ email',
    );
    await expect(dlg.locator('#auth-email')).toHaveAttribute(
      'aria-invalid',
      'true',
    );

    // Tab trap keeps focus inside dialog
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() =>
        Boolean(
          document
            .querySelector('dialog[open]')
            ?.contains(document.activeElement),
        ),
      );
      expect(inside, `Tab step ${i + 1} escaped dialog`).toBe(true);
    }
    await dlg.getByRole('button', { name: 'Đóng' }).click();

    // 3. Dark Mode 390x844 contrast check on Giải & Thuế calculators (PH-03)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/ket-qua?view=guide');
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'dark';
    });
    await expect(
      page.locator('.prize-guide--standalone .prize-tax-calc'),
    ).toBeVisible();
    const baoFold = page.locator('.prize-guide--standalone .bao-calc-fold');
    if ((await baoFold.getAttribute('open')) === null) {
      await baoFold.locator('> summary').click();
    }
    await expect(
      page.locator('.prize-guide--standalone .system-prize-calc'),
    ).toBeVisible();
    await assertCleanMobile(page, '/ket-qua?view=guide 390x844 Dark');

    // 4. /so-ve guest secondary CTA & /ung-ho centered QR (PH-20, PH-27)
    await page.evaluate(() => {
      delete document.documentElement.dataset.theme;
    });
    await page.goto('/so-ve');
    await expect(
      page.getByRole('link', { name: 'Dò vé không cần đăng nhập' }),
    ).toHaveAttribute('href', '/ket-qua?view=check');
    await expect(
      page.getByText('Dữ liệu minh họa khi bạn đã ghi vé vào tài khoản.'),
    ).toBeVisible();

    await page.goto('/ung-ho');
    const qrCheck = await page.locator('.support__qr').evaluate((el) => {
      const box = el.getBoundingClientRect();
      const parentBox = el.parentElement?.getBoundingClientRect();
      if (!parentBox) return 999;
      return Math.abs(
        box.left + box.width / 2 - (parentBox.left + parentBox.width / 2),
      );
    });
    expect(qrCheck).toBeLessThanOrEqual(4);
  });
});
