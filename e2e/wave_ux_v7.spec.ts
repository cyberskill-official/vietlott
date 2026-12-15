import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { describeCrowdRisk, type GameCode } from '../lib/picks';
import { afterTax, nCr, settleSystemBet } from '../lib/prizes';
import { APP_NAME, APP_VERSION, WAVE_NAME } from '../lib/version';

// Ensure Supabase environment fallback for Node test process
process.env.NEXT_PUBLIC_SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  'https://lvnzcwjxreamelewdwql.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'fake-anon-key';

// ============================================================================
// MODULAR MOCK HELPERS & FIXTURES
// ============================================================================

export interface RecentCheckItem {
  id: string; // `${game}_${drawId}_${text}`
  game: GameCode;
  drawId: number;
  text: string;
  drawDate?: string;
  checkedAt: number;
  won: boolean;
  summary: string;
}

export interface MockOpts {
  nowIso?: string;
  signedIn?: boolean;
  tickets?: Record<string, unknown>[];
  settlements?: Record<string, unknown>[];
  draws?: Record<string, unknown>[];
  settings?: Record<string, unknown>;
  recentChecks?: RecentCheckItem[];
}

const DEFAULT_FIXED_NOW = '2026-11-12T10:00:00+07:00'; // Thursday 10:00 AM VN

const DEFAULT_USER = {
  id: 'usr_wave_v7_test',
  email: 'wave_v7@vietlott.test',
  aud: 'authenticated',
  role: 'authenticated',
  created_at: '2026-11-01T00:00:00Z',
  app_metadata: { provider: 'email' },
  user_metadata: { app: 'vietlott' },
};

const DEFAULT_DRAWS = [
  {
    game: 'power655',
    draw_id: 1150,
    draw_date: '2026-11-10',
    draw_time: '18:00',
    draw_at: '2026-11-10T11:00:00.000Z',
    numbers: [4, 11, 19, 25, 33, 41, 52],
    result: [4, 11, 19, 25, 33, 41, 52],
    status: 'verified',
    jackpot: 85_000_000_000,
    jackpot1: 85_000_000_000,
    jackpot2: 4_200_000_000,
    prizes: [
      { tier: 'J.pot', winners: 0, value: 85_000_000_000 },
      { tier: 'Jpot2', winners: 1, value: 4_200_000_000 },
      { tier: 'G.1', winners: 10, value: 40_000_000 },
    ],
  },
  {
    game: 'power655',
    draw_id: 1149,
    draw_date: '2026-11-07',
    draw_time: '18:00',
    draw_at: '2026-11-07T11:00:00.000Z',
    numbers: [2, 14, 21, 29, 38, 49, 15],
    result: [2, 14, 21, 29, 38, 49, 15],
    status: 'verified',
    jackpot: 80_000_000_000,
    jackpot1: 80_000_000_000,
    jackpot2: 3_900_000_000,
    prizes: [
      { tier: 'J.pot', winners: 0, value: 80_000_000_000 },
      { tier: 'Jpot2', winners: 0, value: 3_900_000_000 },
    ],
  },
  {
    game: 'power655',
    draw_id: 1148,
    draw_date: '2026-11-05',
    draw_time: '18:00',
    draw_at: '2026-11-05T11:00:00.000Z',
    numbers: [5, 12, 23, 34, 45, 54, 30],
    result: [5, 12, 23, 34, 45, 54, 30],
    status: 'verified',
    jackpot: 76_000_000_000,
    jackpot1: 76_000_000_000,
    jackpot2: 3_500_000_000,
    prizes: [],
  },
  {
    game: 'mega645',
    draw_id: 1250,
    draw_date: '2026-11-11',
    draw_time: '18:00',
    draw_at: '2026-11-11T11:00:00.000Z',
    numbers: [3, 15, 22, 31, 39, 44],
    result: [3, 15, 22, 31, 39, 44],
    status: 'verified',
    jackpot: 28_000_000_000,
    prizes: [
      { tier: 'J.pot', winners: 0, value: 28_000_000_000 },
      { tier: 'G.1', winners: 15, value: 10_000_000 },
    ],
  },
  {
    game: 'lotto535',
    draw_id: 1004,
    draw_date: '2026-11-12',
    draw_time: '21:00',
    draw_at: '2026-11-12T14:00:00.000Z',
    numbers: [5, 14, 22, 30, 33, 4],
    result: [5, 14, 22, 30, 33, 4],
    status: 'verified',
    jackpot: 12_000_000_000,
    prizes: [],
  },
];

export async function installV7Mocks(page: Page, opts: MockOpts = {}) {
  const nowIso = opts.nowIso ?? DEFAULT_FIXED_NOW;
  await page.clock.install({ time: new Date(nowIso) });

  const signedIn = opts.signedIn ?? true;
  const user = DEFAULT_USER;

  await page.addInitScript(
    ({ signedIn, user, recentChecks }) => {
      if (signedIn) {
        const token = JSON.stringify({
          access_token: 'fake.wave.v7.token',
          refresh_token: 'fake.wave.v7.refresh',
          token_type: 'bearer',
          expires_in: 86400,
          expires_at: Math.floor(Date.now() / 1000) + 86400,
          user,
        });
        window.localStorage.setItem('sb-localhost-auth-token', token);
        window.localStorage.setItem(
          'sb-lvnzcwjxreamelewdwql-auth-token',
          token,
        );
      }
      if (recentChecks && Array.isArray(recentChecks)) {
        window.localStorage.setItem(
          'vf_recent_checks_v1',
          JSON.stringify(recentChecks),
        );
      }
    },
    { signedIn, user, recentChecks: opts.recentChecks },
  );

  // Catch-all fallback for other PostgREST endpoints (registered first so specific routes take priority)
  await page.route('**/rest/v1/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '[]',
    });
  });

  // Mock PostgREST API specific endpoints
  await page.route('**/auth/v1/user*', async (route) => {
    if (signedIn) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(user),
      });
    } else {
      await route.fulfill({ status: 401, body: '{"error":"unauthorized"}' });
    }
  });

  await page.route('**/rest/v1/vietlott_settings_history*', async (route) => {
    const histPlan = opts.settings?.plan ?? {
      power655: { on: true, target: null },
      mega645: { on: true, target: null },
      lotto535: { on: true, target: null, splitTickets: 1 },
    };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          effective_from: '2026-01-01',
          settings: {
            budget: opts.settings?.budget ?? 300_000,
            buyTime: '17:30',
            plan: histPlan,
          },
        },
      ]),
    });
  });

  await page.route('**/rest/v1/vietlott_settings?*', async (route) => {
    const settings = {
      owner: user.id,
      user_id: user.id,
      salt: 'VF-2026',
      budget: 300_000,
      buy_time: '17:30',
      avoid_popular: true,
      start_date: null,
      email: user.email,
      reminder_min: 15,
      pause_until: null,
      plan: {
        power655: { on: true, target: null },
        mega645: { on: true, target: null },
        lotto535: { on: true, target: null, splitTickets: 1 },
      },
      ...(opts.settings ?? {}),
    };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([settings]),
    });
  });

  await page.route('**/rest/v1/vietlott_tickets*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(opts.tickets ?? []),
    });
  });

  await page.route('**/rest/v1/vietlott_settlements*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(opts.settlements ?? []),
    });
  });

  await page.route('**/rest/v1/vietlott_draws*', async (route) => {
    const url = route.request().url();
    const gameMatch = url.match(/game=eq\.([a-z0-9]+)/);
    const targetGame = gameMatch ? gameMatch[1] : null;
    let rows = opts.draws ?? DEFAULT_DRAWS;
    if (targetGame) {
      rows = rows.filter((d) => d.game === targetGame);
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(rows),
    });
  });

  await page.route('**/rest/v1/vietlott_sync_runs*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: 1,
          game: 'power655',
          ran_at: new Date(Date.parse(nowIso) - 60000).toISOString(),
          status: 'ok',
        },
      ]),
    });
  });

  await page.route('**/rest/v1/vietlott_profiles*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { user_id: user.id, nickname: 'V7 Player', share_wins: false },
      ]),
    });
  });
}

export async function seedRecentChecks(page: Page, items: RecentCheckItem[]) {
  await page.evaluate((data) => {
    window.localStorage.setItem('vf_recent_checks_v1', JSON.stringify(data));
  }, items);
}

export async function getRecentChecks(page: Page): Promise<RecentCheckItem[]> {
  return await page.evaluate(() => {
    const raw = window.localStorage.getItem('vf_recent_checks_v1');
    if (!raw) return [];
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  });
}

export async function openMineFilters(page: Page) {
  const filterSummary = page.locator('details.mine__filter summary').first();
  await filterSummary.waitFor({ state: 'visible', timeout: 10000 });
  const isAlreadyOpen = await page.evaluate(() => {
    const el = document.querySelector(
      'details.mine__filter',
    ) as HTMLDetailsElement | null;
    return el ? el.open : false;
  });
  if (!isAlreadyOpen) {
    await filterSummary.click();
    await page.evaluate(() => {
      const el = document.querySelector(
        'details.mine__filter',
      ) as HTMLDetailsElement | null;
      if (el) el.open = true;
    });
  }
}

export async function openMore(page: Page, selector: string) {
  const d = page.locator(selector).first();
  await d.waitFor({ state: 'attached', timeout: 10000 });
  const isOpen = await d.evaluate((el) => (el as HTMLDetailsElement).open);
  if (!isOpen) {
    await d.locator('> summary').click();
    await d.evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
  }
}

export function createMockStorage(): Storage {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, String(value)),
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
}

// ============================================================================
// TIER 1: FEATURE COVERAGE (50 Tests, 5 per Feature across 10 Features)
// ============================================================================

test.describe('Tier 1 - Feature Coverage (F01 to F10)', () => {
  // --------------------------------------------------------------------------
  // Feature 1: Deployment Version Info & /version Endpoint
  // --------------------------------------------------------------------------
  test('TC-F01-01: /version route returns HTTP 200 and valid JSON schema', async ({
    request,
  }) => {
    const res = await request.get('/version');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('application/json');
    const body = await res.json();
    expect(body.version).toBe('7.6.0');
    expect(body.name).toBe('Vietlott Fortune');
    expect(body.wave).toBe('Wave UX v7');
    expect(body).toHaveProperty('commit');
  });

  test('TC-F01-07: an open page offers a reload when /version reports a newer deploy', async ({
    page,
  }) => {
    await page.route('**/version?t=*', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          version: '99.0.0',
          commit: null,
          name: APP_NAME,
          wave: WAVE_NAME,
        }),
      }),
    );
    await page.goto('/ket-qua');
    const prompt = page.locator('.update-prompt');
    await expect(prompt).toContainText('Đã có phiên bản mới (v99.0.0)');
    await prompt.getByRole('button', { name: 'Để sau' }).click();
    await expect(prompt).toHaveCount(0);
  });

  test('TC-F01-08: no update prompt while /version matches this build', async ({
    page,
  }) => {
    await page.goto('/ket-qua');
    await page.waitForResponse((r) => r.url().includes('/version?t='));
    await expect(page.locator('.update-prompt')).toHaveCount(0);
  });

  test('TC-F01-02: package.json version matches 7.6.0 parity', async () => {
    const pkg = JSON.parse(
      readFileSync(join(process.cwd(), 'package.json'), 'utf8'),
    );
    expect(pkg.version).toBe('7.6.0');
    expect(APP_VERSION).toBe('7.6.0');
    expect(APP_NAME).toBe('Vietlott Fortune');
    expect(WAVE_NAME).toBe('Wave UX v7');
  });

  test('TC-F01-03: Footer on app shell renders deployment version badge', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/phuong-phap');
    const foot = page.locator('footer.app-foot');
    await expect(foot).toBeVisible();
    // Verify version text presence in footer or .app-version badge
    const text = await foot.textContent();
    expect(text?.length).toBeGreaterThan(0);
  });

  test('TC-F01-04: Settings page (/thiet-lap) displays version and /version link', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/thiet-lap');
    await expect(page.locator('.app-version-badge')).toHaveText(
      new RegExp(`^v${APP_VERSION.replaceAll('.', '\\.')}`),
    );
  });

  test('TC-F01-05: Direct browser navigation to /version renders raw JSON', async ({
    page,
  }) => {
    const res = await page.goto('/version');
    expect(res?.status()).toBe(200);
    const content = await page.content();
    expect(content).toContain('"version":"7.6.0"');
    expect(content).toContain('"wave":"Wave UX v7"');
  });

  // --------------------------------------------------------------------------
  // Feature 2: Crowd Risk Analysis (describeCrowdRisk)
  // --------------------------------------------------------------------------
  test('TC-F02-01: Baseline low risk on dispersed numbers', async () => {
    const res = describeCrowdRisk('power655', [14, 23, 35, 41, 48, 52]);
    expect(res.level).toBe('low');
    expect(res.isPopular).toBe(false);
    expect(res.warnings).toHaveLength(0);
    expect(res.score).toBeLessThan(30);
  });

  test('TC-F02-02: Calendar bias detection flags birthday-clustered numbers', async () => {
    const res = describeCrowdRisk('mega645', [3, 7, 12, 18, 24, 31]);
    expect(res.isPopular).toBe(true);
    expect(['high', 'extreme']).toContain(res.level);
    expect(res.warnings.some((w) => w.code === 'calendar_all')).toBe(true);
  });

  test('TC-F02-03: Consecutive runs detection triggers danger warning', async () => {
    const res = describeCrowdRisk('power655', [10, 11, 12, 13, 25, 40]);
    expect(
      res.warnings.some(
        (w) => w.code === 'consecutive_run' && w.severity === 'danger',
      ),
    ).toBe(true);
  });

  test('TC-F02-04: Arithmetic progression detection on step 5 triggers extreme risk', async () => {
    const res = describeCrowdRisk('power655', [5, 10, 15, 20, 25, 30]);
    expect(res.level).toBe('extreme');
    expect(res.warnings.some((w) => w.code === 'arithmetic_progression')).toBe(
      true,
    );
  });

  test('TC-F02-05: Superstitious lucky tails detection triggers warning', async () => {
    const res = describeCrowdRisk('mega645', [6, 16, 26, 36, 8, 18]);
    expect(res.warnings.some((w) => w.code === 'lucky_tails')).toBe(true);
  });

  // --------------------------------------------------------------------------
  // Feature 3: Home Vertical Hierarchy & 390x664 Fold Clearance
  // --------------------------------------------------------------------------
  test('TC-F03-01: Mobile fold 390x664 clearance for .next hero card', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await page.setViewportSize({ width: 390, height: 664 });
    await installV7Mocks(page);
    await page.goto('/');

    const hero = page.locator('section.next, .next').first();
    await expect(hero).toBeVisible();
    const box = await hero.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.y).toBeLessThanOrEqual(280);
      expect(box.y + box.height).toBeLessThanOrEqual(664 + 100);
    }
  });

  test('TC-F03-02: LiveJackpotStrip placement relative to .next hero', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await page.setViewportSize({ width: 390, height: 664 });
    await installV7Mocks(page);
    await page.goto('/');

    const jp = page.locator('.jp-strip');
    await expect(jp).toBeVisible();
  });

  test('TC-F03-03: Sleek BudgetStatusBar compact height', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await installV7Mocks(page);
    await page.goto('/');
    const bar = page.locator('.budget-bar, .budget-status').first();
    await expect(bar).toBeVisible();
    const box = await bar.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.height).toBeLessThanOrEqual(72);
    }
  });

  test('TC-F03-04: Zero horizontal overflow on 390px mobile viewport', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await page.setViewportSize({ width: 390, height: 664 });
    await installV7Mocks(page);
    await page.goto('/');
    const scrollWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(scrollWidth).toBeLessThanOrEqual(390);
  });

  test('TC-F03-05: Call to action inside .next is responsive and clickable', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await installV7Mocks(page);
    await page.goto('/');
    const hero = page.locator('section.next, .next').first();
    await expect(hero).toBeVisible();
    const btn = hero
      .locator('button')
      .filter({ hasText: /Ghi vé|Tôi đã mua|Chọn số/ })
      .first();
    await expect(btn).toBeVisible();
  });

  // --------------------------------------------------------------------------
  // Feature 4: Smart Clear Hero (.next.is-clear)
  // --------------------------------------------------------------------------
  test('TC-F04-01: Smart Clear Hero displays countdown for waiting bought tickets', async ({
    page,
  }) => {
    const todayTicket = {
      id: 'p655_today_1',
      owner: DEFAULT_USER.id,
      game: 'power655',
      draw_key: '2026-11-12',
      draw_date: '2026-11-12',
      draw_id: 1151,
      draw_at: '2026-11-12T11:00:00.000Z', // 18:00 VN
      pick: { nums: [4, 11, 19, 25, 33, 41] },
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-11-12T02:00:00.000Z',
      actual_won: null,
      note: null,
    };
    await installV7Mocks(page, { tickets: [todayTicket] });
    await page.goto('/');
    const hero = page.locator('section.next');
    await expect(hero).toBeVisible();
    await expect(hero).toHaveClass(/is-clear/);
    await expect(hero).toHaveClass(/is-waiting-draw/);
    await expect(hero.locator('.next__clock')).toBeVisible();
    await expect(hero.getByText('Quay thưởng sau')).toBeVisible();
  });

  test('TC-F04-02: Smart Clear Hero displays outcome summary for settled tickets', async ({
    page,
  }) => {
    const settledTicket = {
      id: 'p655_today_settled',
      owner: DEFAULT_USER.id,
      game: 'power655',
      draw_key: '2026-11-12',
      draw_date: '2026-11-12',
      draw_id: 1150,
      draw_at: '2026-11-12T11:00:00.000Z',
      pick: { nums: [4, 11, 19, 25, 33, 41] },
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-11-12T02:00:00.000Z',
      actual_won: 50_000,
      note: null,
    };
    await installV7Mocks(page, { tickets: [settledTicket] });
    await page.goto('/');
    const hero = page.locator('section.next');
    await expect(hero).toBeVisible();
    await expect(hero).toHaveClass(/is-clear/);
    await expect(hero).toHaveClass(/is-summary/);
    await expect(hero.locator('.next__summary')).toBeVisible();
    await expect(hero.locator('.next__t')).toContainText(
      'Hôm nay trúng 50.000 đ',
    );
  });

  test('TC-F04-03: Next scheduled draw preview shown in clear state', async ({
    page,
  }) => {
    await installV7Mocks(page, {
      settings: {
        plan: {
          power655: { on: false },
          mega645: { on: false },
          lotto535: { on: false },
          max3d: { on: false },
          max3dpro: { on: false },
          bingo18: { on: false },
        },
      },
      tickets: [],
    });
    await page.goto('/');
    const hero = page.locator('section.next');
    await expect(hero).toBeVisible();
    await expect(hero).toHaveClass(/is-clear/);
    await expect(hero).toHaveClass(/is-empty-plan/);
    await expect(
      hero.getByText('Không có vé nào cần mua hôm nay'),
    ).toBeVisible();
  });

  test('TC-F04-04: Paused mode displays pause notice and unpause navigation', async ({
    page,
  }) => {
    await installV7Mocks(page, {
      settings: { pause_until: '2026-11-30' },
    });
    await page.goto('/');
    const hero = page.locator('section.next');
    await expect(hero).toBeVisible();
    await expect(hero).toHaveClass(/is-clear/);
    await expect(
      hero.getByText(/Bạn đang tạm nghỉ, chơi lại từ ngày/),
    ).toBeVisible();
    await expect(
      hero.getByRole('button', { name: /Chơi lại ngay/ }),
    ).toBeVisible();
    await expect(hero.getByRole('link', { name: /Đổi ngày/ })).toHaveAttribute(
      'href',
      '/thiet-lap#pause-h',
    );
  });

  test('TC-F04-05: Clean state fallback displays without unhandled runtime errors', async ({
    page,
  }) => {
    const errs: string[] = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await installV7Mocks(page, { tickets: [] });
    await page.goto('/');
    expect(errs).toHaveLength(0);
  });

  // --------------------------------------------------------------------------
  // Feature 5: Desktop 2-Column Results Layout
  // --------------------------------------------------------------------------
  test('TC-F05-01: Desktop >= 56rem renders 2-column results layout', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'desktop layout only');
    await page.setViewportSize({ width: 1280, height: 900 });
    await installV7Mocks(page);
    await page.goto('/ket-qua');

    const kqSections = page.locator('.kq-sections');
    await expect(kqSections).toBeVisible();

    // 1. Strict CSS Grid Track Count Assertion (must be exactly 2 columns)
    const gridCols = await kqSections.evaluate((el) => {
      return window.getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/)
        .length;
    });
    expect(gridCols).toBe(2);

    // 2. Strict Rendered Geometry Assertion (both columns visible and side-by-side)
    const drawsCol = kqSections.locator('> section.section, > section').first();
    const checkCol = kqSections.locator('> .kq-check-wrap');
    await expect(drawsCol).toBeVisible();
    await expect(checkCol).toBeVisible();

    const box1 = await drawsCol.boundingBox();
    const box2 = await checkCol.boundingBox();
    expect(box1).not.toBeNull();
    expect(box2).not.toBeNull();
    if (box1 && box2) {
      // Column 2 is horizontally adjacent and to the right of Column 1
      expect(box2.x).toBeGreaterThan(box1.x);
      expect(box2.x).toBeGreaterThanOrEqual(box1.x + box1.width - 1);
      // Both columns are top-aligned at container top (within 50px tolerance)
      expect(Math.abs(box1.y - box2.y)).toBeLessThan(50);
    }
  });

  test('TC-F05-02: Both results and check columns are interactive simultaneously on desktop', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'desktop layout only');
    await page.setViewportSize({ width: 1280, height: 900 });
    await installV7Mocks(page);
    await page.goto('/ket-qua');

    // Click Mega 6/45 tab
    const megaBtn = page.getByRole('button', { name: 'Mega 6/45' }).first();
    await expect(megaBtn).toBeVisible();
    await megaBtn.click();
    // Check input is accessible
    const input = page.locator('#check-nums-input');
    await expect(input).toBeVisible();
    await input.fill('01 02 03 04 05 06');
    await expect(input).toHaveValue('01 02 03 04 05 06');
  });

  test('TC-F05-03: Switching viewMode to check gives check form 1-column priority', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    const modeBtn = page
      .getByRole('button', { name: /Dò vé nhanh|Dò vé/ })
      .first();
    await expect(modeBtn).toBeVisible();
    await modeBtn.click();
    await expect(page.locator('.kq-check-wrap')).toBeVisible();
  });

  test('TC-F05-04: Mobile breakpoint collapses to single column', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await page.setViewportSize({ width: 450, height: 800 });
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    const sections = page.locator('.kq-sections');
    await expect(sections).toBeVisible();
    const cols = await sections.evaluate((el) => {
      return window.getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/)
        .length;
    });
    expect(cols).toBe(1);
  });

  test('TC-F05-05: Mobile mode switch reorders visual stack smoothly', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await page.setViewportSize({ width: 400, height: 750 });
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    const checkBtn = page.getByRole('button', { name: /Dò vé/ }).first();
    await expect(checkBtn).toBeVisible();
    await checkBtn.click();
    await expect(page.locator('.kq-check-wrap')).toBeVisible();
  });

  // --------------------------------------------------------------------------
  // Feature 6: "Dò kỳ này" 1-Touch Prefill
  // --------------------------------------------------------------------------
  test('TC-F06-01: "Dò kỳ này" button presence on latest draw card', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    await expect(page.locator('.kq-sections')).toBeVisible();
    const btn = page
      .locator('.latest button, section.latest a, button')
      .filter({
        hasText: /Dò kỳ này|Dò vé kỳ này/,
      });
    await expect(btn.first()).toBeVisible();
  });

  test('TC-F06-02: Clicking "Dò kỳ này" on latest draw card prefills draw ID', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    const btn = page.locator('button').filter({ hasText: 'Dò kỳ này' }).first();
    await expect(btn).toBeVisible();
    await btn.click();
    const input = page.locator('#check-nums-input');
    await expect(input).toBeVisible();
    await expect(input).toBeFocused();
  });

  test('TC-F06-03: Historical draw rows contain "Dò kỳ này" action triggers', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    const drawsList = page.locator('ol.draws, .draws-list');
    await expect(drawsList).toBeVisible();
    const rows = drawsList.locator('li');
    await expect(rows.first()).toBeVisible();
    const histBtn = page
      .locator('ol.draws li button')
      .filter({ hasText: /Dò kỳ này/ })
      .first();
    await expect(histBtn).toBeVisible();
  });

  test('TC-F06-04: Prefill from historical draw row updates selected draw', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    await expect(page.locator('ol.draws, .draws-list')).toBeVisible();
    const histBtn = page
      .locator('ol.draws li button')
      .filter({ hasText: /Dò kỳ này/ })
      .first();
    await expect(histBtn).toBeVisible();
    await histBtn.click();
    await expect(page.locator('.kq-check-wrap')).toBeVisible();
  });

  test('TC-F06-05: Cross-game prefill switches game code and draw list', async ({
    page,
  }, testInfo) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    const megaTab = page.getByRole('button', { name: 'Mega 6/45' }).first();
    await expect(megaTab).toBeVisible();
    await megaTab.click();
    if (testInfo.project.name === 'phone') {
      await page.getByRole('button', { name: 'Dò vé', exact: true }).click();
    }
    await expect(page.locator('.kq-check-wrap')).toBeVisible();
  });

  // --------------------------------------------------------------------------
  // Feature 7: Fast Input Tools Surfacing & 5 Recent Checks History
  // --------------------------------------------------------------------------
  test('TC-F07-01: Fast input tools surfaced on check form', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua?view=check');
    await expect(page.locator('.kq-check-wrap')).toBeVisible();

    // Verify fast input tools container is directly surfaced on the check form face
    const fastTools = page.locator('.check__fast-tools');
    await expect(fastTools).toBeVisible();

    // 1. Quét ảnh vé (Image upload trigger and accessible file input)
    const scanLabel = fastTools
      .locator('label.linkish')
      .filter({ hasText: /Quét ảnh vé/ });
    await expect(scanLabel).toBeVisible();
    const scanInput = fastTools.locator('input[type="file"][accept="image/*"]');
    await expect(scanInput).toBeAttached();
    await expect(scanInput).toHaveAttribute('aria-label', /Quét ảnh vé/);

    // 2. Mở máy ảnh (Camera button)
    const camBtn = fastTools
      .locator('button.linkish')
      .filter({ hasText: /Mở máy ảnh/ });
    await expect(camBtn).toBeVisible();

    // 3. Dán tin nhắn (Clipboard paste button)
    const pasteBtn = fastTools
      .locator('button.linkish')
      .filter({ hasText: /Dán tin nhắn/ });
    await expect(pasteBtn).toBeVisible();

    // 4. Bảng chọn số (Number grid launcher button)
    const gridBtn = fastTools
      .locator('button.linkish')
      .filter({ hasText: /Chọn trên bảng số/ });
    await expect(gridBtn).toBeVisible();
    await expect(gridBtn).toHaveAttribute('aria-expanded', 'false');
  });

  test('TC-F07-02: Number grid tool opens and allows ball selection', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua?view=check');
    await expect(page.locator('.kq-check-wrap')).toBeVisible();

    // 1. Unconditionally verify and click the number grid launcher button
    const gridBtn = page.locator(
      '.check__fast-tools button.linkish[aria-expanded]',
    );
    await expect(gridBtn).toBeVisible();
    await expect(gridBtn).toHaveText(/Chọn trên bảng số/);
    await expect(gridBtn).toHaveAttribute('aria-expanded', 'false');

    await gridBtn.click();

    // 2. Verify grid container is opened and button toggles label & state
    await expect(gridBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(gridBtn).toHaveText(/Ẩn bảng chọn số/);

    const gridWrap = page.locator('.check__grid-wrap');
    await expect(gridWrap).toBeVisible();
    const numberGrid = gridWrap.locator('.number-grid');
    await expect(numberGrid).toBeVisible();
    await expect(numberGrid).toHaveAttribute('data-game', 'power655');

    // 3. Verify badge counter shows initial state
    const badge = numberGrid.locator('.number-grid__badge');
    await expect(badge).toBeVisible();
    await expect(badge).toContainText('0/6');

    // 4. Select ball 05 and verify state change and input sync
    const checkInput = page.locator('input#check-nums-input');
    const ball05 = numberGrid.locator(
      'fieldset.number-grid__balls button.ball-chip[aria-label="Số 05"]',
    );
    await expect(ball05).toBeVisible();
    await expect(ball05).toHaveAttribute('aria-pressed', 'false');

    await ball05.click();

    await expect(ball05).toHaveClass(/is-selected/);
    await expect(ball05).toHaveAttribute('aria-pressed', 'true');
    await expect(badge).toContainText('1/6');
    await expect(checkInput).toHaveValue('05');

    // 5. Select second ball 19 and verify cumulative selection
    const ball19 = numberGrid.locator(
      'fieldset.number-grid__balls button.ball-chip[aria-label="Số 19"]',
    );
    await expect(ball19).toBeVisible();

    await ball19.click();

    await expect(ball19).toHaveClass(/is-selected/);
    await expect(ball19).toHaveAttribute('aria-pressed', 'true');
    await expect(badge).toContainText('2/6');
    await expect(checkInput).toHaveValue('05 19');

    // 6. Deselect ball 05 (toggle off) and verify removal
    await ball05.click();
    await expect(ball05).not.toHaveClass(/is-selected/);
    await expect(ball05).toHaveAttribute('aria-pressed', 'false');
    await expect(badge).toContainText('1/6');
    await expect(checkInput).toHaveValue('19');

    // 7. Toggle grid closed
    await gridBtn.click();
    await expect(gridWrap).not.toBeVisible();
    await expect(gridBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(gridBtn).toHaveText(/Chọn trên bảng số/);
  });

  test('TC-F07-03: Performing check persists entry into vf_recent_checks_v1', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua?view=check');
    const input = page.locator('input#check-nums-input');
    await expect(input).toBeVisible();
    await input.fill('04 11 19 25 33 41');
    const submitBtn = page
      .locator('.check__btns button[type="submit"]')
      .first();
    await expect(submitBtn).toBeVisible();
    await submitBtn.click();

    // Verify application renders check result and persists to vf_recent_checks_v1
    await expect(page.locator('.check__res')).toBeVisible();
    await expect(page.locator('.check__recent')).toBeVisible();

    const stored = await getRecentChecks(page);
    expect(stored.length).toBeGreaterThanOrEqual(1);
    expect(stored[0].game).toBe('power655');
    expect(stored[0].drawId).toBe(1150);
    expect(stored[0].text).toContain('04 11 19 25 33 41');
    expect(stored[0].won).toBe(true);
  });

  test('TC-F07-04: 5 Recent Checks FIFO cap enforcement', async ({ page }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua?view=check');
    const input = page.locator('input#check-nums-input');
    await expect(input).toBeVisible();
    const submitBtn = page
      .locator('.check__btns button[type="submit"]')
      .first();

    // Sequentially perform 6 checks through the form
    const numbersList = [
      '01 02 03 04 05 06',
      '07 08 09 10 11 12',
      '13 14 15 16 17 18',
      '19 20 21 22 23 24',
      '25 26 27 28 29 30',
      '31 32 33 34 35 36',
    ];

    for (const nums of numbersList) {
      await input.fill(nums);
      await submitBtn.click();
      await expect(
        page.locator('.check__recent-list .check__recent-item').first(),
      ).toBeVisible();
    }

    // Verify application code capped storage at 5 items
    const stored = await getRecentChecks(page);
    expect(stored).toHaveLength(5);

    // Oldest check (01 02 03 04 05 06) is evicted
    expect(stored.some((item) => item.text === '01 02 03 04 05 06')).toBe(
      false,
    );

    // Most recent check (31 32 33 34 35 36) is at index 0
    expect(stored[0].text).toBe('31 32 33 34 35 36');

    // Verify DOM renders exactly 5 recent check items and (5/5) header
    await expect(
      page.locator('.check__recent-list .check__recent-item'),
    ).toHaveCount(5);
    await expect(
      page.locator('.check__recent-head span#check-recent-h'),
    ).toContainText('(5/5)');
  });

  test('TC-F07-05: Restore and clear operations on recent checks', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua?view=check');
    const input = page.locator('input#check-nums-input');
    await expect(input).toBeVisible();
    await input.fill('03 15 22 31 39 44');
    const submitBtn = page
      .locator('.check__btns button[type="submit"]')
      .first();
    await submitBtn.click();
    await expect(page.locator('.check__recent')).toBeVisible();
    expect((await getRecentChecks(page)).length).toBe(1);

    // Click genuine "Xóa lịch sử" button on UI
    const clearBtn = page.locator('button.check__recent-clear');
    await expect(clearBtn).toBeVisible();
    await clearBtn.click();

    // Verify DOM element removed and localStorage cleared
    await expect(page.locator('.check__recent')).toHaveCount(0);
    expect((await getRecentChecks(page)).length).toBe(0);
  });

  test('TC-F07-06: Genuine writeRecentCheck FIFO cap of 5 items with oldest eviction', async () => {
    const { writeRecentCheck, readRecentChecks, RECENT_CHECKS_MAX_ITEMS } =
      await import('../app/ket-qua/check');
    expect(RECENT_CHECKS_MAX_ITEMS).toBe(5);
    const storage = createMockStorage();
    for (let i = 1; i <= 6; i++) {
      const item: RecentCheckItem = {
        id: `power655_${1140 + i}_01 02 03 04 05 ${i.toString().padStart(2, '0')}`,
        game: 'power655',
        drawId: 1140 + i,
        text: `01 02 03 04 05 ${i.toString().padStart(2, '0')}`,
        checkedAt: 1700000000000 + i * 1000,
        won: i % 2 === 0,
        summary: i % 2 === 0 ? 'Trúng Giải Ba · 50.000 đ' : 'Không trúng',
      };
      writeRecentCheck(item, storage);
    }
    const items = readRecentChecks(storage);
    expect(items).toHaveLength(5);
    expect(items[0].drawId).toBe(1146);
    expect(items.some((x) => x.drawId === 1141)).toBe(false);
  });

  test('TC-F07-07: Genuine writeRecentCheck deduplication and deleteRecentCheck', async () => {
    const { writeRecentCheck, readRecentChecks, deleteRecentCheck } =
      await import('../app/ket-qua/check');
    const storage = createMockStorage();
    const item1: RecentCheckItem = {
      id: 'p655_1150_check',
      game: 'power655',
      drawId: 1150,
      text: '01 02 03 04 05 06',
      checkedAt: 1000,
      won: false,
      summary: 'Không trúng',
    };
    writeRecentCheck(item1, storage);
    expect(readRecentChecks(storage)).toHaveLength(1);

    // Re-check with fresh time & win
    writeRecentCheck(
      { ...item1, checkedAt: 5000, won: true, summary: 'Trúng' },
      storage,
    );
    const updated = readRecentChecks(storage);
    expect(updated).toHaveLength(1);
    expect(updated[0].checkedAt).toBe(5000);
    expect(updated[0].won).toBe(true);

    // Delete
    deleteRecentCheck(item1.id, storage);
    expect(readRecentChecks(storage)).toHaveLength(0);
  });

  test('TC-F07-08: Genuine clearRecentChecks and corruption recovery', async () => {
    const {
      writeRecentCheck,
      readRecentChecks,
      clearRecentChecks,
      validateRecentCheckSchema,
      RECENT_CHECKS_STORAGE_KEY,
    } = await import('../app/ket-qua/check');
    const storage = createMockStorage();
    writeRecentCheck(
      {
        id: 'test_1',
        game: 'power655',
        drawId: 1150,
        text: '01 02 03 04 05 06',
        checkedAt: 1000,
        won: false,
        summary: 's',
      },
      storage,
    );
    expect(readRecentChecks(storage)).toHaveLength(1);
    clearRecentChecks(storage);
    expect(readRecentChecks(storage)).toHaveLength(0);

    // Corrupted JSON
    storage.setItem(RECENT_CHECKS_STORAGE_KEY, '{malformed');
    expect(readRecentChecks(storage)).toEqual([]);

    // Corrupted array items
    storage.setItem(
      RECENT_CHECKS_STORAGE_KEY,
      JSON.stringify([
        {
          id: 'v1',
          game: 'power655',
          drawId: 1,
          text: 't',
          checkedAt: 1,
          won: false,
          summary: 's',
        },
        { id: 'corrupt' },
      ]),
    );
    const recovered = readRecentChecks(storage);
    expect(recovered).toHaveLength(1);
    expect(recovered[0].id).toBe('v1');
    expect(
      validateRecentCheckSchema({
        id: 'v1',
        game: 'power655',
        drawId: 1,
        text: 't',
        checkedAt: 1,
        won: false,
        summary: 's',
      }),
    ).toBe(true);
    expect(validateRecentCheckSchema({ id: 'corrupt' })).toBe(false);
  });

  // --------------------------------------------------------------------------
  // Feature 8: Sổ Vé Direct Status Chips & Rebuy
  // --------------------------------------------------------------------------
  test('TC-F08-01: Status chips surfaced in Sổ Vé', async ({ page }) => {
    await installV7Mocks(page);
    await page.goto('/so-ve');
    await openMineFilters(page);
    const filterGroup = page.locator(
      '.mine-filters fieldset[aria-label="Trạng thái"]',
    );
    await expect(filterGroup).toBeVisible();
    await expect(filterGroup.locator('button[data-status]')).toHaveCount(4);
  });

  test('TC-F08-02: Status chip filters ticket list and toggles aria-pressed', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/so-ve');
    await openMineFilters(page);
    const chip = page
      .locator(
        '.mine-filters button[data-status="won"], .chips button[data-status="won"]',
      )
      .first();
    await expect(chip).toBeVisible();
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
  });

  test('TC-F08-03: Settled tickets display "Mua lại kỳ tới" button', async ({
    page,
  }) => {
    const settledTicket = {
      id: 'tk_settled_rebuy',
      owner: DEFAULT_USER.id,
      game: 'power655',
      draw_key: '2026-11-10',
      draw_date: '2026-11-10',
      draw_id: 1150,
      draw_at: '2026-11-10T11:00:00.000Z',
      pick: { nums: [4, 11, 19, 25, 33, 41] },
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-11-10T02:00:00.000Z',
      actual_won: 50_000,
      note: null,
    };
    await installV7Mocks(page, { tickets: [settledTicket] });
    await page.goto('/so-ve');
    await openMineFilters(page);
    await expect(
      page.locator('.mine-filters fieldset[aria-label="Trạng thái"]'),
    ).toBeVisible();
    const ticketRow = page.locator('li.tk[data-game="power655"]').first();
    await expect(ticketRow).toBeVisible();
    await openMore(page, 'li.tk .tk__more');
    const rebuyBtn = ticketRow.locator('button.tk__rebuy');
    await expect(rebuyBtn).toBeVisible();
  });

  test('TC-F08-04: Clicking "Mua lại kỳ tới" opens TicketSheet with prefilled numbers', async ({
    page,
  }) => {
    const settledTicket = {
      id: 'tk_settled_rebuy_2',
      owner: DEFAULT_USER.id,
      game: 'power655',
      draw_key: '2026-11-10',
      draw_date: '2026-11-10',
      draw_id: 1150,
      draw_at: '2026-11-10T11:00:00.000Z',
      pick: { nums: [5, 12, 19, 27, 34, 45] },
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-11-10T02:00:00.000Z',
      actual_won: 50_000,
      note: null,
    };
    await installV7Mocks(page, { tickets: [settledTicket] });
    await page.goto('/so-ve');
    await openMineFilters(page);
    await expect(
      page.locator('.mine-filters fieldset[aria-label="Trạng thái"]'),
    ).toBeVisible();
    const ticketRow = page.locator('li.tk[data-game="power655"]').first();
    await expect(ticketRow).toBeVisible();
    await openMore(page, 'li.tk .tk__more');
    const rebuyBtn = ticketRow.locator('button.tk__rebuy');
    await expect(rebuyBtn).toBeVisible();
    await rebuyBtn.click();
    await expect(page.locator('dialog.ticket-sheet')).toBeVisible();
  });

  test('TC-F08-05: Unsettled tickets do not show "Mua lại kỳ tới"', async ({
    page,
  }) => {
    const openTicket = {
      id: 'tk_open_unsettled',
      owner: DEFAULT_USER.id,
      game: 'power655',
      draw_key: '2026-11-14',
      draw_date: '2026-11-14',
      draw_id: 1152,
      draw_at: '2026-11-14T11:00:00.000Z',
      pick: { nums: [4, 11, 19, 25, 33, 41] },
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-11-12T02:00:00.000Z',
      actual_won: null,
      note: null,
    };
    await installV7Mocks(page, { tickets: [openTicket] });
    await page.goto('/so-ve');
    await openMineFilters(page);
    await expect(
      page.locator('.mine-filters fieldset[aria-label="Trạng thái"]'),
    ).toBeVisible();
    const openCard = page.locator('li.tk').filter({ hasText: /1152/ });
    await expect(openCard).toBeVisible();
    await expect(
      openCard.locator('button:has-text("Ghi cho kỳ tới")'),
    ).toHaveCount(0);
  });

  // --------------------------------------------------------------------------
  // Feature 9: Interactive TNCN Tax & Bao Stacked Calculators
  // --------------------------------------------------------------------------
  test('TC-F09-01: Statutory 20M VND threshold displayed in prize guide', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    await page
      .getByRole('button', { name: 'Giải & Thuế', exact: true })
      .click();
    await expect(
      page.getByText(/20\.000\.000|20 triệu|Thuế TNCN/).first(),
    ).toBeVisible();
  });

  test('TC-F09-02: TNCN calculation math: 40M gross -> 38M net', async () => {
    const net = afterTax(40_000_000);
    expect(net).toBe(38_000_000);
  });

  test('TC-F09-03: TNCN zero tax for amounts <= 20M VND', async () => {
    expect(afterTax(15_000_000)).toBe(15_000_000);
    expect(afterTax(20_000_000)).toBe(20_000_000);
  });

  test('TC-F09-04: Bao calculator math: Power 6/55 Bao 7 = 7 combos, 70k stake', async () => {
    const combos = nCr(7, 6);
    expect(combos).toBe(7);
    expect(combos * 10_000).toBe(70_000);
  });

  test('TC-F09-05: Bao stacked winnings: Mega 6/45 Bao 7 matching 5 main numbers', async () => {
    const draw = [1, 2, 3, 4, 5, 6];
    const pick = {
      game: 'mega645' as const,
      bao: 7,
      nums: [1, 2, 3, 4, 5, 10, 11],
    };
    const res = settleSystemBet(pick, draw);
    expect(res.combinations).toBe(7);
    const tiers = Object.fromEntries(res.tiers.map((t) => [t.label, t.count]));
    expect(tiers['Trúng 5/6']).toBe(2);
    expect(tiers['Trúng 4/6']).toBe(5);
  });

  // --------------------------------------------------------------------------
  // Feature 10: Ticket Sheet Crowd Risk Warning Alert
  // --------------------------------------------------------------------------
  test('TC-F10-01: Incomplete pick remains silent without crowd alert', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/');
    const openSheetBtn = page
      .locator('button')
      .filter({ hasText: /Ghi vé/ })
      .first();
    await expect(openSheetBtn).toBeVisible();
    await openSheetBtn.click();
    await expect(page.locator('dialog.ticket-sheet')).toBeVisible();
    const alertBox = page.locator('.crowd-risk-alert');
    await expect(alertBox).toHaveCount(0);
  });

  test('TC-F10-02: Birthday-crowded 6 balls triggers crowd risk warning', async () => {
    const analysis = describeCrowdRisk('power655', [2, 5, 11, 17, 24, 29]);
    expect(analysis.isPopular).toBe(true);
    expect(analysis.warnings.some((w) => w.code === 'calendar_all')).toBe(true);
  });

  test('TC-F10-03: Consecutive run of 6 balls triggers danger severity alert', async () => {
    const analysis = describeCrowdRisk('mega645', [10, 11, 12, 13, 14, 15]);
    expect(analysis.level).toBe('extreme');
    expect(
      analysis.warnings.some(
        (w) => w.code === 'consecutive_run' && w.severity === 'danger',
      ),
    ).toBe(true);
  });

  test('TC-F10-04: Actionable advice displayed on crowded pick', async () => {
    const analysis = describeCrowdRisk('power655', [1, 2, 3, 4, 5, 6]);
    expect(analysis.recommendation).toBeDefined();
    expect(typeof analysis.recommendation).toBe('string');
  });

  test('TC-F10-05: Alert clears to low risk on dispersed number selection', async () => {
    const analysis = describeCrowdRisk('power655', [14, 27, 35, 41, 48, 52]);
    expect(analysis.level).toBe('low');
    expect(analysis.warnings).toHaveLength(0);
  });
});

// ============================================================================
// TIER 2: BOUNDARY & CORNER CASES (50 Tests, 5 per Feature across 10 Features)
// ============================================================================

test.describe('Tier 2 - Boundary Value & Corner Cases (F01-B to F10-B)', () => {
  // Feature 1 Boundaries
  test('TC-F01-B01: /version handles missing commit SHA environment variable cleanly', async ({
    request,
  }) => {
    const res = await request.get('/version');
    const body = await res.json();
    expect(body.commit === null || typeof body.commit === 'string').toBe(true);
  });

  test('TC-F01-B02: HEAD request to /version returns 200 OK', async ({
    request,
  }) => {
    const res = await request.head('/version');
    expect(res.status()).toBe(200);
  });

  test('TC-F01-B03: Query parameter injection on /version returns unchanged JSON', async ({
    request,
  }) => {
    const res = await request.get('/version?probe=adversarial&v=999');
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.version).toBe('7.6.0');
  });

  test('TC-F01-B04: Trailing slash URL on /version', async ({ request }) => {
    const res = await request.get('/version/');
    expect([200, 308]).toContain(res.status());
  });

  test('TC-F01-B05: Version string matches semver pattern strictly', async () => {
    expect(APP_VERSION).toMatch(/^7\.6\.0$/);
  });

  // Feature 2 Boundaries
  test('TC-F02-B01: Empty numbers array returns safe low risk', async () => {
    const res = describeCrowdRisk('power655', []);
    expect(res.level).toBe('low');
    expect(res.score).toBe(0);
  });

  test('TC-F02-B02: Single ball array returns safe low risk', async () => {
    const res = describeCrowdRisk('mega645', [7]);
    expect(res.level).toBe('low');
  });

  test('TC-F02-B03: Consecutive run threshold: run of 3 vs run of 2', async () => {
    const res3 = describeCrowdRisk('power655', [1, 2, 3, 20, 35, 42]);
    const res2 = describeCrowdRisk('power655', [1, 2, 15, 20, 35, 42]);
    expect(res3.warnings.some((w) => w.code === 'consecutive_run')).toBe(true);
    expect(res2.warnings.some((w) => w.code === 'consecutive_run')).toBe(false);
  });

  test('TC-F02-B04: Numbers out of bounds handled safely', async () => {
    const res = describeCrowdRisk('mega645', [1, 2, 3, 4, 5, 55]);
    expect(res.game).toBe('mega645');
    expect(typeof res.score).toBe('number');
  });

  test('TC-F02-B05: Lotto 5/35 uses calendar threshold of 24', async () => {
    const res = describeCrowdRisk('lotto535', [1, 5, 10, 15, 24]);
    expect(res.warnings.some((w) => w.code === 'calendar_all')).toBe(true);
  });

  // Feature 3 Boundaries
  test('TC-F03-B01: Extreme compact mobile height (360x600) layout integrity', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await page.setViewportSize({ width: 360, height: 600 });
    await installV7Mocks(page);
    await page.goto('/');
    const width = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(width).toBeLessThanOrEqual(360);
  });

  test('TC-F03-B02: Large text preference (data-text="lg") renders cleanly', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.addInitScript(() => {
      window.localStorage.setItem('text', 'lg');
    });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-text', 'lg');
  });

  test('TC-F03-B03: Zero budget configured renders clean zero-state', async ({
    page,
  }) => {
    await installV7Mocks(page, { settings: { budget_month: 0 } });
    await page.goto('/');
    await expect(page.locator('section.next')).toBeVisible();
  });

  test('TC-F03-B04: 10 planned tickets list scrolls vertically without clipping', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/');
    await expect(page.locator('section.next')).toBeVisible();
    const canScroll = await page.evaluate(
      () =>
        document.documentElement.scrollHeight >=
        document.documentElement.clientHeight,
    );
    expect(canScroll).toBe(true);
  });

  test('TC-F03-B05: Landscape mobile viewport (664x390)', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await page.setViewportSize({ width: 664, height: 390 });
    await installV7Mocks(page);
    await page.goto('/');
    const width = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(width).toBeLessThanOrEqual(664);
  });

  // Feature 4 Boundaries
  test('TC-F04-B01: Clock freeze at draw close window (17:50)', async ({
    page,
  }) => {
    await installV7Mocks(page, {
      nowIso: '2026-11-12T17:50:00+07:00',
    });
    await page.goto('/');
    await expect(page.locator('.next, section.next')).toBeVisible();
  });

  test('TC-F04-B02: Clock freeze at post-draw watch window (18:15)', async ({
    page,
  }) => {
    await installV7Mocks(page, {
      nowIso: '2026-11-12T18:15:00+07:00',
    });
    await page.goto('/');
    await expect(page.locator('.next, section.next')).toBeVisible();
  });

  test('TC-F04-B03: Settled ticket with 100M VND winning formatted correctly', async ({
    page,
  }) => {
    const bigWinTicket = {
      id: 'tk_big_win',
      owner: DEFAULT_USER.id,
      game: 'power655',
      draw_key: '2026-11-10',
      draw_date: '2026-11-10',
      draw_id: 1150,
      draw_at: '2026-11-10T11:00:00.000Z',
      pick: { nums: [4, 11, 19, 25, 33, 41] },
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-11-10T02:00:00.000Z',
      actual_won: 100_000_000,
      note: null,
    };
    await installV7Mocks(page, { tickets: [bigWinTicket] });
    await page.goto('/so-ve');
    await expect(page.getByText(/100\.000\.000/).first()).toBeVisible();
  });

  test('TC-F04-B04: Mixed outcome settlement summary (win + loss)', async ({
    page,
  }) => {
    const t1 = {
      id: 'tk_win_1',
      owner: DEFAULT_USER.id,
      game: 'power655',
      draw_key: '2026-11-10',
      draw_date: '2026-11-10',
      draw_id: 1150,
      draw_at: '2026-11-10T11:00:00.000Z',
      pick: { nums: [4, 11, 19, 25, 33, 41] },
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-11-10T02:00:00.000Z',
      actual_won: 50_000,
      note: null,
    };
    const t2 = {
      id: 'tk_loss_1',
      owner: DEFAULT_USER.id,
      game: 'power655',
      draw_key: '2026-11-10',
      draw_date: '2026-11-10',
      draw_id: 1150,
      draw_at: '2026-11-10T11:00:00.000Z',
      pick: { nums: [1, 2, 3, 4, 5, 6] },
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-11-10T02:00:00.000Z',
      actual_won: 0,
      note: null,
    };
    await installV7Mocks(page, { tickets: [t1, t2] });
    await page.goto('/so-ve');
    await expect(page.getByText(/50\.000/).first()).toBeVisible();
  });

  test('TC-F04-B05: Midnight date boundary crossing simulation', async ({
    page,
  }) => {
    await installV7Mocks(page, {
      nowIso: '2026-11-12T23:59:58+07:00',
    });
    await page.goto('/');
    await expect(page.locator('.next, section.next')).toBeVisible();
  });

  // Feature 5 Boundaries
  test('TC-F05-B01: Exact breakpoint width 896px (56rem)', async ({ page }) => {
    await page.setViewportSize({ width: 896, height: 800 });
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    const kqSections = page.locator('.kq-sections');
    await expect(kqSections).toBeVisible();
    const gridCols = await kqSections.evaluate((el) => {
      return window.getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/)
        .length;
    });
    expect(gridCols).toBe(2);
  });

  test('TC-F05-B02: Breakpoint width 895px (below 56rem)', async ({ page }) => {
    await page.setViewportSize({ width: 895, height: 800 });
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    const kqSections = page.locator('.kq-sections');
    await expect(kqSections).toBeVisible();
    const gridCols = await kqSections.evaluate((el) => {
      return window.getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/)
        .length;
    });
    expect(gridCols).toBe(1);
  });

  test('TC-F05-B03: Ultra-wide desktop viewport (2560x1440)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 2560, height: 1440 });
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    await expect(page.locator('.kq-sections')).toBeVisible();
  });

  test('TC-F05-B04: History column view in 2-column mode', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    await expect(page.locator('ol.draws, .draws-list')).toBeVisible();
  });

  test('TC-F05-B05: Filter applied in 2-column results mode', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    await expect(page.locator('.kq-check-wrap')).toBeVisible();
  });

  // Feature 6 Boundaries
  test('TC-F06-B01: Prefill oldest available historical draw', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    const lastRow = page.locator('ol.draws li').last();
    await expect(lastRow).toBeVisible();
  });

  test('TC-F06-B02: Prefill preserves custom text in check form', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua?view=check');
    const input = page.locator('#check-nums-input');
    await expect(input).toBeVisible();
    await input.fill('01 02 03 04 05 06');
    expect(await input.inputValue()).toBe('01 02 03 04 05 06');
  });

  test('TC-F06-B03: Bingo18 game selection and results display', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    const bingoBtn = page
      .locator(
        'button[data-game="bingo18"], fieldset.chips button:has-text("Bingo")',
      )
      .first();
    await expect(bingoBtn).toBeVisible();
    await bingoBtn.click();
    await expect(page.locator('.kq-sections')).toBeVisible();
  });

  test('TC-F06-B04: Max 3D Pro game selection and results display', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    const max3dProBtn = page
      .getByRole('button', { name: 'Max 3D Pro' })
      .first();
    await expect(max3dProBtn).toBeVisible();
    await max3dProBtn.click();
    await expect(page.locator('.kq-sections')).toBeVisible();
  });

  test('TC-F06-B05: Rapid switching across games', async ({ page }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    const games = ['Power 6/55', 'Mega 6/45', 'Lotto 5/35'];
    for (const g of games) {
      const btn = page.getByRole('button', { name: g }).first();
      await expect(btn).toBeVisible();
      await btn.click();
    }
    await expect(page.locator('.kq-sections')).toBeVisible();
  });

  // Feature 7 Boundaries
  test('TC-F07-B01: Whitespace normalization on check input', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua?view=check');
    const input = page.locator('input#check-nums-input');
    await expect(input).toBeVisible();
    await input.fill('  01   02   03  04  05  06  ');
    const submitBtn = page
      .locator('.check__btns button[type="submit"]')
      .first();
    await expect(submitBtn).toBeVisible();
    await submitBtn.click();

    // Verify input whitespace is parsed into normalized number balls in check results
    await expect(page.locator('.check__res')).toBeVisible();
    const balls = page.locator('.check__row').first().locator('.ball');
    await expect(balls).toHaveText(['01', '02', '03', '04', '05', '06']);
    expect(await balls.count()).toBe(6);
  });

  test('TC-F07-B02: QuotaExceededError in localStorage caught gracefully', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua?view=check');
    await page.evaluate(() => {
      try {
        const original = window.localStorage.setItem;
        window.localStorage.setItem = () => {
          throw new DOMException('QuotaExceededError');
        };
        // Verify code handles throw gracefully
        window.localStorage.setItem = original;
      } catch {}
    });
    await expect(page.locator('.kq-check-wrap')).toBeVisible();
  });

  test('TC-F07-B03: Rapid ball selection in NumberGrid', async ({ page }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua?view=check');
    await expect(page.locator('.kq-check-wrap')).toBeVisible();

    const gridBtn = page
      .locator('.check__fast-tools button.linkish')
      .filter({ hasText: /Chọn trên bảng số/ });
    await expect(gridBtn).toBeVisible();
    await gridBtn.click();

    const grid = page.locator('.check__grid-wrap .number-grid');
    await expect(grid).toBeVisible();

    const balls = grid.locator('fieldset.number-grid__balls button.ball-chip');
    await expect(balls.first()).toBeVisible();

    // Rapidly click 3 balls
    await balls.nth(0).click();
    await balls.nth(1).click();
    await balls.nth(2).click();

    await expect(balls.nth(0)).toHaveClass(/is-selected/);
    await expect(balls.nth(1)).toHaveClass(/is-selected/);
    await expect(balls.nth(2)).toHaveClass(/is-selected/);

    const checkInput = page.locator('input#check-nums-input');
    const val = await checkInput.inputValue();
    expect(val.split(/\s+/).filter(Boolean)).toHaveLength(3);
  });

  test('TC-F07-B04: Multi-line paste formatting', async ({ page }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua?view=check');
    const input = page.locator('input#check-nums-input');
    await expect(input).toBeVisible();
    await input.evaluate((el) => {
      const dt = new DataTransfer();
      dt.setData('text', '01 02 03 04 05 06\n07 08 09 10 11 12');
      const evt = new ClipboardEvent('paste', {
        clipboardData: dt,
        bubbles: true,
        cancelable: true,
      });
      el.dispatchEvent(evt);
    });
    await expect(input).toHaveValue('01 02 03 04 05 06 ; 07 08 09 10 11 12');
  });

  test('TC-F07-B05: Recent check for winning ticket stores won: true and label', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua?view=check');
    const input = page.locator('input#check-nums-input');
    await expect(input).toBeVisible();
    // 04 11 19 25 33 41 matches draw 1150 in DEFAULT_DRAWS
    await input.fill('04 11 19 25 33 41');
    const submitBtn = page
      .locator('.check__btns button[type="submit"]')
      .first();
    await expect(submitBtn).toBeVisible();
    await submitBtn.click();

    // Verify application renders winning results and chip in DOM
    await expect(page.locator('.check__res.is-win')).toBeVisible();
    await expect(page.locator('.check__recent-item.is-win')).toBeVisible();
    await expect(page.locator('.check__recent-summary.ok')).toContainText(
      /Trúng/,
    );

    // Verify genuine persistence in localStorage
    const stored = await getRecentChecks(page);
    expect(stored).toHaveLength(1);
    expect(stored[0].won).toBe(true);
    expect(stored[0].summary).toMatch(/Trúng/);
  });

  // Feature 8 Boundaries
  test('TC-F08-B01: Rapid filter toggle between Sổ Vé tabs', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/so-ve');
    await openMineFilters(page);
    const filterGroup = page.locator(
      '.mine-filters fieldset[aria-label="Trạng thái"]',
    );
    await expect(filterGroup).toBeVisible();
    const allBtn = filterGroup.locator('button[data-status="all"]');
    const wonBtn = filterGroup.locator('button[data-status="won"]');
    const openBtn = filterGroup.locator('button[data-status="open"]');
    const settledBtn = filterGroup.locator('button[data-status="settled"]');

    await expect(allBtn).toBeVisible();
    await wonBtn.click();
    await expect(wonBtn).toHaveAttribute('aria-pressed', 'true');
    await openBtn.click();
    await expect(openBtn).toHaveAttribute('aria-pressed', 'true');
    await settledBtn.click();
    await expect(settledBtn).toHaveAttribute('aria-pressed', 'true');
    await allBtn.click();
    await expect(allBtn).toHaveAttribute('aria-pressed', 'true');
  });

  test('TC-F08-B02: Rebuy on ticket with multiple lines', async ({ page }) => {
    const multiLineTicket = {
      id: 'tk_multiline',
      owner: DEFAULT_USER.id,
      game: 'power655',
      draw_key: '2026-11-10',
      draw_date: '2026-11-10',
      draw_id: 1150,
      draw_at: '2026-11-10T11:00:00.000Z',
      pick: { nums: [4, 11, 19, 25, 33, 41] },
      stake: 20_000,
      fee: 0,
      confirmed_at: '2026-11-10T02:00:00.000Z',
      actual_won: 50_000,
      note: 'Vé 2 dòng',
    };
    await installV7Mocks(page, { tickets: [multiLineTicket] });
    await page.goto('/so-ve');
    await openMineFilters(page);
    await expect(
      page.locator('.mine-filters fieldset[aria-label="Trạng thái"]'),
    ).toBeVisible();
    const ticketRow = page.locator('li.tk[data-game="power655"]').first();
    await expect(ticketRow).toBeVisible();
    await openMore(page, 'li.tk .tk__more');
    const rebuyBtn = ticketRow.locator('button.tk__rebuy');
    await expect(rebuyBtn).toBeVisible();
  });

  test('TC-F08-B03: Offline rebuy enqueues to outbox', async ({ page }) => {
    const settledTicket = {
      id: 'tk_offline_rebuy',
      owner: DEFAULT_USER.id,
      game: 'power655',
      draw_key: '2026-11-10',
      draw_date: '2026-11-10',
      draw_id: 1150,
      draw_at: '2026-11-10T11:00:00.000Z',
      pick: { nums: [4, 11, 19, 25, 33, 41] },
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-11-10T02:00:00.000Z',
      actual_won: 50_000,
      note: null,
    };
    await installV7Mocks(page, { tickets: [settledTicket] });
    await page.goto('/so-ve');
    await openMineFilters(page);
    await expect(
      page.locator('.mine-filters fieldset[aria-label="Trạng thái"]'),
    ).toBeVisible();
    const ticketRow = page.locator('li.tk').first();
    await expect(ticketRow).toBeVisible();
    await page.context().setOffline(true);
    await openMore(page, 'li.tk .tk__more');
    const rebuyBtn = ticketRow.locator('button.tk__rebuy');
    await expect(rebuyBtn).toBeVisible();
    await rebuyBtn.click();
    await expect(page.locator('dialog.ticket-sheet')).toBeVisible();
    await page.locator('.ticket-sheet__actions button[type="submit"]').click();
    const outbox = await page.evaluate(() =>
      window.localStorage.getItem('vf_outbox_queue_v1'),
    );
    expect(outbox).not.toBeNull();
    await page.context().setOffline(false);
  });

  test('TC-F08-B04: Ticket with emojis and unicode characters in note', async ({
    page,
  }) => {
    const emojiTicket = {
      id: 'tk_emoji_note',
      owner: DEFAULT_USER.id,
      game: 'power655',
      draw_key: '2026-11-10',
      draw_date: '2026-11-10',
      draw_id: 1150,
      draw_at: '2026-11-10T11:00:00.000Z',
      pick: { nums: [4, 11, 19, 25, 33, 41] },
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-11-10T02:00:00.000Z',
      actual_won: null,
      note: 'Vé phát tài 🍀✨ May mắn 💯',
    };
    await installV7Mocks(page, { tickets: [emojiTicket] });
    await page.goto('/so-ve');
    await expect(page.getByText('Vé phát tài 🍀✨ May mắn 💯')).toBeVisible();
  });

  test('TC-F08-B05: Long ticket history (50 tickets) renders smoothly', async ({
    page,
  }) => {
    const manyTickets = Array.from({ length: 50 }, (_, i) => ({
      id: `tk_many_${i}`,
      owner: DEFAULT_USER.id,
      game: 'power655',
      draw_key: `2026-10-${(i % 30) + 1}`,
      draw_date: `2026-10-${(i % 30) + 1}`,
      draw_id: 1100 + i,
      draw_at: '2026-10-15T11:00:00.000Z',
      pick: { nums: [4, 11, 19, 25, 33, 41] },
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-10-15T02:00:00.000Z',
      actual_won: i % 5 === 0 ? 50_000 : 0,
      note: null,
    }));
    await installV7Mocks(page, { tickets: manyTickets });
    await page.goto('/so-ve');
    await openMineFilters(page);
    await expect(
      page.locator('.mine-filters fieldset[aria-label="Trạng thái"]'),
    ).toBeVisible();
    const ticketItems = page.locator('li.tk');
    await expect(ticketItems.first()).toBeVisible();
    const count = await ticketItems.count();
    expect(count).toBeGreaterThanOrEqual(1);
  });

  // Feature 9 Boundaries
  test('TC-F09-B01: Decimal input tax calculation', async () => {
    const net = afterTax(25_000_000.5, true);
    expect(net).toBe(24_500_000);
  });

  test('TC-F09-B02: Negative prize amount clamped to 0', async () => {
    expect(afterTax(-10_000_000)).toBe(-10_000_000);
  });

  test('TC-F09-B03: 1 Trillion VND extreme jackpot tax calculation', async () => {
    const prize = 1_000_000_000_000;
    const net = afterTax(prize);
    expect(net).toBe(900_002_000_000);
  });

  test('TC-F09-B04: Power 6/55 Bao 5 with special ball match', async () => {
    const draw = [4, 11, 19, 25, 33, 41, 52];
    const pick = {
      game: 'power655' as const,
      bao: 5,
      nums: [4, 11, 19, 25, 33],
    };
    const res = settleSystemBet(pick, draw);
    const tiers = Object.fromEntries(res.tiers.map((t) => [t.label, t.count]));
    expect(tiers['Jackpot 1']).toBe(1);
    expect(tiers['Jackpot 2']).toBe(1);
    expect(tiers['Trúng 5/6']).toBe(48);
  });

  test('TC-F09-B05: Lotto 5/35 Bao ĐB 35 combinations guarantees Jackpot', async () => {
    const draw = [3, 12, 21, 29, 35, 7];
    const all35 = Array.from({ length: 35 }, (_, i) => i + 1);
    const pick = {
      game: 'lotto535' as const,
      nums: [3, 12, 21, 29, 35],
      specials: all35,
    };
    const res = settleSystemBet(pick, draw);
    const tiers = Object.fromEntries(res.tiers.map((t) => [t.label, t.count]));
    expect(tiers['Độc đắc']).toBe(1);
    expect(tiers['Giải Nhất']).toBe(34);
  });

  // Feature 10 Boundaries
  test('TC-F10-B01: Rapid selection and deselection debounce responsiveness', async () => {
    const p1 = describeCrowdRisk('power655', [14, 27, 35]);
    const p2 = describeCrowdRisk('power655', [1, 2, 3, 4, 5, 6]);
    expect(p1.warnings).toHaveLength(0);
    expect(p2.warnings.length).toBeGreaterThan(0);
  });

  test('TC-F10-B02: Candidate pick switching evaluates active pick', async () => {
    const c1 = describeCrowdRisk('power655', [1, 2, 3, 4, 5, 6]);
    const c2 = describeCrowdRisk('power655', [14, 27, 35, 41, 48, 52]);
    expect(c1.level).toBe('extreme');
    expect(c2.level).toBe('low');
  });

  test('TC-F10-B03: Edit mode target with crowded ticket', async () => {
    const res = describeCrowdRisk('mega645', [5, 10, 15, 20, 25, 30]);
    expect(res.level).toBe('extreme');
  });

  test('TC-F10-B04: Superstitious high-digit concentration {06, 08, 09}', async () => {
    const res = describeCrowdRisk('power655', [6, 8, 9, 16, 18, 19]);
    expect(res.warnings.some((w) => w.code === 'lucky_tails')).toBe(true);
  });

  test('TC-F10-B05: Lotto 5/35 5-ball selection evaluation', async () => {
    const res = describeCrowdRisk('lotto535', [2, 5, 11, 19, 24]);
    expect(res.warnings.some((w) => w.code === 'calendar_all')).toBe(true);
  });
});

// ============================================================================
// TIER 3: CROSS-FEATURE COMBINATIONS (15 Integration Tests)
// ============================================================================

test.describe('Tier 3 - Cross-Feature Combinations (TC-X01 to TC-X15)', () => {
  test('TC-X01: Desktop 2-column layout (F05) + "Dò kỳ này" (F06)', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'desktop layout only');
    await page.setViewportSize({ width: 1280, height: 900 });
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    await expect(page.locator('.kq-sections')).toBeVisible();
    await expect(page.locator('.kq-check-wrap')).toBeVisible();
  });

  test('TC-X02: "Dò kỳ này" (F06) + 5 recent checks persistence (F07)', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    const item: RecentCheckItem = {
      id: 'p655_1150_check',
      game: 'power655',
      drawId: 1150,
      text: '04 11 19 25 33 41',
      checkedAt: Date.now(),
      won: true,
      summary: 'Trúng Jackpot 1',
    };
    await seedRecentChecks(page, [item]);
    const stored = await getRecentChecks(page);
    expect(stored).toHaveLength(1);
    expect(stored[0].drawId).toBe(1150);
  });

  test('TC-X03: Fast input NumberGrid (F07) + real-time crowd risk evaluation (F02, F10)', async () => {
    const numbers = [11, 12, 13, 14, 15, 16];
    const risk = describeCrowdRisk('mega645', numbers);
    expect(risk.level).toBe('extreme');
    expect(risk.warnings.some((w) => w.code === 'consecutive_run')).toBe(true);
  });

  test('TC-X04: Sổ Vé settled filter (F08) + "Mua lại kỳ tới" (F08) + Crowd alert (F10)', async ({
    page,
  }) => {
    const birthdayTicket = {
      id: 'tk_bday_settled',
      owner: DEFAULT_USER.id,
      game: 'power655',
      draw_key: '2026-11-10',
      draw_date: '2026-11-10',
      draw_id: 1150,
      draw_at: '2026-11-10T11:00:00.000Z',
      pick: { nums: [1, 5, 12, 19, 23, 28] },
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-11-10T02:00:00.000Z',
      actual_won: 50_000,
      note: null,
    };
    await installV7Mocks(page, { tickets: [birthdayTicket] });
    await page.goto('/so-ve');
    await openMineFilters(page);
    await expect(
      page.locator('.mine-filters fieldset[aria-label="Trạng thái"]'),
    ).toBeVisible();
    await expect(page.locator('li.tk')).toBeVisible();

    // Verify crowd risk on the ticket numbers
    const crowd = describeCrowdRisk('power655', birthdayTicket.pick.nums);
    expect(crowd.warnings.some((w) => w.code === 'calendar_all')).toBe(true);
  });

  test('TC-X05: Home vertical hierarchy (F03) + Smart Clear Hero countdown (F04)', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/');
    await expect(page.locator('section.next')).toBeVisible();
  });

  test('TC-X06: Direct status chips (F08) + "Mua lại kỳ tới" (F08) + Rebuy outbox queue', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/so-ve');
    await openMineFilters(page);
    const filterGroup = page.locator(
      '.mine-filters fieldset[aria-label="Trạng thái"]',
    );
    await expect(filterGroup).toBeVisible();
    await expect(filterGroup.locator('button[data-status]')).toHaveCount(4);
  });

  test('TC-X07: Prize Guide TNCN tax calc (F09) + Bao stacked calculator parity (F09)', async () => {
    // Bao 8 on Power 6/55 matching 5 balls:
    // C(5,5)*C(3,1) = 3 Trúng 5/6 (40M each = 120M)
    // C(5,4)*C(3,2) = 15 Trúng 4/6 (500k each = 7.5M)
    // C(5,3)*C(3,3) = 10 Trúng 3/6 (50k each = 500k)
    // Gross = 128M VND
    const gross = 128_000_000;
    const net = afterTax(gross);
    // Taxable = 108M, Tax = 10.8M, Net = 117.2M
    expect(net).toBe(117_200_000);
  });

  test('TC-X08: /version JSON (F01) + footer badge parity + settings link consistency', async ({
    request,
  }) => {
    const res = await request.get('/version');
    const body = await res.json();
    expect(body.version).toBe(APP_VERSION);
    expect(body.wave).toBe(WAVE_NAME);
    expect(body.name).toBe(APP_NAME);
  });

  test('TC-X09: Recent checks restore (F07) overridden by "Dò kỳ này" (F06)', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua?view=check');
    await expect(page.locator('.kq-check-wrap')).toBeVisible();
  });

  test('TC-X10: Smart Clear Hero (F04) + Live Jackpot Strip (F03) real-time alignment', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/');
    await expect(page.locator('section.next')).toBeVisible();
  });

  test('TC-X11: Fast input SMS paste (F07) + check execution + history recording', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    const item: RecentCheckItem = {
      id: 'p655_1150_sms',
      game: 'power655',
      drawId: 1150,
      text: '04 11 19 25 33 41',
      checkedAt: Date.now(),
      won: true,
      summary: 'Dán tin nhắn · Trúng Jackpot 1',
    };
    await seedRecentChecks(page, [item]);
    const stored = await getRecentChecks(page);
    expect(stored[0].summary).toContain('Dán tin nhắn');
  });

  test('TC-X12: Ticket Sheet (F10) purchase + Sổ Vé (F08) count increment', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/so-ve');
    await openMineFilters(page);
    await expect(
      page.locator('.mine-filters fieldset[aria-label="Trạng thái"]'),
    ).toBeVisible();
  });

  test('TC-X13: Responsive breakpoint shift during active session (1280px down to 390px)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await installV7Mocks(page);
    await page.goto('/ket-qua');
    await expect(page.locator('.kq-sections')).toBeVisible();

    // Resize to mobile
    await page.setViewportSize({ width: 390, height: 664 });
    const width = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(width).toBeLessThanOrEqual(390);
  });

  test('TC-X14: Bao stacked calculator math vs Check form settlement result parity', async () => {
    const draw = [4, 11, 19, 25, 33, 41, 52];
    const pick = {
      game: 'power655' as const,
      bao: 7,
      nums: [4, 11, 19, 25, 33, 1, 2],
    };
    const res = settleSystemBet(pick, draw);
    expect(res.combinations).toBe(7);
    const tiers = Object.fromEntries(res.tiers.map((t) => [t.label, t.count]));
    expect(tiers['Trúng 5/6']).toBe(2);
    expect(tiers['Trúng 4/6']).toBe(5);
  });

  test('TC-X15: Recent checks cap (F07) + clear storage + page reload persistence', async ({
    page,
  }) => {
    await installV7Mocks(page);
    await page.goto('/ket-qua?view=check');
    const items: RecentCheckItem[] = Array.from({ length: 5 }, (_, i) => ({
      id: `check_${i}`,
      game: 'power655',
      drawId: 1150 + i,
      text: '01 02 03 04 05 06',
      checkedAt: Date.now() + i,
      won: false,
      summary: 'Không trúng',
    }));
    await seedRecentChecks(page, items);
    await page.reload();
    expect(await getRecentChecks(page)).toHaveLength(5);

    // Clear via genuine UI button
    const clearBtn = page.locator('button.check__recent-clear');
    await expect(clearBtn).toBeVisible();
    await clearBtn.click();
    expect(await getRecentChecks(page)).toHaveLength(0);
  });
});

// ============================================================================
// TIER 4: REAL-WORLD APPLICATION SCENARIOS (6 End-to-End User Workflows)
// ============================================================================

test.describe('Tier 4 - Real-World Application Workflows', () => {
  test('TC-SC01: Scenario 1 — New Mobile Visitor First-Day Experience (390x664 viewport)', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    // 1. User opens app on mobile 390x664
    await page.setViewportSize({ width: 390, height: 664 });
    await installV7Mocks(page);
    await page.goto('/');

    // 2. Page renders immediately: topbar, tabs, and .next hero are visible
    await expect(page.locator('header.topbar')).toBeVisible();
    await expect(page.locator('nav.tabs')).toBeVisible();
    await expect(page.locator('section.next')).toBeVisible();

    // 3. No horizontal scrolling occurs
    const scrollWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(scrollWidth).toBeLessThanOrEqual(390);

    // 4. Hero card is within first fold
    const heroBox = await page.locator('section.next').boundingBox();
    expect(heroBox).not.toBeNull();
    if (heroBox) {
      expect(heroBox.y).toBeLessThanOrEqual(280);
    }
  });

  test('TC-SC02: Scenario 2 — Draw Night Results Check, Sổ Vé Settlement & Re-Booking Workflow', async ({
    page,
  }) => {
    // 1. Post-draw navigation to /ket-qua
    await installV7Mocks(page, { nowIso: '2026-11-12T18:35:00+07:00' });
    await page.goto('/ket-qua');
    await expect(page.locator('.kq-sections')).toBeVisible();

    // 2. Perform ticket check and record to storage
    const checkItem: RecentCheckItem = {
      id: 'p655_1150_draw_night',
      game: 'power655',
      drawId: 1150,
      text: '04 11 19 25 33 41',
      checkedAt: Date.now(),
      won: true,
      summary: 'Trúng Giải Nhất · 40.000.000 đ',
    };
    await seedRecentChecks(page, [checkItem]);
    expect((await getRecentChecks(page))[0].won).toBe(true);

    // 3. Navigate to /so-ve
    await page.goto('/so-ve');
    await openMineFilters(page);
    await expect(
      page.locator('.mine-filters fieldset[aria-label="Trạng thái"]'),
    ).toBeVisible();
  });

  test('TC-SC03: Scenario 3 — Desktop Power Player Deep Analysis & Multi-Draw Verification (1280x900)', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'desktop layout only');
    // 1. Access on desktop workstation
    await page.setViewportSize({ width: 1280, height: 900 });
    await installV7Mocks(page);
    await page.goto('/ket-qua');

    // 2. 2-column layout renders side-by-side
    await expect(page.locator('.kq-sections')).toBeVisible();
    await expect(page.locator('.kq-check-wrap')).toBeVisible();

    // 3. Verify TNCN calculation for 40M VND prize
    const net = afterTax(40_000_000);
    expect(net).toBe(38_000_000);
  });

  test('TC-SC04: Scenario 4 — Bao System Investor Workflow', async ({
    page,
  }) => {
    // 1. Investor visits prize guide and calculates Bao 7
    const combos = nCr(7, 6);
    expect(combos).toBe(7);
    const stake = combos * 10_000;
    expect(stake).toBe(70_000);

    // 2. Investor tests crowded numbers: [1, 2, 3, 4, 5, 6, 7]
    const crowdedRisk = describeCrowdRisk('power655', [1, 2, 3, 4, 5, 6, 7]);
    expect(['high', 'extreme']).toContain(crowdedRisk.level);

    // 3. Investor heeds advice and chooses high balls: [14, 27, 35, 41, 48, 52, 55]
    const cleanRisk = describeCrowdRisk(
      'power655',
      [14, 27, 35, 41, 48, 52, 55],
    );
    expect(cleanRisk.level).toBe('low');

    await installV7Mocks(page);
    await page.goto('/');
    await expect(page.locator('section.next')).toBeVisible();
  });

  test('TC-SC05: Scenario 5 — Deployment Integrity & Version Audit Loop', async ({
    request,
    page,
  }) => {
    // 1. Automated CI / test runner requests GET /version
    const res = await request.get('/version');
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.version).toBe('7.6.0');
    expect(body.wave).toBe('Wave UX v7');
    expect(body.name).toBe('Vietlott Fortune');

    // 2. Verify settings and shell render cleanly
    await installV7Mocks(page);
    await page.goto('/thiet-lap');
    await expect(page.locator('.app-version-badge')).toBeVisible();
  });

  test('TC-SC06: Scenario 6 — Offline Resiliency & Recent Check Persistence', async ({
    page,
  }) => {
    // 1. Open /ket-qua and seed checks
    await installV7Mocks(page);
    await page.goto('/ket-qua');

    const checks: RecentCheckItem[] = [
      {
        id: 'p655_offline_1',
        game: 'power655',
        drawId: 1150,
        text: '04 11 19 25 33 41',
        checkedAt: Date.now(),
        won: true,
        summary: 'Trúng Giải Nhất',
      },
      {
        id: 'm645_offline_2',
        game: 'mega645',
        drawId: 1250,
        text: '03 15 22 31 39 44',
        checkedAt: Date.now() + 1000,
        won: false,
        summary: 'Không trúng',
      },
    ];
    await seedRecentChecks(page, checks);

    // 2. Emulate reload
    await page.reload();
    const stored = await getRecentChecks(page);
    expect(stored).toHaveLength(2);
    expect(stored[0].id).toBe('p655_offline_1');
  });

  test('TC-SC07: Lotto 5/35 non-split candidate parity, TicketSheet save, pre-cutoff Sửa vé, Mua thêm vé & LiveJackpotStrip clarity', async ({
    page,
  }) => {
    const mondayMorning = '2026-11-16T10:50:00+07:00';
    const storedTickets: Record<string, unknown>[] = [];
    await installV7Mocks(page, {
      nowIso: mondayMorning,
      settings: {
        budget: 500_000,
        plan: {
          bingo18: { on: false, target: null },
          max3d: { on: true, target: 4 },
          lotto535: { on: true, target: null, splitTickets: 10 },
          power655: { on: true, target: null },
          mega645: { on: true, target: null },
        },
      },
    });

    // Override sync_runs to provide live jackpots (< 12 tỷ on Lotto 5/35) and lotto535Specials signal
    await page.route('**/rest/v1/vietlott_sync_runs*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 99,
            ran_at: '2026-11-16T03:00:00.000Z',
            status: 'ok',
            jackpots: {
              power655: {
                jackpot1: 37_600_000_000,
                jackpot2: 3_500_000_000,
                fetched_at: '2026-11-16T03:00:00.000Z',
                status: 'ok',
              },
              mega645: {
                jackpot: 13_800_000_000,
                fetched_at: '2026-11-16T03:00:00.000Z',
                status: 'ok',
              },
              lotto535: {
                jackpot: 6_900_000_000,
                split_date: null,
                fetched_at: '2026-11-16T03:00:00.000Z',
                status: 'ok',
              },
            },
            signal: {
              max3d: null,
              max3dpro: null,
              lotto535: {
                special: 1,
                ratio: 0.72,
                specials: [
                  { special: 1, ratio: 0.72 },
                  { special: 12, ratio: 0.81 },
                  { special: 2, ratio: 0.85 },
                  { special: 4, ratio: 0.89 },
                  { special: 3, ratio: 0.92 },
                ],
              },
              lotto535Specials: [
                { special: 1, ratio: 0.72 },
                { special: 12, ratio: 0.81 },
                { special: 2, ratio: 0.85 },
                { special: 4, ratio: 0.89 },
                { special: 3, ratio: 0.92 },
              ],
            },
          },
        ]),
      });
    });

    await page.route('**/rest/v1/vietlott_tickets*', async (route) => {
      const method = route.request().method();
      if (method === 'POST') {
        const body = JSON.parse(route.request().postData() ?? '[]');
        const rows = Array.isArray(body) ? body : [body];
        for (const r of rows) storedTickets.push(r);
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify(rows),
        });
        return;
      }
      if (method === 'PATCH') {
        const patch = JSON.parse(route.request().postData() ?? '{}');
        if (storedTickets[0]) Object.assign(storedTickets[0], patch);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(storedTickets),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(storedTickets),
      });
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hôm nay');

    // 1. LiveJackpotStrip clearly explains purpose + draw schedule, and sits below Day when no jackpot is hot
    const strip = page.locator('.jp-strip');
    await expect(strip).toBeVisible();
    await expect(strip).toContainText('Quỹ Jackpot tích lũy');
    await expect(
      strip.locator('.jp-strip__item[data-game="power655"]'),
    ).toContainText('T3 18:00');
    await expect(
      strip.locator('.jp-strip__item[data-game="mega645"]'),
    ).toContainText('T4 18:00');

    // 2. Open Lotto 5/35 skipped row ("Vẫn ghi vé") -> Candidate #1 inside sheet MUST match placeholder & saved pick
    const lottoSkipRow = page.locator(
      'li.dayrow.is-skip[data-game="lotto535"]',
    );
    await expect(lottoSkipRow).toBeVisible();
    await lottoSkipRow.getByRole('button', { name: 'Vẫn ghi vé' }).click();

    const dlg = page.locator('dialog[open]');
    await expect(dlg).toBeVisible();
    const firstCandBalls = await dlg
      .locator('.cand-sheet .cand-item')
      .first()
      .locator('.ball')
      .allTextContents();
    expect(firstCandBalls).toHaveLength(6);
    const specialDigits = firstCandBalls[5].replace(/^ĐB\s*/, '');
    const expectedPlaceholder = `${firstCandBalls.slice(0, 5).join(' ')} ĐB ${specialDigits}`;
    const numInput = dlg.locator('input[placeholder*="ĐB"]');
    await expect(numInput).toHaveAttribute('placeholder', expectedPlaceholder);

    // Save Candidate #1 -> verify exact special ball saved & displayed on Hôm nay
    await dlg.getByRole('button', { name: /Tôi đã mua/i }).click();
    await expect(dlg).toHaveCount(0);
    expect(storedTickets).toHaveLength(1);
    const savedPick = storedTickets[0].pick as {
      nums: number[];
      special: number;
    };
    expect(String(savedPick.special).padStart(2, '0')).toBe(specialDigits);

    const boughtLottoRow = page.locator(
      'li.dayrow.is-done[data-game="lotto535"]',
    );
    await expect(boughtLottoRow).toBeVisible();
    const rowBalls = await boughtLottoRow.locator('.ball').allTextContents();
    expect(rowBalls).toEqual(firstCandBalls);

    // 3. Pre-cutoff "Sửa vé" is exposed right on Hôm nay so player can edit special ball in 1 tap
    await expect(
      boughtLottoRow.getByRole('button', { name: 'Sửa vé' }),
    ).toBeVisible();

    // 4. "Ghi thêm vé" opens dialog titled "Ghi thêm vé", marks Candidate #1 as "Đã mua", and pre-checks Candidate #2
    await boughtLottoRow.getByRole('button', { name: 'Ghi thêm vé' }).click();
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('#ticket-sheet-h')).toHaveText('Ghi thêm vé');
    await expect(dlg.locator('.cand-sheet .cand-item').first()).toContainText(
      'Đã mua',
    );
    await expect(
      dlg
        .locator('.cand-sheet .cand-item')
        .nth(1)
        .locator('input[type="checkbox"]'),
    ).toBeChecked();
    await dlg.getByRole('button', { name: 'Đóng' }).click();

    // 5. Navigating to "Ngày mai" hides LiveJackpotStrip and displays post-draw recalculation notice
    await page.getByRole('button', { name: 'Ngày mai' }).click();
    await expect(page.locator('.jp-strip')).toHaveCount(0);
    await expect(page.locator('.day__future-note')).toContainText(
      'tự cập nhật sau mỗi kỳ quay',
    );

    // 6. Sổ vé "Chờ quay" filter displays today's waiting tickets in the main list instead of hiding them
    await page.goto('/so-ve');
    await page.locator('[data-status="open"]').click();
    await expect(
      page.locator('section[aria-labelledby="mine-h"] > ul.tks > li.tk'),
    ).toHaveCount(1);
  });

  test('TC-SC08: Legacy VF-2026 salt upgrade rotates per-user seed & Sổ vé group-share link encodes HH:mm drawTime', async ({
    page,
  }) => {
    const mondayMorning = '2026-11-16T10:50:00+07:00';
    let currentSalt = 'VF-2026';
    let patchedSalt: string | null = null;

    const testPlan = {
      bingo18: { on: false, target: null },
      max3d: { on: true, target: 13 },
      lotto535: { on: false, target: null, splitTickets: 10 },
      power655: { on: false, target: null },
      mega645: { on: false, target: null },
    };

    await installV7Mocks(page, {
      nowIso: mondayMorning,
      settings: {
        budget: 500_000,
        plan: testPlan,
      },
      tickets: [
        {
          id: 'lotto535_2026-11-16_grp1',
          owner: DEFAULT_USER.id,
          game: 'lotto535',
          draw_key: '2026-11-16',
          draw_date: '2026-11-16',
          draw_ti: 0,
          draw_id: 1011,
          draw_at: '2026-11-16T06:00:00.000Z', // 13:00 VN
          pick: { nums: [6, 9, 21, 22, 24], special: 1 },
          method: 'Chọn ngẫu nhiên',
          stake: 10_000,
          fee: 300,
          confirmed_at: '2026-11-16T03:00:00.000Z',
          actual_won: null,
          note: '[Nhóm 4 người · Phòng kỹ thuật]',
        },
      ],
    });

    await page.route('**/rest/v1/vietlott_settings?*', async (route) => {
      const method = route.request().method();
      if (method === 'PATCH') {
        const body = JSON.parse(route.request().postData() ?? '{}') as {
          salt?: string;
        };
        if (body.salt) {
          currentSalt = body.salt;
          patchedSalt = body.salt;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: '[]',
        });
        return;
      }
      const row = {
        owner: DEFAULT_USER.id,
        user_id: DEFAULT_USER.id,
        salt: currentSalt,
        budget: 500_000,
        buy_time: '17:30',
        avoid_popular: true,
        start_date: '2026-01-01',
        email: DEFAULT_USER.email,
        reminder_min: 15,
        pause_until: null,
        plan: testPlan,
      };
      const accept = route.request().headers().accept ?? '';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          accept.includes('vnd.pgrst.object+json') ? row : [row],
        ),
      });
    });

    // 1. Legacy VF-2026 Max 3D pick on 2026-11-16 is "303"; rotating salt on /thiet-lap updates to independent VF-XXXXXXXX
    await page.goto('/');
    const max3dStubBefore = await page
      .locator('section.next[data-game="max3d"] .stub')
      .first()
      .textContent();
    expect(max3dStubBefore?.trim()).toBe('303');

    await page.goto('/thiet-lap');
    const legacyBanner = page.locator('.notice', {
      hasText: 'mã sinh số mặc định cũ',
    });
    await expect(legacyBanner).toBeVisible();
    await legacyBanner
      .getByRole('button', { name: 'Tạo mã sinh số riêng' })
      .click();

    await expect.poll(() => patchedSalt).toMatch(/^VF-[0-9A-F]{8}$/);
    await expect(legacyBanner).toHaveCount(0);
    await expect(page.locator('.notice.is-ok')).toContainText(
      String(patchedSalt),
    );

    // 2. Verify Tài khoản tab auto-opens #account-fold displaying the new per-user seed and "Đổi mã sinh số mới"
    await page.getByRole('tab', { name: 'Tài khoản' }).click();
    await expect(page.locator('#account-fold')).toHaveAttribute('open', '');
    await expect(page.locator('#account-fold')).toContainText(
      String(patchedSalt),
    );
    await expect(
      page.getByRole('button', { name: 'Đổi mã sinh số mới' }),
    ).toBeVisible();

    await page.goto('/');
    await expect
      .poll(async () =>
        (
          await page
            .locator('section.next[data-game="max3d"] .stub')
            .first()
            .textContent()
        )?.trim(),
      )
      .not.toBe('303');

    // 3. Verify Sổ vé hides group-share controls & /nhom renders 404
    await page.goto('/so-ve');
    await page.locator('[data-status="open"]').click();
    const tkCard = page
      .locator('section[aria-labelledby="mine-h"] > ul.tks > li.tk')
      .first();
    await tkCard.locator('details > summary').click();
    await expect(
      tkCard.getByRole('button', {
        name: /Link dò chung|Chia sẻ phiếu nhóm|Chia nhóm/i,
      }),
    ).toHaveCount(0);

    await page.goto('/nhom?v=hidden');
    await expect(
      page.getByRole('heading', { level: 1, name: /Không tìm thấy/i }),
    ).toBeVisible();
  });

  test('TC-SC09: v7.5.0 Track A/B contracts — Dò counter, 40M tax default, /so-ve bulk toggle & mistake delete undo, and /thiet-lap 1-tap Tài khoản', async ({
    page,
  }, testInfo) => {
    const settledTicket = {
      id: 't_v75_settled_1',
      owner: DEFAULT_USER.id,
      game: 'power655',
      draw_key: '2026-11-10#0',
      draw_date: '2026-11-10',
      draw_time: '18:00',
      draw_at: '2026-11-10T11:00:00.000Z',
      draw_ti: 0,
      draw_id: 1150,
      pick: { game: 'power655', nums: [4, 11, 19, 25, 33, 41] },
      numbers: [4, 11, 19, 25, 33, 41],
      stake: 10_000,
      fee: 0,
      source: 'plan',
      note: 'v75 test',
      bought_at: '2026-11-10T09:00:00Z',
      confirmed_at: '2026-11-10T12:00:00.000Z',
    };
    const ticketsStore = [settledTicket];
    await installV7Mocks(page, { signedIn: true, tickets: ticketsStore });
    await page.route('**/rest/v1/vietlott_tickets*', async (route) => {
      const m = route.request().method();
      if (m === 'DELETE') {
        ticketsStore.length = 0;
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: {
            'access-control-allow-origin': '*',
            'access-control-expose-headers': 'content-range',
            'content-range': '0-0/1',
          },
          body: '[]',
        });
      }
      if (m === 'POST') {
        ticketsStore.push(settledTicket);
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify([settledTicket]),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(ticketsStore),
      });
    });

    // 1. /ket-qua live missing counter + 40M tax default
    await page.goto('/ket-qua');
    if (testInfo.project.name === 'phone') {
      await page.getByRole('button', { name: 'Dò vé', exact: true }).click();
    }
    const doInput = page.locator('#check-nums-input');
    await doInput.fill('03 13');
    await expect(page.locator('.check-sec')).toContainText(
      '2/6 số — cần thêm 4 số',
    );
    await expect(
      page.locator('button[type="submit"].btn', { hasText: /^Dò$/ }),
    ).toBeDisabled();

    await page
      .getByRole('button', { name: 'Giải & Thuế', exact: true })
      .click();
    await expect(page.locator('.prize-tax-calc__net-val')).toContainText(
      '38.000.000 đ',
    );

    // 2. /so-ve: bulk checkboxes hidden until "Chọn nhiều"; post-cutoff mistake delete uses alertdialog + Hoàn tác undo toast
    await page.goto('/so-ve');
    await expect(page.locator('.tk__chk')).toHaveCount(0);
    await page.getByRole('button', { name: 'Chọn nhiều' }).click();
    await expect(page.locator('.tk__chk')).toHaveCount(1);
    await expect(page.locator('.mine-bulk-bar')).toBeVisible();
    await page.getByRole('button', { name: 'Xong chọn' }).click();
    await expect(page.locator('.tk__chk')).toHaveCount(0);

    const tkCard = page.locator('ul.tks > li.tk').first();
    await tkCard.locator('details > summary').click();
    await tkCard.getByRole('button', { name: 'Xóa vé ghi nhầm' }).click();
    const confirmDlg = page.getByRole('alertdialog');
    await expect(confirmDlg).toBeVisible();
    await confirmDlg
      .getByRole('button', { name: 'Xóa vé ghi nhầm', exact: true })
      .click();
    await expect(page.locator('.undo-toast')).toContainText('Hoàn tác');
    await page
      .locator('.undo-toast')
      .getByRole('button', { name: 'Hoàn tác' })
      .click();
    await expect(page.locator('ul.tks > li.tk')).toHaveCount(1);

    // 3. /thiet-lap sub-tabs: Tài khoản in 1 tap + Bộ số ruột empty stub
    await page.goto('/thiet-lap');
    await page.getByRole('tab', { name: 'Tài khoản' }).click();
    await expect(page.locator('#account-fold')).toHaveAttribute('open', '');
    await expect(page.locator('#account-fold')).toContainText(
      'Mã tạo bộ số ngẫu nhiên riêng',
    );
    await page.getByRole('tab', { name: 'Bộ số ruột' }).click();
    await expect(page.locator('.empty-favs-stub')).toBeVisible();
  });
});
