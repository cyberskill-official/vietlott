// Regression tests for the 2026-11-14 mobile audit fixes (design/audits): F-01, F-03 … F-08, D-01, D-02.
// F-02 (offline reload of /so-ve) lives in roadmap_features.spec.ts as TC-F12-02.
// Every Supabase call is mocked, so the results do not depend on live data.
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const USER = {
  id: 'usr_mobile_audit',
  email: 'audit@vietlott.test',
  aud: 'authenticated',
  role: 'authenticated',
  created_at: '2026-11-01T00:00:00Z',
  app_metadata: { provider: 'email' },
  user_metadata: { app: 'vietlott' },
};

type Plan = Record<
  string,
  { on: boolean; target: number | null; splitTickets?: number }
>;

const FULL_PLAN: Plan = {
  bingo18: { on: true, target: 30 },
  max3d: { on: true, target: 12 },
  max3dplus: { on: false, target: null },
  max3dpro: { on: true, target: 12 },
  lotto535: { on: true, target: 0, splitTickets: 30 },
  mega645: { on: true, target: 12 },
  power655: { on: true, target: 12 },
};
const onlyGame = (game: string): Plan =>
  Object.fromEntries(
    Object.keys(FULL_PLAN).map((g) => [
      g,
      g === game ? { on: true, target: 12 } : { on: false, target: null },
    ]),
  );
/** Power 6/55 only: draws on Tue/Thu/Sat at 18:00, so on Thursday 2026-11-12 there is exactly one slot today. */
const POWER_ONLY = onlyGame('power655');
/** Mega 6/45 only: draws on Wed/Fri/Sun, so on Thursday 2026-11-12 every planned slot is on a later day. */
const MEGA_ONLY = onlyGame('mega645');

interface Ticket {
  id: string;
  game: string;
  draw_key: string;
  draw_date: string;
  draw_id: number;
  draw_at: string;
  pick: { nums: number[]; special?: number };
  note?: string;
  actual_won?: number | null;
}

interface Fav {
  id: string;
  game: string;
  label: string;
  pick: { nums: number[] };
}

interface Opts {
  signedIn?: boolean;
  nowIso?: string;
  plan?: Plan;
  pauseUntil?: string | null;
  tickets?: Ticket[];
  favorites?: Fav[];
  /** Called with the URL of every Supabase REST request (to count duplicate loads). */
  onRest?: (url: string) => void;
  /** Seconds until the stored access token expires (default one day). */
  expiresIn?: number;
  /** Called on every token refresh request. */
  onRefresh?: () => void;
}

const powerTicket = (
  id: string,
  drawKey: string,
  nums: number[],
  extra: Partial<Ticket> = {},
): Ticket => ({
  id,
  game: 'power655',
  draw_key: drawKey,
  draw_date: '2026-11-12',
  draw_id: 1424,
  draw_at: '2026-11-12T11:00:00.000Z',
  pick: { nums },
  ...extra,
});

const DRAWS: Record<string, Record<string, unknown>[]> = {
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
};

async function installMocks(page: Page, opts: Opts = {}) {
  const signedIn = opts.signedIn ?? true;
  const nowIso = opts.nowIso ?? '2026-11-12T10:00:00+07:00';
  const freshIso = new Date(Date.parse(nowIso) - 10 * 60_000).toISOString();
  const plan = opts.plan ?? FULL_PLAN;
  await page.clock.install({ time: new Date(nowIso) });
  if (signedIn) {
    await page.addInitScript(
      ({ user, expiresIn }) => {
        const payload = JSON.stringify({
          access_token: 'fake.access.token',
          refresh_token: 'fake.refresh.token',
          token_type: 'bearer',
          expires_in: expiresIn,
          expires_at: Math.floor(Date.now() / 1000) + expiresIn,
          user,
        });
        window.localStorage.setItem('sb-localhost-auth-token', payload);
        window.localStorage.setItem(
          'sb-lvnzcwjxreamelewdwql-auth-token',
          payload,
        );
      },
      { user: USER, expiresIn: opts.expiresIn ?? 86400 },
    );
    await page.route(
      (u) => u.pathname.endsWith('/auth/v1/token'),
      (route) => {
        opts.onRefresh?.();
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            access_token: 'fake.access.token.2',
            refresh_token: 'fake.refresh.token.2',
            token_type: 'bearer',
            expires_in: 86400,
            expires_at: Math.floor(Date.parse(nowIso) / 1000) + 86400,
            user: USER,
          }),
        });
      },
    );
    await page.route('**/auth/v1/user*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(USER),
      }),
    );
  }
  const tickets = (opts.tickets ?? []).map((t) => ({
    owner: USER.id,
    draw_ti: 0,
    method: 'Chọn sẵn theo kỳ',
    stake: 10_000,
    fee: 0,
    confirmed_at: '2026-11-12T02:00:00.000Z',
    actual_won: null,
    note: '',
    ...t,
  }));
  const settings = {
    owner: USER.id,
    email: USER.email,
    salt: 'VF-MOBILE-AUDIT',
    budget: 1_500_000,
    buy_time: '17:30',
    avoid_popular: true,
    start_date: '2026-11-01',
    reminder_min: 15,
    pause_until: opts.pauseUntil ?? null,
    fee_pct: 3,
    plan,
  };
  const json = (body: unknown) => ({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
  await page.route('**/rest/v1/**', (route) => {
    const req = route.request();
    const url = req.url();
    opts.onRest?.(url);
    const single = (req.headers().accept ?? '').includes(
      'application/vnd.pgrst.object+json',
    );
    if (url.includes('vietlott_settings_history'))
      return route.fulfill(
        json([
          {
            effective_from: '2026-11-01',
            settings: {
              budget: 1_500_000,
              feePct: 3,
              buyTime: '17:30',
              avoidPopular: true,
              plan,
            },
          },
        ]),
      );
    if (url.includes('vietlott_settings'))
      return route.fulfill(json(single ? settings : [settings]));
    if (url.includes('vietlott_profiles')) {
      const prof = { nickname: 'AuditUser', share_wins: false };
      return route.fulfill(json(single ? prof : [prof]));
    }
    if (url.includes('vietlott_favorite_picks'))
      return route.fulfill(
        json(
          (opts.favorites ?? []).map((f) => ({
            ...f,
            created_at: '2026-11-01T00:00:00Z',
          })),
        ),
      );
    if (url.includes('vietlott_tickets'))
      return route.fulfill(
        req.method() === 'GET' ? json(tickets) : { status: 201, body: '[]' },
      );
    if (url.includes('vietlott_sync_runs')) {
      const row = {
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
            fetched_at: freshIso,
            sources: ['html:kqdt', 'html:xskt'],
            status: 'verified',
          },
        },
        signal: null,
        market: null,
        bingo: null,
        summary: { methods: null },
      };
      return route.fulfill(json(single ? row : [row]));
    }
    if (url.includes('vietlott_draws')) {
      const g = url.match(/game=eq\.([a-z0-9]+)/)?.[1];
      return route.fulfill(
        json(g ? (DRAWS[g] ?? []) : Object.values(DRAWS).flat()),
      );
    }
    return route.fulfill(json([]));
  });
}

const homTab = (page: Page) => page.locator('nav.tabs a[href="/"]');

test.describe('F-01: Hôm nay badge only counts slots still open today', () => {
  test('only future unbought slots: no badge and "Không còn vé nào cần mua lúc này"', async ({
    page,
  }) => {
    // No Mega draw on Thursday: the next unbought slot is Friday's or later (todayRows looks 45 days ahead).
    await installMocks(page, { plan: MEGA_ONLY });
    await page.goto('/');
    await expect(
      page.getByText('Không còn vé nào cần mua lúc này'),
    ).toBeVisible();
    await expect(homTab(page).locator('.tab-badge')).toHaveCount(0);
  });

  test("today's only slot already bought: no badge", async ({ page }) => {
    await installMocks(page, {
      plan: POWER_ONLY,
      tickets: [powerTicket('p_today', '2026-11-12', [3, 14, 23, 37, 43, 52])],
    });
    await page.goto('/');
    await expect(page.locator('.status.ok', { hasText: 'Đã mua' })).toHaveCount(
      1,
    );
    await expect(
      page.getByText('Không còn vé nào cần mua lúc này'),
    ).toBeVisible();
    await expect(homTab(page).locator('.tab-badge')).toHaveCount(0);
  });

  test('a break covering today: no badge', async ({ page }) => {
    await installMocks(page, { pauseUntil: '2026-11-20' });
    await page.goto('/');
    await expect(page.getByText(/Bạn đang tạm nghỉ đến ngày/)).toBeVisible();
    await expect(homTab(page).locator('.tab-badge')).toHaveCount(0);
  });

  test('an open unbought slot today: badge shows', async ({ page }) => {
    await installMocks(page, { plan: POWER_ONLY });
    await page.goto('/');
    await expect(
      page.locator('section.next[data-game="power655"]'),
    ).toBeVisible();
    await expect(homTab(page).locator('.tab-badge')).toHaveCount(1);
  });
});

test.describe('F-03: "hòa vốn" label is never clipped at 360×800', () => {
  test.use({ viewport: { width: 360, height: 800 } });
  for (const big of [false, true]) {
    test(`Thử chơi 1 năm, ${big ? 'AA (data-text="lg")' : 'normal text'}`, async ({
      page,
    }) => {
      if (big)
        await page.addInitScript(() =>
          window.localStorage.setItem('text', 'lg'),
        );
      await installMocks(page);
      await page.goto('/thiet-lap');
      if (big)
        await expect(page.locator('html')).toHaveAttribute('data-text', 'lg');
      const sim = page.locator('details.sim').first();
      await sim.locator('> summary').scrollIntoViewIfNeeded();
      await sim.locator('> summary').click();
      const label = sim.locator('.sim__even small');
      await expect(label).toBeVisible({ timeout: 15_000 });
      await label.scrollIntoViewIfNeeded();
      const bar = await sim.locator('.sim__bar').boundingBox();
      const small = await label.boundingBox();
      const box = await sim.boundingBox();
      expect(bar && small && box).toBeTruthy();
      if (!bar || !small || !box) return;
      expect(small.x).toBeGreaterThanOrEqual(bar.x - 0.5);
      expect(small.x + small.width).toBeLessThanOrEqual(
        bar.x + bar.width + 0.5,
      );
      // and inside the clipping <details> itself
      expect(small.x).toBeGreaterThanOrEqual(box.x);
      expect(small.x + small.width).toBeLessThanOrEqual(box.x + box.width);
    });
  }
});

test.describe('F-04: several tickets for one draw read "vé i/N"', () => {
  test('three Power tickets for tonight show vé 1/3, 2/3, 3/3 top to bottom', async ({
    page,
  }) => {
    await installMocks(page, {
      plan: POWER_ONLY,
      tickets: [
        powerTicket('p3', '2026-11-12#3', [7, 17, 27, 37, 47, 55]),
        powerTicket('p1', '2026-11-12', [1, 11, 21, 31, 41, 51]),
        powerTicket('p2', '2026-11-12#2', [2, 12, 22, 32, 42, 52]),
      ],
    });
    await page.goto('/');
    const labels = page.locator('.status.ok', { hasText: /Đã mua/ });
    await expect(labels).toHaveCount(3);
    await expect(labels).toHaveText([
      /Đã mua · vé 1\/3/,
      /Đã mua · vé 2\/3/,
      /Đã mua · vé 3\/3/,
    ]);
    await expect(page.getByText('Đã mua 3 vé')).toHaveCount(0);
  });
});

test.describe('F-05: 44×44px touch targets', () => {
  test.describe('phone 360×800', () => {
    test.use({ viewport: { width: 360, height: 800 } });

    test('password eye toggle in the sign-in modal is at least 44×44', async ({
      page,
    }) => {
      await installMocks(page, { signedIn: false });
      await page.goto('/ket-qua');
      await page
        .getByRole('button', { name: 'Đăng nhập', exact: true })
        .first()
        .click();
      const toggle = page.locator('dialog[open] .pwd-toggle');
      await expect(toggle).toBeVisible();
      const b = await toggle.boundingBox();
      // sub-pixel tolerance only: on the 2.625-DPR phone the box can read 43.9999px
      expect(b?.width ?? 0).toBeGreaterThanOrEqual(44 - 0.01);
      expect(b?.height ?? 0).toBeGreaterThanOrEqual(44 - 0.01);
    });

    test('wrapped favorite-pick chips in Dò vé keep rows 44px apart', async ({
      page,
    }) => {
      await installMocks(page, {
        favorites: [1, 2, 3, 4].map((i) => ({
          id: `fav_${i}`,
          game: 'power655',
          label: `Số ruột nhà mình ${i}`,
          pick: { nums: [i, 10 + i, 20 + i, 30 + i, 40 + i, 50 + i] },
        })),
      });
      await page.goto('/ket-qua');
      const chips = page.locator(
        '#check-h ~ * .fav-picks .chips button, .fav-picks .chips button',
      );
      await expect(chips).toHaveCount(4);
      await chips.first().scrollIntoViewIfNeeded();
      const boxes = (
        await Promise.all((await chips.all()).map((c) => c.boundingBox()))
      ).filter((b): b is NonNullable<typeof b> => !!b);
      const centers = [
        ...new Set(boxes.map((b) => Math.round(b.y + b.height / 2))),
      ].sort((a, b) => a - b);
      expect(centers.length).toBeGreaterThan(1); // they really wrap at 360px
      for (let i = 1; i < centers.length; i++)
        expect(centers[i] - centers[i - 1]).toBeGreaterThanOrEqual(44);
    });
  });

  test.describe('touch tablet 800×900 (wider than 48rem, coarse pointer)', () => {
    test.use({
      viewport: { width: 800, height: 900 },
      hasTouch: true,
      isMobile: false,
    });

    test('.iconbtn and .chips button get a 44×44 hit area', async ({
      page,
    }) => {
      await installMocks(page);
      await page.goto('/ket-qua');
      expect(
        await page.evaluate(() => matchMedia('(pointer: coarse)').matches),
      ).toBe(true);
      for (const sel of ['.iconbtn', 'fieldset.chips button']) {
        const el = page.locator(sel).filter({ visible: true }).first();
        await expect(el).toBeVisible();
        const hit = await el.evaluate((node) => {
          const r = node.getBoundingClientRect();
          const a = getComputedStyle(node, '::after');
          const active = a.content !== 'none' && a.position === 'absolute';
          const minW = Number.parseFloat(a.minWidth) || 0;
          const minH = Number.parseFloat(a.minHeight) || 0;
          return {
            w: Math.max(r.width, active ? minW : 0),
            h: Math.max(r.height, active ? minH : 0),
          };
        });
        expect(hit.w, `${sel} hit width`).toBeGreaterThanOrEqual(44);
        expect(hit.h, `${sel} hit height`).toBeGreaterThanOrEqual(44);
      }
    });
  });
});

test.describe('F-06: sign-in modal and ticket sheet ARIA', () => {
  test('auth tabs move with ArrowRight, privacy link precedes the submit row, axe is clean', async ({
    page,
  }) => {
    await installMocks(page, { signedIn: false });
    await page.goto('/ket-qua');
    await page
      .getByRole('button', { name: 'Đăng nhập', exact: true })
      .first()
      .click();
    const dlg = page.locator('dialog[open]');
    const tabIn = dlg.getByRole('tab', { name: 'Đăng nhập' });
    const tabUp = dlg.getByRole('tab', { name: 'Tạo tài khoản' });
    await expect(tabIn).toHaveAttribute('aria-selected', 'true');
    await tabIn.focus();
    await page.keyboard.press('ArrowRight');
    await expect(tabUp).toBeFocused();
    await expect(tabUp).toHaveAttribute('aria-selected', 'true');
    await expect(tabIn).toHaveAttribute('aria-selected', 'false');
    await expect(dlg.getByRole('tabpanel')).toHaveAttribute(
      'aria-labelledby',
      'auth-tab-up',
    );
    const linkFirst = await dlg.evaluate((d) => {
      const a = d.querySelector('a[href="/chinh-sach-rieng-tu"]');
      const done = d.querySelector('.done');
      return (
        !!a &&
        !!done &&
        !!(a.compareDocumentPosition(done) & Node.DOCUMENT_POSITION_FOLLOWING)
      );
    });
    expect(linkFirst).toBe(true);
    const axe = await new AxeBuilder({ page })
      .include('dialog[open]')
      .analyze();
    expect(axe.violations).toEqual([]);
  });

  test('closed ticket sheet is labelled by aria-label; open one by its mounted heading', async ({
    page,
  }) => {
    await installMocks(page);
    await page.goto('/');
    const sheet = page.locator('dialog.ticket-sheet');
    await expect(sheet).toHaveCount(1);
    await expect(sheet).not.toHaveAttribute('aria-labelledby', /.*/);
    await expect(sheet).toHaveAttribute('aria-label', 'Ghi vé');
    await page
      .locator('.home-head')
      .getByRole('button', { name: 'Ghi vé' })
      .click();
    await expect(sheet).toHaveAttribute('open', '');
    await expect(sheet).toHaveAttribute('aria-labelledby', 'ticket-sheet-h');
    await expect(sheet.locator('h2#ticket-sheet-h')).toHaveCount(1);
    await expect(sheet).toHaveAccessibleName(/\S/);
  });
});

test.describe('F-07, D-01, D-02: labels and chips', () => {
  test('Kết quả: game chips fieldset is distinct from the "Trò chơi" select; Dò vé jump is tinted', async ({
    page,
  }) => {
    await installMocks(page);
    await page.goto('/ket-qua');
    const chips = page.locator(
      'fieldset.chips[aria-label="Lọc kết quả theo trò chơi"]',
    );
    await expect(chips).toHaveCount(1);
    await expect(
      page.locator('fieldset.chips[aria-label="Trò chơi"]'),
    ).toHaveCount(0);
    await expect(
      page.getByRole('combobox', { name: 'Trò chơi' }).first(),
    ).toBeAttached();
    await expect(page.locator('a[href="#check-h"]').first()).toHaveClass(
      /\bjump-check\b/,
    );
  });

  test('Sổ vé: "+ Ghi vé" is a ghost button and status chips show counts', async ({
    page,
  }) => {
    await installMocks(page, {
      tickets: [
        powerTicket('p_open', '2026-11-12', [3, 14, 23, 37, 43, 52]),
        powerTicket('p_old', '2026-11-10', [3, 14, 22, 35, 44, 53], {
          draw_date: '2026-11-10',
          draw_id: 1423,
          draw_at: '2026-11-10T11:00:00.000Z',
        }),
      ],
    });
    await page.goto('/so-ve');
    const add = page.locator('.mine-head button', { hasText: 'Ghi vé' });
    await expect(add).toHaveClass(/\bbtn\b/);
    await expect(add).toHaveClass(/\bghost\b/);
    await expect(add).toHaveClass(/\bsm\b/);
    const all = page.locator('button[data-status="all"]');
    await expect(all).toHaveText(/^Tất cả \(2\)$/);
    for (const s of ['won', 'open', 'settled'])
      await expect(page.locator(`button[data-status="${s}"]`)).toHaveText(
        /\(\d+\)$/,
      );
    const counts = await page
      .locator('button[data-status]:not([data-status="all"])')
      .allTextContents();
    const sum = counts
      .map((t) => Number(t.match(/\((\d+)\)$/)?.[1] ?? 0))
      .reduce((a, b) => a + b, 0);
    // "Trúng thưởng" is a subset of "Đã có kết quả", so the other chips cover every ticket at least once
    expect(sum).toBeGreaterThanOrEqual(2);
  });
});

test.describe('F-08: one loadCtx batch per page load', () => {
  for (const path of ['/', '/ket-qua']) {
    test(`${path} fires the sync_runs limit=1000 query exactly once, even across a token refresh`, async ({
      page,
    }) => {
      const hits: string[] = [];
      let refreshes = 0;
      await installMocks(page, {
        // 4 ticks left at load (no refresh yet); the next 30s auto-refresh tick renews it (a phone resuming the app)
        expiresIn: 130,
        onRefresh: () => {
          refreshes++;
        },
        onRest: (u) => {
          if (u.includes('vietlott_sync_runs') && u.includes('limit=1000'))
            hits.push(u);
        },
      });
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(500);
      expect(hits).toHaveLength(1);

      // TOKEN_REFRESHED is not a reason to refetch everything (Shell used to reload on every auth event).
      await page.clock.fastForward(35_000);
      await expect.poll(() => refreshes).toBeGreaterThan(0);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(500);
      expect(hits).toHaveLength(1);
    });
  }
});
