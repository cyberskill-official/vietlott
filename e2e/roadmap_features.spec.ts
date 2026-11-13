import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const MOCK_USER = {
  id: 'usr_roadmap_e2e',
  email: 'roadmap@vietlott.test',
  aud: 'authenticated',
  role: 'authenticated',
  created_at: '2026-11-01T00:00:00Z',
  app_metadata: { provider: 'email' },
  user_metadata: { app: 'vietlott' },
};

async function installRoadmapMocks(
  page: Page,
  signedIn: boolean,
  opts?: { nowIso?: string },
) {
  const fixedNowIso = opts?.nowIso ?? '2026-11-12T10:00:00+07:00'; // Before 13:00 on Lotto 5/35 Split Day
  const freshIso = new Date(
    Date.parse(fixedNowIso) - 10 * 60_000,
  ).toISOString();

  await page.clock.install({ time: new Date(fixedNowIso) });

  if (signedIn) {
    await page.addInitScript((user) => {
      const payload = JSON.stringify({
        access_token: 'fake.access.token',
        refresh_token: 'fake.refresh.token',
        token_type: 'bearer',
        expires_in: 86400,
        expires_at: Math.floor(Date.now() / 1000) + 86400,
        user,
      });
      window.localStorage.setItem('sb-localhost-auth-token', payload);
      window.localStorage.setItem(
        'sb-lvnzcwjxreamelewdwql-auth-token',
        payload,
      );
    }, MOCK_USER);

    await page.route('**/auth/v1/user*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_USER),
      });
    });
  }

  const mockTickets = [
    {
      id: 'mega645_2026-11-08_usr_roadmap_e2e',
      owner: MOCK_USER.id,
      game: 'mega645',
      draw_key: '2026-11-08',
      draw_date: '2026-11-08',
      draw_ti: 0,
      draw_id: 1585,
      draw_at: '2026-11-08T11:00:00.000Z',
      pick: { nums: [4, 12, 19, 25, 38, 44] },
      method: 'Chọn sẵn theo kỳ',
      stake: 20_000,
      fee: 0,
      confirmed_at: '2026-11-08T08:00:00.000Z',
      actual_won: 38_000_000,
      note: '[Nhóm 4 người · Team Dev] Mua chung vé tuần',
    },
    {
      id: 'power655_2026-11-12_usr_roadmap_e2e',
      owner: MOCK_USER.id,
      game: 'power655',
      draw_key: '2026-11-12',
      draw_date: '2026-11-12',
      draw_ti: 0,
      draw_id: 1424,
      draw_at: '2026-11-12T11:00:00.000Z',
      pick: { nums: [3, 14, 23, 37, 43, 52] },
      method: 'Chọn sẵn theo kỳ',
      stake: 10_000,
      fee: 300,
      confirmed_at: '2026-11-12T02:00:00.000Z',
      actual_won: null,
      note: '[Nhóm 2 người]',
    },
  ];

  const mockSettlements = [
    {
      ticket_id: 'mega645_2026-11-08_usr_roadmap_e2e',
      status: 'settled',
      prize_label: 'Giải Nhất',
      prize_rule: 40_000_000,
      prize_after_tax: 38_000_000,
    },
  ];

  const mockDrawsByGame: Record<string, Record<string, unknown>[]> = {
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
        prizes: [
          { tier: 'J.pot', winners: 0, value: 145_000_000_000 },
          { tier: 'Jpot2', winners: 1, value: 6_200_000_000 },
          { tier: 'G.1', winners: 14, value: 40_000_000 },
          { tier: 'G.2', winners: 850, value: 500_000 },
        ],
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
        prizes: [
          { tier: 'J.pot', winners: 0, value: 52_000_000_000 },
          { tier: 'G.1', winners: 12, value: 10_000_000 },
        ],
      },
      {
        game: 'mega645',
        draw_id: 1585,
        draw_date: '2026-11-08',
        draw_time: '18:00:00',
        draw_at: '2026-11-08T11:00:00.000Z',
        numbers: [4, 12, 19, 25, 38, 40],
        jackpot: 48_000_000_000,
        status: 'verified',
        prizes: [
          { tier: 'J.pot', winners: 0, value: 48_000_000_000 },
          { tier: 'G.1', winners: 8, value: 10_000_000 },
        ],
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
        draw_id: 1157,
        draw_date: '2026-11-11',
        draw_time: '18:00:00',
        draw_at: '2026-11-11T11:00:00.000Z',
        numbers: Array.from({ length: 20 }, (_, i) =>
          String(100 + i * 17).slice(0, 3),
        ),
        jackpot: null,
        status: 'verified',
        prizes: [],
      },
    ],
    max3dpro: [
      {
        game: 'max3dpro',
        draw_id: 803,
        draw_date: '2026-11-10',
        draw_time: '18:00:00',
        draw_at: '2026-11-10T11:00:00.000Z',
        numbers: Array.from({ length: 20 }, (_, i) =>
          String(200 + i * 23).slice(0, 3),
        ),
        jackpot: null,
        status: 'verified',
        prizes: [],
      },
    ],
    bingo18: [
      {
        game: 'bingo18',
        draw_id: 195738,
        draw_date: '2026-11-12',
        draw_time: '09:54:00',
        draw_at: '2026-11-12T02:54:00.000Z',
        numbers: [2, 4, 6],
        jackpot: null,
        status: 'verified',
        prizes: [],
      },
    ],
  };

  await page.route('**/rest/v1/**', async (route) => {
    const url = route.request().url();
    const accept = route.request().headers().accept ?? '';
    const isSingle = accept.includes('application/vnd.pgrst.object+json');

    if (url.includes('vietlott_settings_history')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '[]',
      });
    }
    if (url.includes('vietlott_settings')) {
      const settingsObj = {
        owner: MOCK_USER.id,
        email: MOCK_USER.email,
        salt: 'VF-ROADMAP-2026',
        budget: 1_500_000,
        buy_time: '17:30',
        avoid_popular: true,
        start_date: '2026-11-01',
        reminder_min: 15,
        pause_until: null,
        fee_pct: 3,
        plan: {
          bingo18: { on: true, target: 30 },
          max3d: { on: true, target: 12 },
          max3dplus: { on: false, target: null },
          max3dpro: { on: true, target: 12 },
          lotto535: { on: true, target: 0, splitTickets: 30 },
          mega645: { on: true, target: 12 },
          power655: { on: true, target: 12 },
        },
      };
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(isSingle ? settingsObj : [settingsObj]),
      });
    }
    if (url.includes('vietlott_profiles')) {
      const prof = { nickname: 'RoadmapUser', share_wins: true };
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(isSingle ? prof : [prof]),
      });
    }
    if (url.includes('vietlott_favorite_picks')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'fav_roadmap_1',
            game: 'power655',
            label: 'Số ruột Power',
            pick: { nums: [3, 14, 23, 37, 43, 52] },
            created_at: '2026-11-01T00:00:00Z',
          },
        ]),
      });
    }
    if (url.includes('vietlott_tickets')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockTickets),
      });
    }
    if (url.includes('vietlott_settlements')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockSettlements),
      });
    }
    if (url.includes('vietlott_sync_runs')) {
      const syncRow = {
        id: 600,
        ran_at: freshIso,
        jackpots: {
          power655: {
            jackpot1: 145_000_000_000,
            jackpot2: 6_200_000_000,
            fetched_at: freshIso,
            sources: ['html:kqdt', 'html:xskt'],
            status: 'verified',
          },
          mega645: {
            jackpot: 52_000_000_000,
            fetched_at: freshIso,
            sources: ['html:kqdt', 'html:xskt'],
            status: 'verified',
          },
          lotto535: {
            jackpot: 15_200_000_000,
            split_next: true,
            split_date: '2026-11-12',
            fetched_at: freshIso,
            sources: ['html:kqdt', 'html:xskt'],
            status: 'verified',
          },
        },
        signal: {
          lotto535: {
            special: 4,
            ratio: 0.62,
            specials: [
              { special: 4, ratio: 0.62 },
              { special: 7, ratio: 0.71 },
              { special: 11, ratio: 0.79 },
            ],
          },
        },
        market: {
          sales: {
            power655: [0.127, 0.655],
            mega645: [2.597, 0.536],
            lotto535: [0.075, 0.71],
          },
          splitReturn: 1.04,
          splitJackpot: 14_500_000_000,
          splitN: 8,
        },
        bingo: null,
        summary: { methods: null },
      };
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(isSingle ? syncRow : [syncRow]),
      });
    }
    if (url.includes('vietlott_draws')) {
      const gameMatch = url.match(/game=eq\.([a-z0-9]+)/);
      const idMatch = url.match(/draw_id=eq\.(\d+)/);
      const dateMatch = url.match(/draw_date=eq\.([0-9-]+)/);
      let rows = gameMatch
        ? (mockDrawsByGame[gameMatch[1]] ?? [])
        : Object.values(mockDrawsByGame).flat();
      if (idMatch) {
        const targetId = Number(idMatch[1]);
        rows = rows.filter((d) => d.draw_id === targetId);
      }
      if (dateMatch) {
        const targetDate = dateMatch[1];
        rows = rows.filter((d) => d.draw_date === targetDate);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(rows),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '[]',
    });
  });
}

/** Generates an in-memory PNG ticket bitmap for on-device OCR testing. */
async function createSyntheticTicketPng(
  page: Page,
  lines: string[],
): Promise<Buffer> {
  const dataUrl = await page.evaluate((textLines) => {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = Math.max(180, textLines.length * 64 + 64);
    const ctx = c.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#000000';
    ctx.font = '700 28px Arial, Helvetica, sans-serif';
    ctx.textBaseline = 'top';
    textLines.forEach((line, idx) => {
      ctx.fillText(line, 32, 32 + idx * 56);
    });
    return c.toDataURL('image/png');
  }, lines);
  const b64 = dataUrl.split(',')[1] ?? '';
  return Buffer.from(b64, 'base64');
}

async function assertNoOverflowAndCleanAxe(page: Page, label: string) {
  await page.evaluate(() => {
    for (const a of document.getAnimations()) a.finish();
  });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(
    overflow,
    `${label}: unexpected horizontal overflow`,
  ).toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .exclude('.is-miss')
    .analyze();
  const severe = axe.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious',
  );
  expect(severe, `${label}: critical/serious a11y violations`).toEqual([]);
}

test.describe('Roadmap Feature Verification (All 15 Deliverables)', () => {
  test('1.3, 2.3, 3.3 — OpenGraph image, route titles, persistent app-foot & dynamic theme-color', async ({
    page,
    request,
  }) => {
    const ogRes = await request.get('/opengraph-image');
    expect(ogRes.status()).toBe(200);
    expect(ogRes.headers()['content-type']).toContain('image/png');

    await installRoadmapMocks(page, false);
    // Guest / does not duplicate footer with .app-foot
    await page.goto('/');
    await expect(page.locator('.app-foot')).toHaveCount(0);

    // Secondary route renders persistent .app-foot + route title + theme-color toggle
    await page.goto('/ket-qua');
    await expect(page).toHaveTitle(/Kết quả/);
    await expect(page.locator('.app-foot')).toBeVisible();

    const themeBtn = page.getByRole('button', {
      name: /Giao diện (sáng|tối)/i,
    });
    await themeBtn.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const darkMeta = await page
      .locator('meta[name="theme-color"]')
      .first()
      .getAttribute('content');
    expect(darkMeta).toBe('#121318');

    await themeBtn.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    const lightMeta = await page
      .locator('meta[name="theme-color"]')
      .first()
      .getAttribute('content');
    expect(lightMeta).toBe('#f8f6f2');
  });

  test('2.2, 2.4, 3.1 — /phuong-phap 2-level tables & crowd card + /so-ve signed-out preview', async ({
    page,
  }) => {
    await page.goto('/phuong-phap');
    await expect(
      page.getByText('Né dãy số đám đông ở giải chia thưởng'),
    ).toBeVisible();
    await expect(page.locator('body')).not.toContainText('10 / 100');

    // Expanding outer section + first details.method directly reveals table with zero nested inner <details>
    const foldSec = page.locator('details.fold-sec');
    await expect(foldSec).toBeVisible({ timeout: 15_000 });
    await page.locator('details.fold-sec > summary').first().click();
    const firstMethod = page.locator('details.method').first();
    await page.locator('details.method > summary').first().click();
    await expect(firstMethod.locator('table').first()).toBeVisible();
    await expect(firstMethod.locator('details')).toHaveCount(0);

    await page.goto('/so-ve');
    await expect(page.getByText('Xem trước giao diện Sổ vé')).toBeVisible();
    await expect(page.getByText('Mẫu minh họa')).toBeVisible();
    await assertNoOverflowAndCleanAxe(page, 'signed-out /so-ve preview');
  });

  test('1.1, 2.1, 3.2, 4.2, 4.3 — /ket-qua grid picker, favorite chips, OCR, single sync button, DrawPrizes & PrizeGuide', async ({
    page,
  }) => {
    await installRoadmapMocks(page, true);
    await page.goto('/ket-qua');

    // 2.1 Single sync button (no button in #overview-h header)
    await expect(page.locator('.overview-sec .start-head button')).toHaveCount(
      0,
    );
    await expect(
      page.getByRole('button', { name: 'Kiểm tra kết quả mới' }),
    ).toHaveCount(1);

    // 1.1 Favorite chip fills .check input; single .check input invariant holds
    await expect(page.locator('.check input')).toHaveCount(1);
    const favBtn = page.getByRole('button', { name: /Số ruột Power/ });
    await expect(favBtn).toBeVisible();
    await favBtn.click();
    await expect(page.locator('.check input')).toHaveValue('03 14 23 37 43 52');

    // 1.1 Toggle NumberGrid in Quick Check without adding a second input inside .check
    await page.getByRole('button', { name: 'Chọn trên bảng số' }).click();
    await expect(page.locator('.check input')).toHaveCount(1);
    const grid = page.locator('.check__assist .number-grid');
    await expect(grid).toBeVisible();
    // Pick 6 fresh numbers cleanly using "Xóa" then 6 chips
    await page
      .locator('.check__assist .number-grid')
      .getByRole('button', { name: 'Xóa các số đã chọn' })
      .click();
    const ballButtons = page.locator(
      '.check__assist .number-grid__balls button',
    );
    for (let i = 0; i < 6; i++) {
      await ballButtons.nth(i).click();
    }
    await expect(page.locator('.check input')).toHaveValue('01 02 03 04 05 06');

    // 4.3 On-device PNG OCR scan fills Quick Check
    const pngBuffer = await createSyntheticTicketPng(page, [
      'POWER 6/55',
      '05 12 23 34 45 54',
    ]);
    await page.locator('.check__assist input[type="file"]').setInputFiles({
      name: 'power655.png',
      mimeType: 'image/png',
      buffer: pngBuffer,
    });
    await expect(page.locator('.check__ocr-msg')).toBeVisible();
    await expect(page.locator('.check input')).toHaveValue('05 12 23 34 45 54');

    // 4.2 Per-draw prize breakdown table
    const drawPrizes = page.locator('.draw-prizes').first();
    await expect(drawPrizes).toBeVisible();
    await page.locator('.draw-prizes > summary').first().click();
    await expect(drawPrizes.locator('.draw-prizes__tbl')).toBeVisible();

    // 3.2 Collapsible PrizeGuide with Luật 109/2025/QH15 20M threshold
    const prizeGuide = page.locator('.prize-guide');
    await expect(prizeGuide).toBeVisible();
    await page.locator('.prize-guide > summary').click();
    await expect(prizeGuide).toContainText('109/2025/QH15');
    await expect(prizeGuide).toContainText('20.000.000 đ');

    await assertNoOverflowAndCleanAxe(page, 'signed-in /ket-qua');
  });

  test('1.2, 4.3, 4.4 — Signed-in / SplitCard quick actions, TicketSheet OCR + Group Pool, and /so-ve Group share', async ({
    page,
  }) => {
    await installRoadmapMocks(page, true, {
      nowIso: '2026-11-12T10:00:00+07:00',
    });
    await page.goto('/');

    // 2.3 Persistent app-foot visible on signed-in /
    await expect(page.locator('.app-foot')).toBeVisible();

    // 1.2 SplitCard per-group quick actions + disabled MoMo handoff before 13:00 (expand split__defer when before 13:00)
    const deferSummary = page.locator('details.split__defer > summary');
    await expect(deferSummary).toBeVisible({ timeout: 10_000 });
    await deferSummary.click();
    const splitHead = page.locator('.split__head').first();
    await expect(splitHead).toBeVisible();
    await expect(
      splitHead.getByRole('button', { name: /chép cụm/i }),
    ).toBeVisible();
    const momoBtn = splitHead.getByRole('button', { name: /Mở MoMo/i });
    await expect(momoBtn).toBeDisabled();

    // 4.4 SplitCard inline Group Pool calculator
    await page.getByRole('button', { name: 'Mua chung nhóm bạn' }).click();
    await expect(page.locator('.split__group-pool')).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Chia sẻ phiếu nhóm/ }),
    ).toBeVisible();

    // 4.3 & 4.4 TicketSheet modal OCR + Group Pool
    await page.getByRole('button', { name: /Ghi vé \/ Dán SMS/i }).click();
    const dlg = page.locator('dialog[open]');
    await expect(dlg).toBeVisible();
    const sheetPng = await createSyntheticTicketPng(page, [
      'LOTTO 5/35',
      '02 09 17 25 33 / 08',
    ]);
    await dlg.locator('.ticket-sheet__scan input[type="file"]').setInputFiles({
      name: 'lotto.png',
      mimeType: 'image/png',
      buffer: sheetPng,
    });
    await expect(dlg).toContainText('Đã đọc 1 dãy Lotto 5/35');

    await dlg.getByRole('button', { name: 'Mua chung nhóm bạn' }).click();
    await expect(dlg.locator('.group-pool__fields')).toBeVisible();
    await expect(dlg).toContainText('Mỗi người góp:');
    await dlg.getByRole('button', { name: 'Đóng' }).click();
    await expect(dlg).toHaveCount(0);

    // 4.4 /so-ve Group Pool ticket display, split math, and PNG share download
    await page.goto('/so-ve');
    const teamTag = page.locator('.group-tag', {
      hasText: 'Nhóm 4 người · Team Dev',
    });
    await expect(teamTag).toBeVisible();
    await expect(page.locator('.tk__group-split').first()).toContainText(
      'Mỗi người góp',
    );
    await expect(
      page.getByRole('button', { name: /Link dò chung/i }).first(),
    ).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page
      .getByRole('button', { name: /Chia sẻ phiếu nhóm/i })
      .first()
      .click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('.png');

    await assertNoOverflowAndCleanAxe(page, 'signed-in /so-ve group pool');
  });

  test('Stateless /nhom?v= Group Pool read-only view settles live wins and rejects tampered tokens', async ({
    page,
  }) => {
    await installRoadmapMocks(page, false, {
      nowIso: '2026-11-12T10:00:00+07:00',
    });

    const token = Buffer.from(
      JSON.stringify({
        v: 1,
        g: 'mega645',
        d: '2026-11-08',
        i: 1585,
        p: ['04 12 19 25 38 44'],
        s: 20_000,
        m: 4,
        n: 'Team Dev',
      }),
    ).toString('base64url');

    await page.goto(`/nhom?v=${token}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Phiếu mua chung' }),
    ).toBeVisible();
    await expect(page.locator('.group-tag')).toContainText(
      'Nhóm 4 người · Team Dev',
    );
    await expect(page.locator('.group-view__summary')).toContainText(
      'Nhóm trúng thưởng!',
    );
    await expect(page.locator('.group-view__stats')).toContainText(
      '5.000.000 đ',
    );
    await assertNoOverflowAndCleanAxe(page, 'guest /nhom valid');

    await page.goto('/nhom?v=corrupted_token');
    await expect(page.locator('.notice.is-error')).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Về trang chủ' }),
    ).toBeVisible();
    await assertNoOverflowAndCleanAxe(page, 'guest /nhom invalid');
  });

  test('SEO robots/sitemap/manifest, dynamic /thiet-lap title, Vé Bao checker, and OCR manual rotate', async ({
    page,
  }) => {
    const robotsRes = await page.request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    const robotsTxt = await robotsRes.text();
    expect(robotsTxt).toContain('Disallow: /nhom');
    expect(robotsTxt).toContain('Disallow: /so-ve');

    const sitemapRes = await page.request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain('/ket-qua');
    expect(sitemapXml).not.toContain('/nhom');
    expect(sitemapXml).not.toContain('/so-ve');

    const manifestRes = await page.request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifestJson = (await manifestRes.json()) as {
      shortcuts?: Array<{ url?: string }>;
      share_target?: { action?: string; method?: string };
    };
    expect(manifestJson.shortcuts?.some((s) => s.url === '/so-ve')).toBe(true);
    expect(manifestJson.share_target?.action).toBe('/share-target');
    expect(manifestJson.share_target?.method).toBe('POST');

    await installRoadmapMocks(page, false);
    const planToken = Buffer.from(
      JSON.stringify({ b: 500_000, t: '17:30', s: 'steady' }),
    ).toString('base64url');
    await page.goto(`/thiet-lap?ke-hoach=${planToken}`);
    await expect(page).toHaveTitle(/500\.000/);
    await assertNoOverflowAndCleanAxe(page, 'guest /thiet-lap shared title');

    await page.goto('/ket-qua#check-h');
    await expect(page.locator('.check input')).toHaveCount(1);
    await expect(page.locator('.check select')).toHaveCount(2);

    // Enter Power 6/55 Bao 7 hitting 5 main numbers on mock draw [3, 14, 22, 35, 44, 53, 19]
    await page.locator('.check input').fill('03 14 22 35 44 50 51');
    await expect(page.locator('.check__bao-preview')).toContainText('Bao 7');
    await expect(page.locator('.check__bao-preview')).toContainText('70.000 đ');

    await page.locator('.check button[type="submit"]').click();
    const res = page.locator('.check__res');
    await expect(res).toBeVisible();
    await expect(res).toContainText('Bao 7');
    await expect(res.locator('.check__bao-tiers')).toBeVisible();

    // Verify grid mode chip + OCR manual 90° rotate button
    await page.getByRole('button', { name: 'Chọn trên bảng số' }).click();
    await expect(page.locator('.check__bao-modes')).toBeVisible();
    await page
      .locator('.check__bao-modes')
      .getByRole('button', { name: 'Bao 7' })
      .click();
    await expect(page.locator('.check input')).toHaveCount(1);

    const pngBuffer = await createSyntheticTicketPng(page, [
      'POWER 6/55',
      '05 12 23 34 45 54',
    ]);
    await page.locator('.check__assist input[type="file"]').setInputFiles({
      name: 'power-rotate.png',
      mimeType: 'image/png',
      buffer: pngBuffer,
    });
    await expect(page.locator('.check__ocr-msg')).toBeVisible();
    const rotateBtn = page.getByRole('button', { name: /Xoay ảnh 90°/ });
    await expect(rotateBtn).toBeVisible();
    await rotateBtn.click();
    await expect(page.getByText(/Chưa nhận diện rõ bộ số/)).toBeVisible();
    await rotateBtn.click();
    await rotateBtn.click();
    await rotateBtn.click();
    await expect(page.locator('.check__ocr-msg')).toBeVisible();

    await assertNoOverflowAndCleanAxe(page, 'guest /ket-qua bao7 & rotate');
  });

  test('Non-community 5 features: multi-draw checker, OCR crop modal, and family result PNG share card', async ({
    page,
  }) => {
    // 1. Guest /ket-qua: 2 consecutive Mega 6/45 draws (#01585 -> #01586), crop modal, and family result PNG download
    await installRoadmapMocks(page, false);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/ket-qua#check-h');

    await page.locator('.check select').nth(0).selectOption('mega645');
    // Wait for Mega 6/45 draws to load, then select starting draw #01585 so 2-draw scan covers #01585 and #01586
    const drawSelect = page.locator('.check select').nth(1);
    await expect(drawSelect.locator('option[value="1585"]')).toBeAttached();
    await drawSelect.selectOption('1585');
    await page
      .locator('.check__draw-count')
      .getByRole('button', { name: '2 kỳ' })
      .click();
    await page.locator('.check input').fill('04 12 19 25 38 40');
    await page.locator('.check button[type="submit"]').click();

    const resBox = page.locator('.check__res');
    await expect(resBox).toBeVisible();
    await expect(resBox.locator('.check__multi-draws')).toBeVisible();
    await expect(resBox.locator('.check__multi-draws li')).toHaveCount(2);

    const [checkPngDownload] = await Promise.all([
      page.waitForEvent('download'),
      resBox.getByRole('button', { name: 'Gửi ảnh kết quả' }).click(),
    ]);
    expect(checkPngDownload.suggestedFilename()).toMatch(
      /^vietlott-do-ve-.*\.png$/,
    );

    const pngBuffer = await createSyntheticTicketPng(page, [
      'POWER 6/55',
      '05 12 23 34 45 54',
    ]);
    await page.locator('.check__assist input[type="file"]').setInputFiles({
      name: 'power-crop.png',
      mimeType: 'image/png',
      buffer: pngBuffer,
    });
    const cropBtn = page.getByRole('button', { name: 'Cắt vùng số' });
    await expect(cropBtn).toBeVisible();
    await cropBtn.click();

    const cropDialog = page.locator('dialog.modal.ocr-crop');
    await expect(cropDialog).toBeVisible();
    await assertNoOverflowAndCleanAxe(page, 'guest /ket-qua ocr crop 320px');
    await cropDialog.getByRole('button', { name: 'Quét vùng đã chọn' }).click();
    await expect(cropDialog).toBeHidden();
    await expect(page.locator('.check__ocr-msg')).toBeVisible();
  });

  test('Signed-in 5 features: Today family PNG card, TicketSheet Bao7 + multi-draw, and /so-ve CSV export at 320px', async ({
    page,
  }) => {
    // 2. Signed-in / & /so-ve: Today family PNG card, TicketSheet Bao7 + 2 draws, and /so-ve CSV export at 320px
    await page.setViewportSize({ width: 320, height: 568 });
    await installRoadmapMocks(page, true);
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'Hôm nay', exact: true }),
    ).toBeVisible();

    const [todayPngDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Gửi ảnh bộ số' }).click(),
    ]);
    expect(todayPngDownload.suggestedFilename()).toMatch(
      /^vietlott-bo-so-.*\.png$/,
    );
    await expect(
      page.getByRole('status').filter({ hasText: 'Đã tải ảnh bộ số' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Ghi vé / Dán SMS' }).click();
    const sheet = page.locator('dialog.modal.ticket-sheet');
    await expect(sheet).toBeVisible();
    await sheet.locator('select').first().selectOption('power655');
    await sheet.getByRole('button', { name: 'Bao 7' }).click();
    for (let idx = 0; idx < 7; idx++) {
      await sheet.locator('.ball-chip').nth(idx).click();
    }
    await sheet
      .locator('.ticket-sheet__draws')
      .getByRole('button', { name: '2 kỳ' })
      .click();
    await expect(sheet).toContainText('Đang chọn Bao 7');
    await expect(sheet.locator('button[type="submit"]')).toContainText(
      /Lưu 2 vé/,
    );
    await assertNoOverflowAndCleanAxe(
      page,
      'signed-in ticket-sheet bao7 320px',
    );
    await sheet.getByRole('button', { name: 'Đóng' }).click();

    await page.goto('/so-ve');
    const csvBtn = page.getByRole('button', { name: 'Xuất CSV' });
    await expect(csvBtn).toBeVisible();
    const [csvDownload] = await Promise.all([
      page.waitForEvent('download'),
      csvBtn.click(),
    ]);
    expect(csvDownload.suggestedFilename()).toMatch(/^so-ve-vietlott-.*\.csv$/);
    await assertNoOverflowAndCleanAxe(page, 'signed-in /so-ve csv 320px');
  });
});
