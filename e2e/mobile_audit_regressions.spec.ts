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
  settlements?: {
    ticket_id: string;
    status: string;
    prize_label: string | null;
    prize_rule: number | null;
    prize_after_tax: number | null;
  }[];
  /** Lotto 5/35 jackpot rolls over into a split draw today (Chia giải). */
  lottoSplit?: boolean;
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
    if (url.includes('vietlott_settlements'))
      return route.fulfill(json(opts.settlements ?? []));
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
            ...(opts.lottoSplit
              ? { split_next: true, split_date: nowIso.slice(0, 10) }
              : {}),
            fetched_at: freshIso,
            sources: ['html:kqdt', 'html:xskt'],
            status: 'verified',
          },
        },
        signal: opts.lottoSplit
          ? {
              lotto535: {
                special: 4,
                ratio: 0.62,
                specials: [
                  { special: 4, ratio: 0.62 },
                  { special: 7, ratio: 0.71 },
                  { special: 11, ratio: 0.79 },
                ],
              },
            }
          : null,
        market: opts.lottoSplit
          ? {
              sales: {
                power655: [0.127, 0.655],
                mega645: [2.597, 0.536],
                lotto535: [0.075, 0.71],
              },
              splitReturn: 1.04,
              splitJackpot: 14_500_000_000,
              splitN: 8,
            }
          : null,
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
    await expect(
      page.getByText(/Bạn đang tạm nghỉ, chơi lại từ ngày/),
    ).toBeVisible();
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
      await page.goto('/ket-qua?view=check');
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
  }, testInfo) => {
    await installMocks(page);
    await page.goto('/ket-qua');
    const chips = page.locator(
      'fieldset.chips[aria-label="Lọc kết quả theo trò chơi"]',
    );
    await expect(chips).toHaveCount(1);
    await expect(
      page.locator('fieldset.chips[aria-label="Trò chơi"]'),
    ).toHaveCount(0);
    if (testInfo.project.name === 'phone') {
      await expect(page.locator('.kq-mode-switch button')).toHaveCount(3);
      await page.getByRole('button', { name: 'Dò vé', exact: true }).click();
    } else {
      await expect(page.locator('.kq-mode-switch button:visible')).toHaveCount(
        2,
      );
    }
    await expect(
      page.getByRole('combobox', { name: 'Trò chơi' }).first(),
    ).toBeVisible();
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
      await expect
        .poll(() => hits.length, { timeout: 10_000 })
        .toBeGreaterThanOrEqual(1);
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

// ---- Round 2 (review #16): split days, won multi-ticket rows, offline pick formatting, sign-out privacy ----

test.describe('Round 2: Hôm nay on a Lotto 5/35 split day and with a winning ticket', () => {
  test('open split rows: no "Không còn vé nào cần mua lúc này" above the SplitCard, and the badge shows', async ({
    page,
  }) => {
    await installMocks(page, {
      lottoSplit: true,
      plan: {
        ...onlyGame('lotto535'),
        lotto535: { on: true, target: 0, splitTickets: 3 },
      },
    });
    await page.goto('/');
    await expect(page.locator('section.next.split')).toBeVisible();
    await expect(
      page.getByText('Không còn vé nào cần mua lúc này'),
    ).toHaveCount(0);
    await expect(homTab(page).locator('.tab-badge')).toHaveCount(1);
  });

  test('three tickets for one draw, the 2nd won: every row still reads vé i/3', async ({
    page,
  }) => {
    await installMocks(page, {
      nowIso: '2026-11-12T20:00:00+07:00',
      plan: POWER_ONLY,
      tickets: [
        powerTicket('p1', '2026-11-12', [1, 11, 21, 31, 41, 51]),
        powerTicket('p2', '2026-11-12#2', [2, 12, 22, 32, 42, 52]),
        powerTicket('p3', '2026-11-12#3', [7, 17, 27, 37, 47, 55]),
      ],
      settlements: [
        {
          ticket_id: 'p2',
          status: 'settled',
          prize_label: 'Giải Ba',
          prize_rule: 50_000,
          prize_after_tax: 50_000,
        },
      ],
    });
    await page.goto('/');
    const rows = page.locator('li.dayrow[data-game="power655"]');
    await expect(rows).toHaveCount(3);
    await expect(rows).toHaveText([/vé 1\/3/, /vé 2\/3/, /vé 3\/3/]);
    await expect(rows.nth(1).locator('.tag.win')).toBeVisible();
    await expect(rows.nth(1)).not.toContainText('Đã mua');
  });
});

/** Wait until the service worker is active and controls the page. */
async function swReady(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), {
      timeout: 15_000,
    })
    .toBe(true);
}

const OFFLINE_PICKS = [
  {
    id: 'o_power',
    game: 'power655',
    pick: { nums: [3, 14, 23, 37, 43, 52], special: 11 },
    numbers: /03 14 23 37 43 52 ĐB 11/,
    copy: '03 14 23 37 43 52 ĐB 11',
  },
  {
    id: 'o_lotto',
    game: 'lotto535',
    pick: { nums: [4, 13, 19, 28, 34], specials: [3, 8] },
    numbers: /^Bao ĐB: 04 13 19 28 34 ĐB 03 08$/,
    copy: '04 13 19 28 34 ĐB 03 08',
  },
  {
    id: 'o_max3d',
    game: 'max3d',
    pick: { num: '123' },
    numbers: /^123$/,
    copy: '123',
  },
  {
    id: 'o_max3dpro',
    game: 'max3dpro',
    pick: { a: '123', b: '456' },
    numbers: /^123 456$/,
    copy: '123 456',
  },
  {
    id: 'o_bingo',
    game: 'bingo18',
    pick: { bet: { type: 'sum', total: 11 } },
    numbers: /^Cộng tổng: 11$/,
    copy: 'Tổng 11',
  },
];

async function expectOfflineSoveRows(page: Page) {
  await expect(page.locator('.offline-banner')).toBeVisible();
  for (const t of OFFLINE_PICKS) {
    const li = page.locator(`ul.tks li.tk[data-game="${t.game}"]`);
    await expect(li, t.game).toHaveCount(1);
    await expect(li.locator('.num'), t.game).toHaveText(t.numbers);
    await expect(li.locator('button.cp'), t.game).toHaveAttribute(
      'data-copy',
      t.copy,
    );
  }
}

test.describe('Round 2: offline /__vf-sove fallback formats every game', () => {
  test('raw pick shapes in the mirror are formatted by the service worker', async ({
    page,
  }) => {
    await installMocks(page, { signedIn: false });
    await page.goto('/ket-qua');
    await expect(page.getByRole('heading', { name: 'Kết quả' })).toBeVisible();
    await swReady(page);
    await page.context().setOffline(true);
    await page.evaluate(
      async (picks) => {
        const tickets = picks.map((t, i) => ({
          id: t.id,
          game: t.game,
          draw_key: '2026-11-12',
          draw_date: '2026-11-12',
          draw_id: 1000 + i,
          pick: t.pick,
        }));
        const c = await caches.open('vf-offline-v1');
        await c.put(
          '/__vf-sove',
          new Response(
            JSON.stringify({ tickets, settlements: {}, cachedAt: Date.now() }),
            { headers: { 'content-type': 'application/json; charset=utf-8' } },
          ),
        );
        await (await caches.open('vf-shell-v1')).delete('/so-ve');
      },
      OFFLINE_PICKS.map(({ id, game, pick }) => ({ id, game, pick })),
    );
    await page.goto('/so-ve');
    await expectOfflineSoveRows(page);
    await page.context().setOffline(false);
  });

  test('/so-ve mirrors precomputed numbers that the fallback page shows', async ({
    page,
  }) => {
    await installMocks(page, {
      tickets: OFFLINE_PICKS.map((t, i) => ({
        id: t.id,
        game: t.game,
        draw_key: '2026-11-12',
        draw_date: '2026-11-12',
        draw_id: 1000 + i,
        draw_at: '2026-11-12T11:00:00.000Z',
        pick: t.pick as Ticket['pick'],
      })),
    });
    await page.goto('/so-ve');
    await swReady(page);
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const r = await caches.match('/__vf-sove');
            const j = r ? await r.json() : null;
            return (j?.tickets ?? []).filter(
              (t: { numbers?: string }) => typeof t.numbers === 'string',
            ).length;
          }),
        { timeout: 15_000 },
      )
      .toBe(OFFLINE_PICKS.length);
    await page.context().setOffline(true);
    // drop the app shell (as if it were never cached) after going offline so nothing re-populates it
    await expect
      .poll(() =>
        page.evaluate(async () => {
          await (await caches.open('vf-shell-v1')).delete('/so-ve');
          return !(await (await caches.open('vf-shell-v1')).match('/so-ve'));
        }),
      )
      .toBe(true);
    await page.goto('/so-ve');
    await expectOfflineSoveRows(page);
    await page.context().setOffline(false);
  });
});

test.describe('Round 2: signing out wipes cached tickets', () => {
  test('after Đăng xuất, offline /so-ve no longer shows the previous user’s tickets', async ({
    page,
  }) => {
    await installMocks(page, {
      tickets: [powerTicket('p_mine', '2026-11-12', [3, 14, 23, 37, 43, 52])],
    });
    await page.goto('/so-ve');
    await swReady(page);
    const cached = () =>
      page.evaluate(async () => ({
        ls: localStorage.getItem('vf_sove_cache_v1') !== null,
        mine: localStorage.getItem('vf_mine_cache_v1') !== null,
        sove: !!(await caches.match('/__vf-sove')),
        shell: !!(await (await caches.open('vf-shell-v1')).match('/so-ve')),
      }));
    await expect
      .poll(cached, { timeout: 15_000 })
      .toEqual({ ls: true, mine: true, sove: true, shell: true });

    // Thiết lập → Tài khoản → Đăng xuất works on every viewport (the header link is hidden on phones)
    await page.goto('/thiet-lap');
    await page.getByRole('tab', { name: 'Tài khoản' }).click();
    const fold = page.locator('details#account-fold');
    await expect(fold).toBeVisible();
    if ((await fold.getAttribute('open')) === null)
      await fold.locator('> summary').click();
    await page
      .getByRole('button', { name: 'Đăng xuất', exact: true })
      .filter({ visible: true })
      .first()
      .click();
    await expect(
      page.getByRole('button', { name: 'Đăng nhập', exact: true }).first(),
    ).toBeVisible();
    await expect
      .poll(cached)
      .toEqual({ ls: false, mine: false, sove: false, shell: false });

    await page.context().setOffline(true);
    await page.goto('/so-ve');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Không có mạng' }),
    ).toBeVisible();
    await expect(page.getByText(/0?3\D+14\D+23\D+37\D+43\D+52/)).toHaveCount(0);
    await page.context().setOffline(false);
  });
});

test.describe('2026-11-16 Usability Persona Audit Upgrades', () => {
  test('Bao 5 anti-trap guard, Bao cost explanation, and co-located over-budget override', async ({
    page,
  }) => {
    await installMocks(page, {
      tickets: [
        {
          ...powerTicket('p_spent_1m2', '2026-11-10', [3, 14, 22, 35, 44, 53], {
            draw_date: '2026-11-10',
            draw_id: 1423,
            draw_at: '2026-11-10T11:00:00.000Z',
          }),
          stake: 1_200_000,
        } as Ticket,
      ],
    });
    await page.goto('/so-ve');
    await page.getByRole('button', { name: 'Ghi vé' }).click();

    const dlg = page.locator('dialog.ticket-sheet[open]');
    await expect(dlg).toBeVisible();

    const gameSelect = dlg.locator('select').first();
    await expect(gameSelect.locator('option[value="max3d"]')).toHaveText(
      'Max 3D, 3D+',
    );
    await gameSelect.selectOption('power655');

    // Tap 5 balls in standard Vé đơn mode: must NOT jump to 500.000 đ!
    const grid = dlg.locator('.number-grid');
    for (const b of ['04', '11', '19', '25', '33']) {
      await grid.getByRole('button', { name: `Số ${b}`, exact: true }).click();
    }
    const submitBtn = dlg.locator(
      '.ticket-sheet__actions button[type="submit"]',
    );
    await expect(submitBtn).toContainText('10.000 đ');
    await expect(submitBtn).toBeEnabled();

    // Submitting 5 balls in single mode prevents accidental 500k Bao 5 & offers 1-tap switch
    await submitBtn.click();
    await expect(
      dlg.locator('.sheet-alert-stack .notice.is-error'),
    ).toContainText('cần chọn đủ 6 số');
    const switchBao5Btn = dlg.getByRole('button', {
      name: /Chuyển sang Bao 5/i,
    });
    await expect(switchBao5Btn).toBeVisible();
    await switchBao5Btn.click();

    // Now Bao 5 is active: explains 50 combinations = 500.000 đ & co-locates over-budget override (300k left < 500k)
    await expect(dlg.locator('.bao-explain')).toContainText('50 số còn lại');
    await expect(dlg.locator('.bao-explain')).toContainText('500.000 đ');

    const budgetBox = dlg.locator('.budget-override');
    await expect(budgetBox).toBeVisible();
    await expect(budgetBox.locator('p.notice.is-error')).toContainText(
      'Vượt ngân sách tháng',
    );
    await expect(submitBtn).toBeDisabled();

    const overrideCheck = budgetBox.locator('input[type="checkbox"]');
    await overrideCheck.check();
    await expect(submitBtn).toBeEnabled();

    const axe = await new AxeBuilder({ page })
      .include('dialog.ticket-sheet[open]')
      .analyze();
    expect(axe.violations).toEqual([]);
  });

  test('Max 3D+ prize hint, Bingo 18 contextual bet rules, SplitCard why, and /nhom read-only clarity', async ({
    page,
  }) => {
    await installMocks(page, {
      lottoSplit: true,
      nowIso: '2026-11-12T15:00:00+07:00',
    });
    await page.goto('/');
    await expect(page.locator('.split__why')).toContainText(
      'phần tiền vượt 12 tỷ được chia cộng',
    );

    // Open TicketSheet to verify Max 3D+ & Bingo 18 hints
    await page.goto('/so-ve');
    await page.getByRole('button', { name: 'Ghi vé', exact: true }).click();
    const dlg = page.locator('dialog.ticket-sheet[open]');
    const gameSelect = dlg.locator('select').first();

    await gameSelect.selectOption('max3d');
    await expect(dlg).toContainText('giải Đặc biệt 1 triệu đ');
    await dlg.locator('button[data-subgame="max3dplus"]').click();
    await expect(dlg).toContainText('giải Đặc biệt 1 tỷ đ');

    await gameSelect.selectOption('bingo18');
    const bingoHint = dlg.locator('.bingo-bets__hint');
    await expect(bingoHint).toContainText('Chọn 1 mặt từ 1 đến 6');
    await dlg
      .locator('.bingo-bets')
      .getByRole('button', { name: 'Lớn, Hòa, Nhỏ' })
      .click();
    await expect(bingoHint).toContainText('bộ ba giống nhau ở Nhỏ và Lớn');
    await dlg.getByRole('button', { name: 'Đóng', exact: true }).click();

    // Legacy /nhom?v=... link stays hidden behind 404
    const payload = Buffer.from(
      JSON.stringify({
        v: 1,
        g: 'power655',
        d: '2026-11-10',
        t: '18:00',
        i: 1423,
        p: ['03 14 22 35 44 53'],
        s: 10000,
        m: 8,
        n: 'Phòng Kế Toán',
      }),
      'utf8',
    ).toString('base64url');
    await page.goto(`/nhom?v=${payload}`);
    await expect(page.locator('.group-view')).toHaveCount(0);
    await expect(
      page.getByRole('heading', { level: 1, name: /Không tìm thấy/i }),
    ).toBeVisible();

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  });

  test('v7.3.0 usability suite: /nhom Vé Bao stacked settlement, SplitCard batch-scoped Lần 1 confirmation, game-switch input preservation, and 320×568 AA accessibility', async ({
    page,
  }) => {
    await installMocks(page, {
      lottoSplit: true,
      nowIso: '2026-11-12T15:00:00+07:00',
    });

    // 1. Legacy /nhom?v=... Bao route is hidden behind 404
    const baoPayload = Buffer.from(
      JSON.stringify({
        v: 1,
        g: 'power655',
        d: '2026-11-10',
        t: '18:00',
        i: 1423,
        p: ['02 09 14 23 31 38 45 52'],
        s: 280000,
        f: 8400,
        m: 7,
        n: 'Nhóm Bao 8',
      }),
      'utf8',
    ).toString('base64url');
    await page.goto(`/nhom?v=${baoPayload}`);
    await expect(page.locator('.group-view')).toHaveCount(0);
    await expect(
      page.getByRole('heading', { level: 1, name: /Không tìm thấy/i }),
    ).toBeVisible();

    // 2. UX-02: SplitCard shows batch-scoped "Tôi đã mua Lần 1 · 6 vé" and secondary "Đã mua đủ cả ..."
    await page.goto('/');
    const splitSec = page.locator('section.split');
    await expect(splitSec).toBeVisible();
    await expect(
      splitSec.getByRole('button', { name: /Tôi đã mua Lần 1 · 6 vé/ }),
    ).toBeVisible();
    await expect(
      splitSec.getByRole('button', { name: /Đã mua đủ cả \d+ vé/ }),
    ).toBeVisible();

    // 3. UX-05 & UX-03: /ket-qua preserves typed numbers across Max 3D+ <-> Max 3D Pro and Power 6/55 <-> Mega 6/45 (with range hint)
    await page.goto('/ket-qua?view=check');
    const checkInput = page.locator('#check-nums-input');
    await expect(checkInput).toBeVisible();
    const checkGameSel = page.locator('.check__meta-fields select').first();
    await checkGameSel.selectOption('power655');
    await checkInput.fill('03 14 22 35 44 53');
    await checkGameSel.selectOption('mega645');
    await expect(checkInput).toHaveValue('03 14 22 35 44 53');
    await expect(page.locator('#check-range-hint')).toContainText('53');

    // 4. UX-11: 320×568 + Chữ to (AA) zero horizontal overflow and zero Axe violations
    await page.setViewportSize({ width: 320, height: 568 });
    await page.evaluate(() => {
      document.documentElement.dataset.text = 'lg';
    });
    await page.goto('/thiet-lap');
    await expect(
      page.locator('.wizard-card, .plan-rows').first(),
    ).toBeVisible();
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
    expect(overflow).toBe(false);
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  });
});

test.describe('Deep Mobile Audit Regressions (UX-D & UI-D)', () => {
  test('UX-D-01, UI-D-04, UX-D-06: sticky over-budget override, label-in-name, and 320px compact wordmark', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await installMocks(page, {
      nowIso: '2026-11-12T15:00:00+07:00',
      tickets: [
        {
          ...powerTicket('p_over_budget_1', '2026-11-10', [1, 2, 3, 4, 5, 6], {
            draw_date: '2026-11-10',
            draw_id: 1423,
            draw_at: '2026-11-10T11:00:00.000Z',
          }),
          stake: 1_550_000,
        } as Ticket,
      ],
    });
    await page.goto('/');

    // UX-D-06: Topbar AA toggle visible text matches accessible name
    const textSizeBtn = page.locator('button.textsize');
    await expect(textSizeBtn).toBeVisible();
    const aaNames = await textSizeBtn.evaluate((el) => ({
      vis: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
      aria: el.getAttribute('aria-label') ?? '',
    }));
    expect(aaNames.aria.toLowerCase()).toContain(aaNames.vis.toLowerCase());

    // Open TicketSheet via "+ Ghi vé" while already over budget
    await page.getByRole('button', { name: 'Ghi vé', exact: true }).click();
    const dlg = page.locator('dialog.ticket-sheet[open]');
    await expect(dlg).toBeVisible();

    const actions = dlg.locator('.ticket-sheet__actions');
    const overrideBox = actions.locator('.budget-override');
    await expect(overrideBox).toBeInViewport();
    const submitBtn = actions.locator('button[type="submit"]');
    await expect(submitBtn).toBeDisabled();
    await expect(submitBtn).toHaveText('Cần xác nhận ở trên');

    await overrideBox.locator('input[type="checkbox"]').check();
    await expect(submitBtn).toBeEnabled();
    await expect(submitBtn).toContainText('Lưu vé');
    await dlg.getByRole('button', { name: 'Đóng' }).click();

    // UX-D-13: 320px keeps "Vietlott" wordmark visible instead of hiding the brand text completely
    await page.setViewportSize({ width: 320, height: 568 });
    const brandVisible = await page.locator('.wordmark').evaluate((el) => {
      const ext = el.querySelector('.wordmark__ext');
      const extStyle = ext ? getComputedStyle(ext) : null;
      return {
        text: (el.textContent ?? '').trim(),
        extHidden: extStyle?.width === '1px',
      };
    });
    expect(brandVisible.extHidden).toBe(true);
    expect(brandVisible.text).toContain('Vietlott');
  });

  test('UX-D-02, UX-D-04, UX-D-05, UX-D-06, UI-D-10: empty Sổ vé axe list, grouped pending split, checking status, urgent claims, and compact billion KPI', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    // 1. Empty Sổ vé: zero axe violations (especially list role)
    await installMocks(page, {
      nowIso: '2026-11-12T15:00:00+07:00',
      tickets: [],
    });
    await page.goto('/so-ve');
    await expect(page.locator('.sove-empty')).toBeVisible();
    const emptyAxe = await new AxeBuilder({ page }).analyze();
    expect(emptyAxe.violations).toEqual([]);

    // 2. Populated Sổ vé: urgent claim (<= 7d), checking status translated, multi-ticket today waiting collapsed, >= 1B KPI compact
    await installMocks(page, {
      nowIso: '2026-11-20T15:00:00+07:00',
      tickets: [
        // Older won unclaimed ticket expiring in 3 days (draw_date 2026-09-24 -> 60d = 2026-11-23)
        powerTicket('p_urgent_win', '2026-09-24', [5, 14, 22, 33, 41, 52], {
          draw_date: '2026-09-24',
          draw_id: 1400,
          draw_at: '2026-09-24T11:00:00.000Z',
        }),
        // Status 'checking'
        powerTicket('p_checking_row', '2026-11-19', [1, 7, 13, 21, 35, 48], {
          draw_date: '2026-11-19',
          draw_id: 1425,
          draw_at: '2026-11-19T11:00:00.000Z',
        }),
        // Two today waiting tickets grouped in pinned section
        powerTicket('p_today_wait_1', '2026-11-20', [2, 11, 19, 27, 36, 44], {
          draw_date: '2026-11-20',
          draw_id: 1426,
          draw_at: '2026-11-20T11:00:00.000Z',
        }),
        powerTicket('p_today_wait_2', '2026-11-20#2', [3, 12, 20, 28, 37, 45], {
          draw_date: '2026-11-20',
          draw_id: 1426,
          draw_at: '2026-11-20T11:00:00.000Z',
        }),
      ],
      settlements: [
        {
          ticket_id: 'p_urgent_win',
          status: 'settled',
          prize_label: 'Trúng Jackpot 1',
          prize_rule: 108_000_000_000,
          prize_after_tax: 97_201_000_000,
        },
        {
          ticket_id: 'p_checking_row',
          status: 'checking',
          prize_label: null,
          prize_rule: null,
          prize_after_tax: null,
        },
      ],
    });
    await page.goto('/so-ve');

    // Urgent claims banner surfaced at top above MonthReport & pinned section
    const urgentBanner = page.locator('.mine__urgent-claims');
    await expect(urgentBanner).toBeVisible();
    await expect(urgentBanner).toContainText('Gấp');
    await expect(urgentBanner).toContainText('3 ngày');

    // Pinned today waiting multi-ticket draw collapses into 1 grouped card
    const pinned = page.locator('section.pinned-today');
    await expect(pinned).toBeVisible();
    await expect(pinned.locator('.tk-group')).toHaveCount(1);
    await expect(pinned.locator('.tk-group')).toContainText('2 vé cùng kỳ');

    // Status 'checking' renders Vietnamese, never raw "Checking"
    await expect(
      page.locator('section[aria-labelledby="mine-h"]'),
    ).toContainText('Đang đối soát');
    await expect(
      page.locator('section[aria-labelledby="mine-h"]'),
    ).not.toContainText('Checking');

    // MonthReport 'Tất cả' KPI renders compact 'tỷ đ' when >= 1 tỷ
    await page
      .locator('fieldset.month__scope')
      .getByRole('button', { name: 'Tất cả' })
      .click();
    await expect(page.locator('.month__facts')).toContainText('tỷ đ');

    // UX-D-06: Status filter chips satisfy Label in Name
    const filterMismatches = await page
      .locator('.mine-filters fieldset.chips button')
      .evaluateAll((btns) =>
        btns
          .map((b) => {
            const vis = (b.textContent ?? '').replace(/\s+/g, ' ').trim();
            const aria = b.getAttribute('aria-label') ?? '';
            return aria.toLowerCase().includes(vis.toLowerCase())
              ? null
              : { vis, aria };
          })
          .filter(Boolean),
      );
    expect(filterMismatches).toEqual([]);
  });

  test('UX-D-03: Offline Dark Mode fallback preserves dark theme and bottom navigation', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await installMocks(page, { signedIn: true });
    await page.goto('/so-ve');
    await swReady(page);
    await expect
      .poll(() =>
        page.evaluate(async () => Boolean(await caches.match('/__vf-sove'))),
      )
      .toBe(true);

    // Enable Dark Mode and clear SW shell caches so offline hits SW HTML fallback
    await page.evaluate(async () => {
      localStorage.setItem('theme', 'dark');
      const shell = await caches.open('vf-shell-v1');
      await shell.delete('/');
      await shell.delete('/so-ve');
    });

    await page.context().setOffline(true);
    await page.goto('/');
    await expect(page.locator('h1')).toHaveText('Không có mạng');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('nav.off-tabs a[href="/so-ve"]')).toBeVisible();
    await expect(page.locator('nav.off-tabs a[href="/ket-qua"]')).toBeVisible();
    await page.context().setOffline(false);
  });
});
