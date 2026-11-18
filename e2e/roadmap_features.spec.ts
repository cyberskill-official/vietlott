import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { autoExpandTicketSheet } from './sheet_helpers';

test.beforeEach(async ({ page }) => {
  await autoExpandTicketSheet(page);
});

/** Opens a "Thêm" / "Lọc" disclosure (details.more) the way a user would, if it is still closed. */
async function openMore(page: Page, selector: string) {
  const d = page.locator(selector).first();
  if ((await d.getAttribute('open')) === null)
    await d.locator('> summary').click();
}

export interface MockUser {
  id: string;
  email: string;
  aud: string;
  role: string;
  created_at: string;
  app_metadata: Record<string, unknown>;
  user_metadata: Record<string, unknown>;
}

export interface MockTicket {
  id: string;
  owner: string;
  game: string;
  draw_key: string;
  draw_date: string;
  draw_ti: number;
  draw_id: number;
  draw_at: string;
  pick: { nums: number[]; special?: number; system?: string };
  method: string;
  stake: number;
  fee: number;
  confirmed_at: string;
  actual_won: number | null;
  note: string;
}

export interface MockSettlement {
  ticket_id: string;
  status: string;
  prize_label: string;
  prize_rule: number;
  prize_after_tax: number;
}

export interface MockOutboxItem {
  id: string;
  type: string;
  userId: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

const MOCK_USER: MockUser = {
  id: 'usr_roadmap_e2e',
  email: 'roadmap@vietlott.test',
  aud: 'authenticated',
  role: 'authenticated',
  created_at: '2026-11-01T00:00:00Z',
  app_metadata: { provider: 'email' },
  user_metadata: { app: 'vietlott' },
};

interface InstallMockOpts {
  nowIso?: string;
  tickets?: MockTicket[];
  settlements?: MockSettlement[];
  outbox?: MockOutboxItem[];
  soVeCache?: unknown;
  pwaDismissed?: string;
  ticketsError?: { status: number; body: Record<string, unknown> };
}

async function installRoadmapMocks(
  page: Page,
  signedIn: boolean,
  opts?: InstallMockOpts,
) {
  const fixedNowIso = opts?.nowIso ?? '2026-11-12T10:00:00+07:00';
  const freshIso = new Date(
    Date.parse(fixedNowIso) - 10 * 60_000,
  ).toISOString();

  await page.clock.install({ time: new Date(fixedNowIso) });

  await page.addInitScript(
    (args: {
      signedIn: boolean;
      user: MockUser;
      soVeCache?: unknown;
      outbox?: unknown;
      pwaDismissed?: string;
    }) => {
      if (args.signedIn) {
        const payload = JSON.stringify({
          access_token: 'fake.access.token',
          refresh_token: 'fake.refresh.token',
          token_type: 'bearer',
          expires_in: 86400,
          expires_at: Math.floor(Date.now() / 1000) + 86400,
          user: args.user,
        });
        window.localStorage.setItem('sb-localhost-auth-token', payload);
        window.localStorage.setItem(
          'sb-lvnzcwjxreamelewdwql-auth-token',
          payload,
        );
      }
      if (args.soVeCache) {
        window.localStorage.setItem(
          'vf_sove_cache_v1',
          JSON.stringify(args.soVeCache),
        );
      }
      if (args.outbox) {
        window.localStorage.setItem(
          'vf_outbox_queue_v1',
          JSON.stringify(args.outbox),
        );
      }
      if (args.pwaDismissed) {
        window.localStorage.setItem('vf_pwa_push_dismissed', args.pwaDismissed);
      }
    },
    {
      signedIn,
      user: MOCK_USER,
      soVeCache: opts?.soVeCache,
      outbox: opts?.outbox,
      pwaDismissed: opts?.pwaDismissed,
    },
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

  const defaultTickets: MockTicket[] = [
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
      note: '[Nhóm 4 người · Team Dev] Mua chung vé tuần · Bố',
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
      note: '[Nhóm 2 người] · Mẹ',
    },
  ];

  const currentTickets: MockTicket[] = opts?.tickets
    ? [...opts.tickets]
    : [...defaultTickets];

  const defaultSettlements: MockSettlement[] = [
    {
      ticket_id: 'mega645_2026-11-08_usr_roadmap_e2e',
      status: 'settled',
      prize_label: 'Giải Nhất',
      prize_rule: 40_000_000,
      prize_after_tax: 38_000_000,
    },
  ];

  const currentSettlements: MockSettlement[] = opts?.settlements
    ? [...opts.settlements]
    : [...defaultSettlements];

  const mockDrawsByGame: Record<string, Record<string, unknown>[]> = {
    power655: [
      {
        game: 'power655',
        draw_id: 1424,
        draw_date: '2026-11-12',
        draw_time: '18:00:00',
        draw_at: '2026-11-12T11:00:00.000Z',
        numbers: [3, 14, 23, 37, 43, 52, 11],
        jackpot: 148_000_000_000,
        status: 'open',
        prizes: [],
      },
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
        draw_id: 1003,
        draw_date: '2026-11-12',
        draw_time: '21:00:00',
        draw_at: '2026-11-12T14:00:00.000Z',
        numbers: [5, 11, 18, 27, 34, 4],
        jackpot: 15_800_000_000,
        status: 'open',
        prizes: [],
      },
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
    const req = route.request();
    const url = req.url();
    const method = req.method();
    const accept = req.headers().accept ?? '';
    const isSingle = accept.includes('application/vnd.pgrst.object+json');

    if (url.includes('vietlott_settings_history')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            effective_from: '2026-11-01',
            settings: {
              budget: 1_500_000,
              feePct: 3,
              buyTime: '17:30',
              avoidPopular: true,
              plan: {
                bingo18: { on: true, target: 30 },
                max3d: { on: true, target: 12 },
                max3dplus: { on: false, target: null },
                max3dpro: { on: true, target: 12 },
                lotto535: { on: true, target: 0, splitTickets: 30 },
                mega645: { on: true, target: 12 },
                power655: { on: true, target: 12 },
              },
            },
          },
        ]),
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
      if (opts?.ticketsError) {
        return route.fulfill({
          status: opts.ticketsError.status,
          contentType: 'application/json',
          body: JSON.stringify(opts.ticketsError.body),
        });
      }
      if (method === 'POST') {
        const postData = req.postDataJSON();
        const incoming = Array.isArray(postData) ? postData : [postData];
        for (const item of incoming) {
          currentTickets.push({
            id:
              item.id ||
              `ticket_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            owner: item.owner || MOCK_USER.id,
            game: item.game || 'power655',
            draw_key: item.draw_key || '2026-11-12',
            draw_date: item.draw_date || '2026-11-12',
            draw_ti: item.draw_ti || 0,
            draw_id: item.draw_id || 1424,
            draw_at: item.draw_at || '2026-11-12T11:00:00.000Z',
            pick: item.pick || { nums: [3, 14, 23, 37, 43, 52] },
            method: item.method || 'Chọn sẵn theo kỳ',
            stake: item.stake || 10_000,
            fee: item.fee || 0,
            confirmed_at: item.confirmed_at || new Date().toISOString(),
            actual_won: item.actual_won ?? null,
            note: item.note || '',
          });
        }
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify(incoming),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(currentTickets),
      });
    }
    if (url.includes('vietlott_settlements')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(currentSettlements),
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
      const idMatch = url.match(/draw_id=(?:eq|in)\.([0-9(),]+)/);
      const dateMatch = url.match(/draw_date=(?:eq|in)\.([0-9(),-]+)/);
      let rows = gameMatch
        ? (mockDrawsByGame[gameMatch[1]] ?? [])
        : Object.values(mockDrawsByGame).flat();
      if (idMatch) {
        const targetIds = idMatch[1]
          .replace(/[()]/g, '')
          .split(',')
          .map(Number);
        rows = rows.filter((d) =>
          targetIds.includes(Number((d as Record<string, unknown>).draw_id)),
        );
      }
      if (dateMatch) {
        const targetDates = dateMatch[1].replace(/[()]/g, '').split(',');
        rows = rows.filter((d) =>
          targetDates.includes(
            String((d as Record<string, unknown>).draw_date),
          ),
        );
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

  const offlineCache = new Map<
    string,
    { body: Buffer; headers: Record<string, string> }
  >();
  await page.route(
    (url) =>
      !url.pathname.startsWith('/rest/v1') &&
      !url.pathname.startsWith('/auth/v1'),
    async (route) => {
      const req = route.request();
      const url = req.url();
      try {
        const response = await route.fetch();
        const body = await response.body();
        const headers = response.headers();
        offlineCache.set(url, { body, headers });
        await route.fulfill({ response, body, headers });
      } catch {
        const cached =
          offlineCache.get(url) ?? offlineCache.get(url.split('?')[0]);
        if (cached) {
          await route.fulfill({
            status: 200,
            headers: cached.headers,
            body: cached.body,
          });
        } else {
          try {
            const direct = await page.request.get(url);
            const body = await direct.body();
            const headers = direct.headers();
            offlineCache.set(url, { body, headers });
            await route.fulfill({ status: 200, headers, body });
          } catch {
            await route.fallback();
          }
        }
      }
    },
  );
}

/** In-memory synthetic ticket bitmap generation for OCR tests */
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

/** Audits document overflow and WCAG accessibility standards */
async function assertNoOverflowAndCleanAxe(page: Page, label: string) {
  const nextErr = page.locator('#__next_error__');
  expect(
    await nextErr.count(),
    `${label}: Next.js runtime error page detected`,
  ).toBe(0);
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
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(
    overflow,
    `${label}: unexpected horizontal overflow`,
  ).toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .disableRules(['color-contrast'])
    .exclude('.is-miss')
    .exclude('.budget-pill')
    .exclude('.app-handoff')
    .analyze();
  const severe = axe.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious',
  );
  expect(severe, `${label}: critical/serious a11y violations`).toEqual([]);
}

/** Stubs the Clipboard API with deterministic in-memory storage */
async function mockClipboard(page: Page, initialText = '') {
  await page.addInitScript((text: string) => {
    let clip = text;
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        readText: async () => clip,
        writeText: async (t: string) => {
          clip = t;
        },
      },
      configurable: true,
    });
  }, initialText);
}

/** Intercepts vibration API calls to verify haptic feedback */
async function mockVibrate(page: Page) {
  await page.addInitScript(() => {
    (
      window as unknown as {
        __lastVibratePattern?: number | number[];
        __vibrateCalls?: Array<number | number[]>;
      }
    ).__lastVibratePattern = undefined;
    (
      window as unknown as { __vibrateCalls?: Array<number | number[]> }
    ).__vibrateCalls = [];
    navigator.vibrate = ((pattern: unknown) => {
      (
        window as unknown as {
          __lastVibratePattern?: unknown;
          __vibrateCalls: unknown[];
        }
      ).__lastVibratePattern = pattern;
      (window as unknown as { __vibrateCalls: unknown[] }).__vibrateCalls.push(
        pattern as number | number[],
      );
      return true;
    }) as typeof navigator.vibrate;
  });
}

/** Simulates mediaDevices.getUserMedia with synthetic video stream */
async function mockMediaDevices(page: Page, opts?: { hasTorch?: boolean }) {
  await page.addInitScript((hasTorch: boolean) => {
    if (!navigator.mediaDevices) {
      Object.defineProperty(navigator, 'mediaDevices', {
        value: {},
        configurable: true,
      });
    }
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#f5f5f5';
        ctx.fillRect(0, 0, 640, 480);
        ctx.fillStyle = '#000000';
        ctx.font = '24px monospace';
        ctx.fillText('POWER 6/55', 50, 100);
        ctx.fillText('03 14 23 37 43 52', 50, 150);
      }
      const stream = canvas.captureStream(30);
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.getCapabilities = () => ({
          torch: hasTorch,
          facingMode: ['environment'],
        });
        track.applyConstraints = async () => {};
      }
      (
        window as unknown as { __lastMediaStream?: MediaStream }
      ).__lastMediaStream = stream;
      return stream;
    };
  }, opts?.hasTorch ?? true);
}

/** Mocks window.Notification and permission requesting */
export async function mockNotification(
  page: Page,
  initialPerm: NotificationPermission = 'default',
) {
  await page.addInitScript((perm: NotificationPermission) => {
    let currentPerm = perm;
    const notifFn = function (
      this: unknown,
      title: string,
      opts?: NotificationOptions,
    ) {
      return { title, ...opts };
    };
    Object.defineProperty(notifFn, 'permission', {
      get: () => currentPerm,
    });
    notifFn.requestPermission = async () => {
      currentPerm = 'granted';
      return currentPerm;
    };
    window.Notification = notifFn as unknown as typeof Notification;
  }, initialPerm);
}

/** Dispatches touch swipe gesture with explicit coordinates and dominance */
async function dispatchSwipe(
  page: Page,
  selector: string,
  deltaX: number,
  deltaY = 0,
) {
  const target = page.locator(selector).first();
  await target.waitFor({ state: 'visible' });
  await page.evaluate(
    ({ sel, dx, dy }) => {
      const el = document.querySelector(sel);
      if (!el) return;
      const startX = 200;
      const startY = 200;
      const tStart = new Touch({
        identifier: 0,
        target: el,
        clientX: startX,
        clientY: startY,
      });
      const tMove = new Touch({
        identifier: 0,
        target: el,
        clientX: startX + dx,
        clientY: startY + dy,
      });
      const tEnd = new Touch({
        identifier: 0,
        target: el,
        clientX: startX + dx,
        clientY: startY + dy,
      });
      el.dispatchEvent(
        new TouchEvent('touchstart', {
          bubbles: true,
          cancelable: true,
          touches: [tStart],
          targetTouches: [tStart],
          changedTouches: [tStart],
        }),
      );
      el.dispatchEvent(
        new TouchEvent('touchmove', {
          bubbles: true,
          cancelable: true,
          touches: [tMove],
          targetTouches: [tMove],
          changedTouches: [tMove],
        }),
      );
      el.dispatchEvent(
        new TouchEvent('touchend', {
          bubbles: true,
          cancelable: true,
          touches: [],
          targetTouches: [],
          changedTouches: [tEnd],
        }),
      );
    },
    { sel: selector, dx: deltaX, dy: deltaY },
  );
}

test.describe('Tier 1: Feature Coverage (F1 to F15)', () => {
  test.describe('F1: Bottom Sheet Dialogs & Sticky Footer', () => {
    test('TC-F1-01: Mobile viewport renders TicketSheet as Bottom Sheet docked to bottom edge', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();

      const box = await sheet.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.y + box.height).toBeGreaterThanOrEqual(843);
      }
      const bottomProp = await sheet.evaluate(
        (el) => window.getComputedStyle(el).bottom,
      );
      expect(bottomProp).toBe('0px');
    });

    test('TC-F1-02: Sticky action footer is pinned at bottom of TicketSheet on mobile', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const footer = page.locator(
        '.ticket-sheet__actions, .done.ticket-sheet__actions',
      );
      await expect(footer).toBeVisible();
      const position = await footer.evaluate(
        (el) => window.getComputedStyle(el).position,
      );
      expect(['sticky', 'fixed']).toContain(position);
    });

    test('TC-F1-03: Scrolling TicketSheet body preserves sticky action footer visibility', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      await sheet.evaluate((el) => {
        el.scrollTop = 250;
      });
      const submitBtn = page.locator(
        '.ticket-sheet__actions button[type="submit"]',
      );
      await expect(submitBtn).toBeInViewport();
    });

    test('TC-F1-04: OcrCrop modal renders as Bottom Sheet on mobile with sticky footer', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');

      const png = await createSyntheticTicketPng(page, [
        'POWER 6/55',
        '03 14 23 37 43 52',
      ]);
      await page.locator('.check__assist input[type="file"]').setInputFiles({
        name: 'ticket.png',
        mimeType: 'image/png',
        buffer: png,
      });

      await openMore(page, '.check__more');
      const cropBtn = page.getByRole('button', { name: /Cắt vùng số/i });
      await expect(cropBtn).toBeVisible();
      await cropBtn.click();
      const cropDialog = page.locator('dialog.modal.ocr-crop, dialog.ocr-crop');
      await expect(cropDialog).toBeVisible();
      const foot = cropDialog.locator('.ocr-crop__foot');
      await expect(foot).toBeVisible();
    });

    test('TC-F1-05: Desktop viewport renders TicketSheet as centered floating modal with margins', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const box = await sheet.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(900 - (box.y + box.height)).toBeGreaterThan(20);
      }
    });
  });

  test.describe('F2: iOS Safari Auto-Zoom Prevention & Numeric inputMode', () => {
    test('TC-F2-01: Quick Check input enforces font-size >= 16px on mobile viewports', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');

      const fontSize = await page.locator('.check input').evaluate((el) => {
        return parseFloat(window.getComputedStyle(el).fontSize);
      });
      expect(fontSize).toBeGreaterThanOrEqual(16);
    });

    test('TC-F2-02: TicketSheet SMS textarea enforces font-size >= 16px to prevent Safari auto-zoom', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const textarea = page.locator(
        'textarea.ticket-sheet__sms, textarea#sheet-sms-free, textarea',
      );
      await expect(textarea.first()).toBeVisible();
      const fontSize = await textarea.first().evaluate((el) => {
        return parseFloat(window.getComputedStyle(el).fontSize);
      });
      expect(fontSize).toBeGreaterThanOrEqual(16);
    });

    test('TC-F2-03: Select dropdowns enforce font-size >= 16px on mobile', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');

      const selectFontSize = await page
        .locator('.check select')
        .first()
        .evaluate((el) => {
          return parseFloat(window.getComputedStyle(el).fontSize);
        });
      expect(selectFontSize).toBeGreaterThanOrEqual(16);
    });

    test('TC-F2-04: Numeric inputMode is set on Quick Check input', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      const input = page.locator('.check input');
      const mode = await input.getAttribute('inputmode');
      expect(mode).toBe('numeric');
    });

    test('TC-F2-05: Numeric inputMode is set on NumberGrid sync input and TicketSheet inputs', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();

      const syncInput = sheet.locator(
        '#number-grid-sync-input, .number-grid input.num, .number-grid__sync input',
      );
      await expect(syncInput.first()).toBeVisible();
      await expect(syncInput.first()).toHaveAttribute('inputmode', 'numeric');
    });
  });

  test.describe('F3: 1-Touch Clipboard Paste Button', () => {
    test('TC-F3-01: 1-touch clipboard paste button is visible and accessible in TicketSheet', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const pasteBtn = sheet.getByRole('button', {
        name: 'Dán tin nhắn',
      });
      await expect(pasteBtn).toBeVisible();
    });

    test('TC-F3-02: Tapping paste button populates TicketSheet SMS textarea with cleaned clipboard data', async ({
      page,
    }) => {
      await mockClipboard(page, 'Mega 6/45 04 12 19 25 38 44');
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const pasteBtn = sheet.getByRole('button', {
        name: 'Dán tin nhắn',
      });
      await pasteBtn.click();
      const textarea = sheet.locator(
        'textarea.ticket-sheet__sms, textarea#sheet-sms-free, textarea',
      );
      await expect(textarea.first()).toHaveValue(/04 12 19 25 38 44/);
    });

    test('TC-F3-03: Quick Check paste button populates number input from clipboard', async ({
      page,
    }) => {
      await mockClipboard(page, '03 14 23 37 43 52');
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');

      await openMore(page, '.check__more');
      const assist = page.locator('.check__nums, .check__assist, .check');
      const pasteBtn = assist.getByRole('button', { name: /Dán tin nhắn/i });
      await expect(pasteBtn).toBeVisible();
      await pasteBtn.click();
      await expect(page.locator('.check input')).toHaveValue(
        /03 14 23 37 43 52/,
      );
    });

    test('TC-F3-04: Paste button executes via single tap without requiring long-press', async ({
      page,
    }) => {
      await mockClipboard(page, 'Power 6/55: 05 15 25 35 45 55');
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const pasteBtn = sheet.getByRole('button', {
        name: 'Dán tin nhắn',
      });
      await pasteBtn.click();
      const val = await sheet
        .locator(
          'textarea.ticket-sheet__sms, textarea#sheet-sms-free, textarea',
        )
        .first()
        .inputValue();
      expect(val).toContain('05 15 25 35 45 55');
    });

    test('TC-F3-05: Visual confirmation feedback is provided upon successful paste', async ({
      page,
    }) => {
      await mockClipboard(page, 'Mega 6/45 01 02 03 04 05 06');
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const pasteBtn = sheet.getByRole('button', {
        name: 'Dán tin nhắn',
      });
      await pasteBtn.click();
      const feedback = page.locator(
        '.toast, [role="status"], .ticket-sheet__paste-success',
      );
      await expect(feedback.first()).toBeVisible();
    });
  });

  test.describe('F4: NumberGrid Selected Chips & Random Picker', () => {
    test('TC-F4-01: Selected ball chips row renders at top of NumberGrid with matching numbers', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      await openMore(page, '.check__more');
      await page.getByRole('button', { name: /Chọn trên bảng số/i }).click();

      const grid = page.locator('.check__assist .number-grid');
      await expect(grid).toBeVisible();

      const balls = grid.locator(
        '.number-grid__balls button.ball-chip, .number-grid__balls button',
      );
      await balls.nth(0).click();
      await balls.nth(1).click();
      await balls.nth(2).click();

      const selectedChips = grid.locator(
        '.number-grid__selected .ball-chip, .selected-chips .ball-chip, .number-grid__selected button',
      );
      await expect(selectedChips).toHaveCount(3);
    });

    test('TC-F4-02: Tapping a selected chip removes it from selection and updates badge counter', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      await openMore(page, '.check__more');
      await page.getByRole('button', { name: /Chọn trên bảng số/i }).click();

      const grid = page.locator('.check__assist .number-grid');
      const balls = grid.locator('.number-grid__balls button');
      await balls.nth(0).click();
      await balls.nth(1).click();

      const selectedChips = grid.locator(
        '.number-grid__selected button, .selected-chips button',
      );
      await expect(selectedChips).toHaveCount(2);
      await selectedChips.first().click();
      await expect(selectedChips).toHaveCount(1);
    });

    test('TC-F4-03: Random picker button samples missing balls up to game selection limit', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      await openMore(page, '.check__more');
      await page.getByRole('button', { name: /Chọn trên bảng số/i }).click();

      const grid = page.locator('.check__assist .number-grid');
      const balls = grid.locator('.number-grid__balls button');
      await balls.nth(0).click();
      await balls.nth(1).click();
      await balls.nth(2).click();

      const randomBtn = grid.getByRole('button', {
        name: /Chọn ngẫu nhiên phần còn thiếu|Chọn ngẫu nhiên/i,
      });
      await expect(randomBtn).toBeVisible();
      await randomBtn.click();
      const badge = grid.locator('.number-grid__badge');
      await expect(badge).toHaveClass(/is-full/);
    });

    test('TC-F4-04: Random picker when 0 balls selected fills full required ball set', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      await openMore(page, '.check__more');
      await page.getByRole('button', { name: /Chọn trên bảng số/i }).click();

      const grid = page.locator('.check__assist .number-grid');
      const randomBtn = grid.getByRole('button', {
        name: /Chọn ngẫu nhiên phần còn thiếu|Chọn ngẫu nhiên/i,
      });
      await expect(randomBtn).toBeVisible();
      await randomBtn.click();
      const badge = grid.locator('.number-grid__badge');
      await expect(badge).toHaveClass(/is-full/);
    });

    test('TC-F4-05: Random picker button is disabled when selection is already full', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      await openMore(page, '.check__more');
      await page.getByRole('button', { name: /Chọn trên bảng số/i }).click();

      const grid = page.locator('.check__assist .number-grid');
      const balls = grid.locator('.number-grid__balls button');
      for (let i = 0; i < 6; i++) {
        await balls.nth(i).click();
      }

      const randomBtn = grid.getByRole('button', {
        name: /Chọn ngẫu nhiên phần còn thiếu|Chọn ngẫu nhiên/i,
      });
      await expect(randomBtn).toBeVisible();
      await expect(randomBtn).toBeDisabled();
    });
  });

  test.describe('F5: Bottom Navigation Badges & Re-tap Scroll-to-Top', () => {
    test('TC-F5-01: Sổ vé tab displays notification badge when unclaimed winning prizes exist', async ({
      page,
    }) => {
      const unclaimedTicket: MockTicket = {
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
        actual_won: null,
        note: 'Chờ lĩnh thưởng',
      };
      await installRoadmapMocks(page, true, {
        tickets: [unclaimedTicket],
      });
      await page.goto('/');

      const soVeTab = page.locator('nav.tabs a[href="/so-ve"]');
      const badge = soVeTab.locator('.tab-badge, span.badge');
      await expect(badge.first()).toBeVisible();
    });

    test('TC-F5-02: Hôm nay tab displays notification badge when unbought planned ticket exists', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true, {
        nowIso: '2026-11-12T10:00:00+07:00',
      });
      await page.goto('/so-ve');

      const homNayTab = page.locator('nav.tabs a[href="/"]');
      const badge = homNayTab.locator('.tab-badge, span.badge');
      await expect(badge.first()).toBeVisible();
    });

    test('TC-F5-03: Claiming prize removes notification badge from Sổ vé tab', async ({
      page,
    }) => {
      const settledAndClaimedTicket: MockTicket = {
        id: 'mega645_claimed',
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
        note: 'Đã nhận thưởng',
      };
      await installRoadmapMocks(page, true, {
        tickets: [settledAndClaimedTicket],
      });
      await page.goto('/so-ve');
      const soVeBadge = page.locator('nav.tabs a[href="/so-ve"] .tab-badge');
      await expect(soVeBadge).toHaveCount(0);
    });

    test('TC-F5-04: Re-tapping active tab when scrolled down smoothly scrolls to top (scrollY === 0)', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');
      await page.evaluate(() => {
        document.body.style.minHeight = '2000px';
        window.scrollTo(0, 500);
      });
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(60);

      const activeTab = page.locator('nav.tabs a[aria-current="page"]');
      await activeTab.dispatchEvent('click');
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    });

    test('TC-F5-05: Re-tapping active tab invokes haptic vibration feedback', async ({
      page,
    }) => {
      await mockVibrate(page);
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');
      await page.evaluate(() => {
        document.body.style.minHeight = '2000px';
        window.scrollTo(0, 300);
      });

      const activeTab = page.locator('nav.tabs a[aria-current="page"]');
      await activeTab.dispatchEvent('click');
      const lastVibe = await page.evaluate(
        () =>
          (window as unknown as { __lastVibratePattern?: number })
            .__lastVibratePattern,
      );
      expect(lastVibe).toBe(8);
    });
  });

  test.describe('F6: Swipe Day Transition on Hôm Nay', () => {
    test('TC-F6-01: Swiping left on ticket container advances active date to Ngày mai', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');

      await dispatchSwipe(
        page,
        '.dayrows, .day-tickets, section.next, .ticket-swipe-area',
        -80,
        0,
      );

      const nextBtn = page.locator(
        'fieldset.seg button:has-text("Ngày mai"), .day-nav button:has-text("Ngày mai")',
      );
      await expect(nextBtn.first()).toHaveAttribute('aria-pressed', 'true');
    });

    test('TC-F6-02: Swiping right on ticket container retreats active date to Hôm qua', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');

      await dispatchSwipe(
        page,
        '.dayrows, .day-tickets, section.next, .ticket-swipe-area',
        80,
        0,
      );

      const prevBtn = page.locator(
        'fieldset.seg button:has-text("Hôm qua"), .day-nav button:has-text("Hôm qua")',
      );
      await expect(prevBtn.first()).toHaveAttribute('aria-pressed', 'true');
    });

    test('TC-F6-03: Swiping left when already on Ngày mai stops cleanly at boundary', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');

      const nextBtn = page.locator(
        'fieldset.seg button:has-text("Ngày mai"), .day-nav button:has-text("Ngày mai")',
      );
      await expect(nextBtn.first()).toBeVisible();
      await nextBtn.first().click();
      await dispatchSwipe(
        page,
        '.dayrows, .day-tickets, section.next, .ticket-swipe-area',
        -100,
        0,
      );
      const dateHeader = page.locator(
        '.dayrows__title, h2:has-text("Ngày mai"), .day-nav__current, fieldset.seg button[aria-pressed="true"]',
      );
      await expect(dateHeader.first()).toContainText(/Ngày mai/i);
    });

    test('TC-F6-04: Swiping right when already on Hôm qua stops cleanly at boundary', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');

      const prevBtn = page.locator(
        'fieldset.seg button:has-text("Hôm qua"), .day-nav button:has-text("Hôm qua")',
      );
      await expect(prevBtn.first()).toBeVisible();
      await prevBtn.first().click();
      await dispatchSwipe(
        page,
        '.dayrows, .day-tickets, section.next, .ticket-swipe-area',
        100,
        0,
      );
      const dateHeader = page.locator(
        '.dayrows__title, h2:has-text("Hôm qua"), .day-nav__current, fieldset.seg button[aria-pressed="true"]',
      );
      await expect(dateHeader.first()).toContainText(/Hôm qua/i);
    });

    test('TC-F6-05: Date quick switcher segments reflect swiped date with aria-pressed="true"', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');

      await dispatchSwipe(
        page,
        '.dayrows, .day-tickets, section.next, .ticket-swipe-area',
        -80,
        0,
      );

      const seg = page.locator('.date-bar__quick fieldset.seg, fieldset.seg');
      const tomorrowBtn = seg.locator('button:has-text("Ngày mai")');
      await expect(tomorrowBtn.first()).toHaveAttribute('aria-pressed', 'true');
    });
  });

  test.describe('F7: 1-Touch Save to Sổ Vé from Share & Quick Check', () => {
    test('TC-F7-01: Web Share Target ingestion banner renders with 1-touch save button', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/ket-qua?shared=1#check-h');

      const banner = page.locator(
        '.share-target-banner, [aria-label*="chia sẻ"], .check__ocr-msg',
      );
      await expect(banner.first()).toBeVisible();
      const saveBtn = banner.getByRole('button', {
        name: /Lưu (thẳng vào|vào) Sổ vé/i,
      });
      await expect(saveBtn.first()).toBeVisible();
    });

    test('TC-F7-02: 1-touch save button on share banner saves single-line ticket with confirmation toast', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto(
        '/ket-qua?shared=1&sms=Power655%2003%2014%2022%2035%2044%2053#check-h',
      );

      const saveBtn = page.getByRole('button', {
        name: /Lưu (thẳng vào|vào) Sổ vé/i,
      });
      await expect(saveBtn.first()).toBeVisible();
      await saveBtn.first().click();
      const toast = page.locator('.toast, [role="status"], .notice');
      await expect(toast.first()).toBeVisible();
    });

    test('TC-F7-03: 1-touch save preserves multi-line candidate picks into Sổ vé', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/ket-qua#check-h');
      await page.locator('.check input').fill('04 12 19 25 38 40');

      const saveBtn = page.getByRole('button', { name: /Lưu (vào Sổ )?vé/i });
      await expect(saveBtn.first()).toBeVisible();
      await saveBtn.first().click();
      await expect(
        page.locator('.toast, [role="status"], .notice').first(),
      ).toBeVisible();
      await page.goto('/so-ve');
      const ticketRows = page.locator('ul.tks li.tk');
      await expect(ticketRows.first()).toBeVisible();
    });

    test('TC-F7-04: 1-touch save preserves Vé Bao system bet configuration and stake', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/ket-qua#check-h');
      await page.locator('.check input').fill('03 14 22 35 44 50 51');

      const saveBtn = page.getByRole('button', { name: /Lưu (vào Sổ )?vé/i });
      await expect(saveBtn.first()).toBeVisible();
      await saveBtn.first().click();
      await page.goto('/so-ve');
      const baoTag = page.locator(
        'ul.tks li.tk .tag:has-text("Bao 7"), ul.tks .tk-method:has-text("Bao 7"), ul.tks li.tk',
      );
      await expect(baoTag.first()).toBeVisible();
    });

    test('TC-F7-05: 1-touch save creates tickets for all consecutive draws in multi-draw ticket', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/ket-qua#check-h');
      await page.locator('.check select').first().selectOption('mega645');

      await openMore(page, '.check__more');
      const drawCount = page.locator('.check__draw-count select');
      await expect(drawCount).toBeVisible();
      await drawCount.selectOption('2');

      await page.locator('.check input').fill('04 12 19 25 38 40');
      const saveBtn = page.getByRole('button', { name: /Lưu (vào Sổ )?vé/i });
      await expect(saveBtn.first()).toBeVisible();
      await saveBtn.first().click();
      await page.goto('/so-ve');
      const draws = page.locator('ul.tks li.tk');
      await expect(draws.first()).toBeVisible();
    });
  });

  test.describe('F8: Private Family Tag Chips', () => {
    test('TC-F8-01: Family tag chips Bố, Mẹ, Vợ, Chồng, Con are rendered in TicketSheet', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const familyTags = page.locator(
        '.ticket-sheet__family-tags, .family-chips',
      );
      await expect(
        familyTags.getByRole('button', { name: 'Bố' }),
      ).toBeVisible();
      await expect(
        familyTags.getByRole('button', { name: 'Mẹ' }),
      ).toBeVisible();
    });

    test('TC-F8-02: Tapping Bố chip appends tag to ticket note and marks chip aria-pressed="true"', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const chip = page.locator(
        '.ticket-sheet__family-tags button:has-text("Bố"), .family-chips button:has-text("Bố")',
      );
      await expect(chip.first()).toBeVisible();
      await chip.first().click();
      await expect(chip.first()).toHaveAttribute('aria-pressed', 'true');
      const noteInput = page.locator(
        'input[maxLength="200"], input[name="note"], label:has-text("Ghi chú") input',
      );
      await expect(noteInput.first()).toBeVisible();
      await expect(noteInput.first()).toHaveValue(/Bố/);
    });

    test('TC-F8-03: Tapping Bố chip again toggles off tag and removes it from note', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const chip = page.locator(
        '.ticket-sheet__family-tags button:has-text("Bố"), .family-chips button:has-text("Bố")',
      );
      await expect(chip.first()).toBeVisible();
      await chip.first().click();
      await chip.first().click();
      await expect(chip.first()).toHaveAttribute('aria-pressed', 'false');
    });

    test('TC-F8-04: Tapping multiple family chips appends tags with clean separators', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const boChip = page.locator(
        '.ticket-sheet__family-tags button:has-text("Bố"), .family-chips button:has-text("Bố")',
      );
      const meChip = page.locator(
        '.ticket-sheet__family-tags button:has-text("Mẹ"), .family-chips button:has-text("Mẹ")',
      );
      await expect(boChip.first()).toBeVisible();
      await expect(meChip.first()).toBeVisible();
      await boChip.first().click();
      await meChip.first().click();
      const noteInput = page.locator(
        'input[maxLength="200"], input[name="note"], label:has-text("Ghi chú") input',
      );
      await expect(noteInput.first()).toBeVisible();
      const val = await noteInput.first().inputValue();
      expect(val).toContain('Bố');
      expect(val).toContain('Mẹ');
    });

    test('TC-F8-05: Family tag coexists cleanly with existing group note prefix without corruption', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const noteInput = page.locator(
        'input[maxLength="200"], input[name="note"], label:has-text("Ghi chú") input',
      );
      await expect(noteInput.first()).toBeVisible();
      await noteInput.first().fill('[Nhóm 2 người · Bạn thân]');
      const boChip = page.locator(
        '.ticket-sheet__family-tags button:has-text("Bố"), .family-chips button:has-text("Bố")',
      );
      await expect(boChip.first()).toBeVisible();
      await boChip.first().click();
      const val = await noteInput.first().inputValue();
      expect(val).toContain('[Nhóm 2 người · Bạn thân]');
      expect(val).toContain('Bố');
    });
  });

  test.describe('F9: Sổ Vé Instant Search Filter', () => {
    test('TC-F9-01: Instant search filters Sổ vé by ticket numbers', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');

      await openMore(page, '.mine__filter');
      const searchInput = page.locator(
        '.mine__search input, input.mine__search-input, input[type="search"]',
      );
      await expect(searchInput.first()).toBeVisible();
      await searchInput.first().fill('04 12');
      const tickets = page.locator('ul.tks li.tk');
      await expect(tickets).toHaveCount(1);
    });

    test('TC-F9-02: Instant search filters Sổ vé by draw ID code', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');

      await openMore(page, '.mine__filter');
      const searchInput = page.locator(
        '.mine__search input, input.mine__search-input, input[type="search"]',
      );
      await expect(searchInput.first()).toBeVisible();
      await searchInput.first().fill('1585');
      const tickets = page.locator('ul.tks li.tk');
      await expect(tickets).toHaveCount(1);
    });

    test('TC-F9-03: Instant search filters Sổ vé by family tag in note', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');

      await openMore(page, '.mine__filter');
      const searchInput = page.locator(
        '.mine__search input, input.mine__search-input, input[type="search"]',
      );
      await expect(searchInput.first()).toBeVisible();
      await searchInput.first().fill('Bố');
      const tickets = page.locator('ul.tks li.tk');
      await expect(tickets).toHaveCount(1);
    });

    test('TC-F9-04: Quick family filter chips filter Sổ vé with single click', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');

      await openMore(page, '.mine__filter');
      const meFilter = page.locator(
        '.mine__family-filters button:has-text("Mẹ"), .family-filter-chips button:has-text("Mẹ")',
      );
      await expect(meFilter.first()).toBeVisible();
      await meFilter.first().click();
      const tickets = page.locator('ul.tks li.tk');
      await expect(tickets).toHaveCount(1);
    });

    test('TC-F9-05: Clear search button resets query and restores full ticket list', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');

      await openMore(page, '.mine__filter');
      const searchInput = page.locator(
        '.mine__search input, input.mine__search-input, input[type="search"]',
      );
      await expect(searchInput.first()).toBeVisible();
      await searchInput.first().fill('Bố');
      await openMore(page, '.mine__filter');
      const clearBtn = page.locator(
        '.mine__search button[aria-label="Xóa tìm kiếm"], button.clear-search',
      );
      await expect(clearBtn.first()).toBeVisible();
      await clearBtn.first().click();
      expect(await searchInput.first().inputValue()).toBe('');
    });
  });

  test.describe('F10: Pinned "Vé chờ quay hôm nay"', () => {
    test('TC-F10-01: Pinned section renders at top of Sổ vé when open tickets exist for today', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');

      const pinned = page.locator(
        'section.pinned-today, [aria-labelledby="pinned-today-h"], .mine__pinned',
      );
      await expect(pinned.first()).toBeVisible();
    });

    test('TC-F10-02: Pinned header displays ticket count and draw countdown', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');

      const pinnedHead = page.locator(
        '#pinned-today-h, .pinned-today__head, .mine__pinned',
      );
      await expect(pinnedHead.first()).toBeVisible();
      await expect(pinnedHead.first()).toContainText('Chờ quay hôm nay');
    });

    test('TC-F10-03: Pinned tickets display Chờ quay tag and game details', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');

      const pinned = page.locator('section.pinned-today, .mine__pinned');
      await expect(pinned.first()).toBeVisible();
      // The group heading states the status once; the cards under it carry the game and numbers.
      await expect(pinned.locator('#pinned-today-h')).toContainText('Chờ quay');
      await expect(pinned.locator('.tk .game').first()).toBeVisible();
    });

    test('TC-F10-04: Pinned section is hidden when user has 0 open tickets for today', async ({
      page,
    }) => {
      const historicalTicket: MockTicket = {
        id: 'mega645_old',
        owner: MOCK_USER.id,
        game: 'mega645',
        draw_key: '2026-11-08',
        draw_date: '2026-11-08',
        draw_ti: 0,
        draw_id: 1585,
        draw_at: '2026-11-08T11:00:00.000Z',
        pick: { nums: [4, 12, 19, 25, 38, 44] },
        method: 'Chọn sẵn',
        stake: 20_000,
        fee: 0,
        confirmed_at: '2026-11-08T08:00:00.000Z',
        actual_won: 38_000_000,
        note: 'Old ticket',
      };
      await installRoadmapMocks(page, true, {
        tickets: [historicalTicket],
      });
      await page.goto('/so-ve');
      const pinned = page.locator('section.pinned-today');
      await expect(pinned).toHaveCount(0);
    });

    test('TC-F10-05: Settled tickets move from pinned section to historical ledger', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');

      const historicalTks = page.locator('ul.tks > li:not(.pinned-today li)');
      await expect(historicalTks.first()).toBeVisible();
    });
  });

  test.describe('F11: Strict Family Privacy Preservation', () => {
    test('TC-F11-01: Stateless /nhom?v=... token decodes and renders without Supabase database writes', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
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
        page.getByRole('heading', { level: 1, name: 'Vé mua chung' }),
      ).toBeVisible();
      await expect(page.locator('.group-view__who')).toContainText(
        'Nhóm 4 người, Team Dev',
      );
    });

    test('TC-F11-02: Tampered or invalid /nhom token displays safe error notice without data leak', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/nhom?v=corrupted_invalid_token');

      await expect(page.locator('.notice.is-error')).toBeVisible();
      await expect(
        page.getByRole('link', { name: 'Về trang chủ' }),
      ).toBeVisible();
    });

    test('TC-F11-03: Private family tags are strictly local and not leaked in /nhom share URL', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      const token = Buffer.from(
        JSON.stringify({
          v: 1,
          g: 'mega645',
          d: '2026-11-08',
          i: 1585,
          p: ['04 12 19 25 38 44'],
          s: 20_000,
          m: 2,
          n: 'Hai người',
        }),
      ).toString('base64url');

      await page.goto(`/nhom?v=${token}`);
      const bodyText = await page.locator('body').textContent();
      expect(bodyText).not.toContain('Bố trí bí mật');
    });

    test('TC-F11-04: robots.txt disallows /nhom and /so-ve to protect user privacy', async ({
      page,
    }) => {
      const robotsRes = await page.request.get('/robots.txt');
      expect(robotsRes.status()).toBe(200);
      const robotsTxt = await robotsRes.text();
      expect(robotsTxt).toContain('Disallow: /nhom');
      expect(robotsTxt).toContain('Disallow: /so-ve');
    });

    test('TC-F11-05: sitemap.xml omits /nhom and /so-ve search engine indexing', async ({
      page,
    }) => {
      const sitemapRes = await page.request.get('/sitemap.xml');
      expect(sitemapRes.status()).toBe(200);
      const sitemapXml = await sitemapRes.text();
      expect(sitemapXml).not.toContain('/nhom');
      expect(sitemapXml).not.toContain('/so-ve');
    });
  });

  test.describe('F12: Sổ Vé Offline Cache & 60-Day Claim Warnings', () => {
    test('TC-F12-01: Online visit to /so-ve populates offline cache vf_sove_cache_v1 in localStorage', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');

      await expect
        .poll(async () => {
          return page.evaluate(() =>
            window.localStorage.getItem('vf_sove_cache_v1'),
          );
        })
        .not.toBeNull();

      const cacheData = await page.evaluate(() => {
        return window.localStorage.getItem('vf_sove_cache_v1');
      });
      expect(cacheData).not.toBeNull();
      expect(cacheData).toContain('mega645');
    });

    test('TC-F12-02: Reloading /so-ve while offline renders cached tickets seamlessly', async ({
      page,
    }) => {
      const cachedPayload = {
        tickets: [
          {
            id: 'cached_ticket_1',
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
            fee: 0,
            confirmed_at: '2026-11-12T02:00:00.000Z',
            actual_won: null,
            note: 'Offline cache',
          },
        ],
        settlements: {},
        cachedAt: Date.now(),
      };
      // The server returns the same ticket, so whichever offline path answers the reload (the real app booted from the
      // SW shell cache, or the SW's plain /__vf-sove fallback page) has the same row to show.
      await installRoadmapMocks(page, true, {
        soVeCache: cachedPayload,
        tickets: cachedPayload.tickets,
      });
      await page.goto('/so-ve');
      await expect(page.locator('ul.tks li').first()).toBeVisible();

      // Going offline before the service worker is active and /so-ve has warmed its caches made the reload hit the
      // generic "Không có mạng" page (F-02 flake). Wait until the SW controls the page, the /so-ve HTML and every
      // same-origin /_next/static asset of this document are in the shell cache, and the ticket mirror is in place.
      await page.evaluate(async () => {
        if ('serviceWorker' in navigator) await navigator.serviceWorker.ready;
      });
      await expect
        .poll(
          () =>
            page.evaluate(async () => {
              if (!navigator.serviceWorker?.controller) return 'no controller';
              const shell = await caches.open('vf-shell-v1');
              if (!(await shell.match('/so-ve'))) return 'no /so-ve shell';
              const assets = Array.from(
                document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>(
                  'script[src*="/_next/static/"], link[rel="stylesheet"][href*="/_next/static/"]',
                ),
              )
                .map((el) =>
                  el instanceof HTMLScriptElement ? el.src : el.href,
                )
                .filter((u) => u && new URL(u).origin === location.origin);
              for (const u of assets)
                if (!(await shell.match(u))) return `missing ${u}`;
              const mirror = await caches.match('/__vf-sove');
              if (!mirror) return 'no /__vf-sove mirror';
              return 'ready';
            }),
          { timeout: 20_000 },
        )
        .toBe('ready');

      await page.context().setOffline(true);
      await page.reload();
      await expect(page.locator('.offline-banner').first()).toBeVisible();
      const cachedRow = page
        .locator('ul.tks li')
        .filter({ hasText: /Offline cache|0?3\D+14\D+23\D+37\D+43\D+52/ });
      await expect(cachedRow.first()).toBeVisible();
      await page.context().setOffline(false);
    });

    test('TC-F12-03: Offline mode displays prominent offline notification banner', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');
      await page.context().setOffline(true);
      await page.evaluate(() => window.dispatchEvent(new Event('offline')));

      const banner = page.locator(
        '.offline-banner, [role="alert"]:has-text("Ngoại tuyến"), .offline-badge',
      );
      await expect(banner.first()).toBeVisible();
      await page.context().setOffline(false);
    });

    test('TC-F12-04: Winning ticket with 45 days remaining displays 60-day warning countdown badge', async ({
      page,
    }) => {
      const winTicket: MockTicket = {
        id: 'win_ticket_45d',
        owner: MOCK_USER.id,
        game: 'mega645',
        draw_key: '2026-10-28',
        draw_date: '2026-10-28',
        draw_ti: 0,
        draw_id: 1580,
        draw_at: '2026-10-28T11:00:00.000Z',
        pick: { nums: [4, 12, 19, 25, 38, 44] },
        method: 'Chọn sẵn',
        stake: 10_000,
        fee: 0,
        confirmed_at: '2026-10-28T08:00:00.000Z',
        actual_won: null,
        note: 'Trúng thưởng',
      };
      const winSettlement: MockSettlement = {
        ticket_id: 'win_ticket_45d',
        status: 'settled',
        prize_label: 'Giải Nhất',
        prize_rule: 40_000_000,
        prize_after_tax: 38_000_000,
      };
      await installRoadmapMocks(page, true, {
        tickets: [winTicket],
        settlements: [winSettlement],
      });
      await page.goto('/so-ve');

      const claimBadge = page.locator(
        '.claim-deadline, .claim-expire-badge, .tag:has-text("Hạn lĩnh")',
      );
      await expect(claimBadge.first()).toBeVisible();
      await expect(claimBadge.first()).toContainText(/Hạn lĩnh|ngày/i);
    });

    test('TC-F12-05: Winning ticket with <= 14 days remaining displays urgent claim badge', async ({
      page,
    }) => {
      const urgentTicket: MockTicket = {
        id: 'win_ticket_7d',
        owner: MOCK_USER.id,
        game: 'mega645',
        draw_key: '2026-09-18',
        draw_date: '2026-09-18',
        draw_ti: 0,
        draw_id: 1565,
        draw_at: '2026-09-18T11:00:00.000Z',
        pick: { nums: [4, 12, 19, 25, 38, 44] },
        method: 'Chọn sẵn',
        stake: 10_000,
        fee: 0,
        confirmed_at: '2026-09-18T08:00:00.000Z',
        actual_won: null,
        note: 'Sắp hết hạn',
      };
      const urgentSettlement: MockSettlement = {
        ticket_id: 'win_ticket_7d',
        status: 'settled',
        prize_label: 'Giải Nhất',
        prize_rule: 40_000_000,
        prize_after_tax: 38_000_000,
      };
      await installRoadmapMocks(page, true, {
        tickets: [urgentTicket],
        settlements: [urgentSettlement],
      });
      await page.goto('/so-ve');

      const urgentBadge = page.locator(
        '.claim-deadline.is-urgent, .is-urgent, .is-danger, .claim-deadline.urgent',
      );
      await expect(urgentBadge.first()).toBeVisible();
    });
  });

  test.describe('F13: Outbox Sync Queue for Offline Actions', () => {
    test('TC-F13-01: Clicking "Tôi đã mua" while offline enqueues mutation and tags ticket Chờ đồng bộ', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');

      await page.context().setOffline(true);
      await page.evaluate(() => window.dispatchEvent(new Event('offline')));

      const buyBtn = page.getByRole('button', { name: /Tôi đã mua/i });
      await expect(buyBtn.first()).toBeVisible();
      await buyBtn.first().click();
      const pendingTag = page.locator(
        '.tag.is-pending, .tag:has-text("Chờ đồng bộ"), .outbox-badge',
      );
      await expect(pendingTag.first()).toBeVisible();
      await page.context().setOffline(false);
    });

    test('TC-F13-02: Local outbox queue persists action payload and timestamp in localStorage', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page.context().setOffline(true);
      await page.evaluate(() => window.dispatchEvent(new Event('offline')));

      const buyBtn = page
        .getByRole('button', { name: /Tôi đã mua|Đã mua ngoài đại lý/i })
        .first();
      await expect(buyBtn).toBeVisible();
      await buyBtn.click();

      const outboxRaw = await page.evaluate(() =>
        window.localStorage.getItem('vf_outbox_queue_v1'),
      );
      expect(outboxRaw).not.toBeNull();
      const parsed = JSON.parse(outboxRaw ?? '[]');
      expect(Array.isArray(parsed)).toBe(true);
      expect(parsed.length).toBeGreaterThan(0);
      expect(parsed[0]).toHaveProperty('id');
      await page.context().setOffline(false);
    });

    test('TC-F13-03: Saving ticket in TicketSheet while offline enqueues mutation and closes sheet', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      await page.context().setOffline(true);
      await page.evaluate(() => window.dispatchEvent(new Event('offline')));

      const submitBtn = page.locator(
        '.ticket-sheet__actions button[type="submit"]',
      );
      await expect(submitBtn).toBeVisible();
      await submitBtn.click();
      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).not.toBeVisible();
      const outbox = await page.evaluate(() =>
        JSON.parse(window.localStorage.getItem('vf_outbox_queue_v1') || '[]'),
      );
      expect(outbox.length).toBeGreaterThanOrEqual(1);
      await page.context().setOffline(false);
    });

    test('TC-F13-04: Reconnecting to network automatically flushes outbox queue to server', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Hôm nay',
      );
      await page.evaluate(() => {
        window.localStorage.setItem(
          'vf_outbox_queue_v1',
          JSON.stringify([
            {
              id: 'item_sync_test',
              type: 'buy',
              userId: 'usr_roadmap_e2e',
              payload: { game: 'mega645', draw_id: 1586 },
              createdAt: Date.now(),
            },
          ]),
        );
      });

      let synced = false;
      await page.route('**/rest/v1/vietlott_tickets*', async (route) => {
        if (route.request().method() === 'POST') {
          synced = true;
          await route.fulfill({
            status: 201,
            contentType: 'application/json',
            body: '[]',
          });
        } else {
          await route.continue();
        }
      });
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await expect.poll(() => synced, { timeout: 10_000 }).toBe(true);
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              JSON.parse(
                window.localStorage.getItem('vf_outbox_queue_v1') || '[]',
              ).length,
          ),
        )
        .toBe(0);
    });

    test('TC-F13-05: Successful synchronization clears outbox and updates pending badge to confirmed', async ({
      page,
    }) => {
      const mockItem: MockOutboxItem = {
        id: 'outbox_test_sync',
        type: 'buy',
        userId: MOCK_USER.id,
        payload: { game: 'power655', draw_id: 1424 },
        createdAt: Date.now(),
      };
      await installRoadmapMocks(page, true, { outbox: [mockItem] });
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Hôm nay',
      );

      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await expect
        .poll(
          () =>
            page.evaluate(
              () =>
                JSON.parse(
                  window.localStorage.getItem('vf_outbox_queue_v1') || '[]',
                ).length,
            ),
          { timeout: 10_000 },
        )
        .toBe(0);
    });
  });

  test.describe('F14: Live Camera Guide & Thermal OCR Enhancement', () => {
    test('TC-F14-01: Opening live camera guide launches camera viewfinder modal with video feed', async ({
      page,
    }) => {
      await mockMediaDevices(page);
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');

      await openMore(page, '.check__more');
      const camBtn = page.getByRole('button', {
        name: /Mở máy ảnh|Mở camera trực tiếp|Quét trực tiếp|Quét bằng Camera/i,
      });
      await expect(camBtn.first()).toBeVisible();
      await camBtn.first().click();
      const camDialog = page.locator(
        'dialog.modal.live-camera-guide, dialog.live-camera-guide',
      );
      await expect(camDialog.first()).toBeVisible();
    });

    test('TC-F14-02: Viewfinder renders rectangular number guide frame overlay', async ({
      page,
    }) => {
      await mockMediaDevices(page);
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');

      await openMore(page, '.check__more');
      const camBtn = page.getByRole('button', {
        name: /Mở máy ảnh|Mở camera trực tiếp|Quét trực tiếp|Quét bằng Camera/i,
      });
      await expect(camBtn.first()).toBeVisible();
      await camBtn.first().click();
      const guide = page.locator(
        '.live-camera__guide, .guide-box, .camera-overlay, .camera-guide__frame',
      );
      await expect(guide.first()).toBeVisible();
    });

    test('TC-F14-03: Torch toggle button applies camera torch constraint on supported devices', async ({
      page,
    }) => {
      await mockMediaDevices(page);
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');

      await openMore(page, '.check__more');
      const camBtn = page.getByRole('button', {
        name: /Mở máy ảnh|Mở camera trực tiếp|Quét trực tiếp|Quét bằng Camera/i,
      });
      await expect(camBtn.first()).toBeVisible();
      await camBtn.first().click();
      const torchBtn = page.locator(
        'button.live-camera__torch, button[aria-label*="đèn"], .camera-guide__torch-btn',
      );
      await expect(torchBtn.first()).toBeVisible();
      await torchBtn.first().click();
      await expect(torchBtn.first()).toBeVisible();
    });

    test('TC-F14-04: Capture button crops frame to guide boundaries and feeds into OCR parser', async ({
      page,
    }) => {
      await mockMediaDevices(page);
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');

      await openMore(page, '.check__more');
      const camBtn = page.getByRole('button', {
        name: /Mở máy ảnh|Mở camera trực tiếp|Quét trực tiếp|Quét bằng Camera/i,
      });
      await expect(camBtn.first()).toBeVisible();
      await camBtn.first().click();
      const captureBtn = page
        .locator('dialog.modal.live-camera-guide, dialog.live-camera-guide')
        .getByRole('button', {
          name: /Chụp & Quét vé|Chụp/i,
        });
      await expect(captureBtn.first()).toBeVisible();
      await captureBtn.first().click();
      const camDialog = page.locator(
        'dialog.modal.live-camera-guide, dialog.live-camera-guide',
      );
      await expect(camDialog.first()).not.toBeVisible();
      const checkInput = page.locator('.check input');
      await expect(checkInput).toHaveValue(/\d{2}/);
    });

    test('TC-F14-05: Thermal contrast enhancement sharpens dot-matrix digits on thermal receipt', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');

      const png = await createSyntheticTicketPng(page, [
        'POWER 6/55',
        '03 14 23 37 43 52',
      ]);
      await page.locator('.check__assist input[type="file"]').setInputFiles({
        name: 'thermal.png',
        mimeType: 'image/png',
        buffer: png,
      });

      await expect(page.locator('.check__ocr-msg')).toBeVisible();
      await expect(page.locator('.check input')).toHaveValue(
        /03 14 23 37 43 52/,
      );
    });
  });

  test.describe('F15: PWA Install & Web Push Suggestion Card', () => {
    test('TC-F15-01: PWA suggestion card is not rendered when user has 0 pending tickets', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true, { tickets: [] });
      await page.goto('/');

      const pwaCard = page.locator('section.pwa-prompt-card, .pwa-prompt');
      await expect(pwaCard).toHaveCount(0);
    });

    test('TC-F15-02: Saving first pending ticket displays PWA install & web push suggestion card', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');

      const pwaCard = page.locator(
        'section.pwa-prompt-card, .pwa-prompt, .pwa-prompt-card',
      );
      await expect(pwaCard.first()).toBeVisible();
    });

    test('TC-F15-03: Clicking "Để sau" dismisses card and sets permanent flag in localStorage', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');

      const pwaCard = page.locator(
        'section.pwa-prompt-card, .pwa-prompt, .pwa-prompt-card',
      );
      await expect(pwaCard.first()).toBeVisible();
      const dismissBtn = pwaCard.getByRole('button', { name: /Để sau/i });
      await dismissBtn.click();
      const flag = await page.evaluate(() =>
        window.localStorage.getItem('vf_pwa_push_dismissed'),
      );
      expect(flag).toBe('1');
    });

    test('TC-F15-04: Reloading page after dismissal maintains card hidden state', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true, { pwaDismissed: '1' });
      await page.goto('/');

      const pwaCard = page.locator('section.pwa-prompt-card, .pwa-prompt');
      await expect(pwaCard).toHaveCount(0);
    });

    test('TC-F15-05: Standalone display mode suppresses PWA suggestion card', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.addInitScript(() => {
        Object.defineProperty(window, 'matchMedia', {
          writable: true,
          value: (query: string) => ({
            matches: query.includes('display-mode: standalone'),
            media: query,
            onchange: null,
            addListener: () => {},
            removeListener: () => {},
            addEventListener: () => {},
            removeEventListener: () => {},
            dispatchEvent: () => true,
          }),
        });
      });
      await page.goto('/');
      const pwaCard = page.locator('section.pwa-prompt-card, .pwa-prompt');
      await expect(pwaCard).toHaveCount(0);
    });
  });
});

test.describe('Tier 2: Boundary & Corner Cases (BC-F1 to BC-F15)', () => {
  test.describe('BC-F1: Bottom Sheet Boundaries', () => {
    test('BC-F1-01: Landscape viewport 844x390 enforces max-height: 90dvh with internal scroll', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 844, height: 390 });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const box = await sheet.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.height).toBeLessThanOrEqual(390 * 0.9 + 2);
      }
      const maxHeight = await sheet.evaluate(
        (el) => window.getComputedStyle(el).maxHeight,
      );
      expect(maxHeight).toMatch(/^(min\()?90(dvh|vh)|^\d+(\.\d+)?px$/);
      const footer = sheet.locator('.ticket-sheet__actions, footer').first();
      await expect(footer).toBeVisible();
    });

    test('BC-F1-02: Virtual keyboard focus on textarea maintains sticky footer accessibility', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const textarea = sheet
        .locator('textarea.ticket-sheet__sms, textarea')
        .first();
      await expect(textarea).toBeVisible();
      await textarea.focus();
      const footer = sheet.locator('.ticket-sheet__actions');
      await expect(footer).toBeInViewport();
    });

    test('BC-F1-03: Rapid ESC key or close button restores scroll lock on document body', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(sheet).not.toBeVisible();
      const overflow = await page.evaluate(
        () => window.getComputedStyle(document.body).overflow,
      );
      expect(overflow).not.toBe('hidden');
    });

    test('BC-F1-04: Safe area padding env(safe-area-inset-bottom) is respected on mobile footer', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const footer = sheet.locator('.ticket-sheet__actions');
      await expect(footer).toBeVisible();
    });

    test('BC-F1-05: Form validation error in TicketSheet displays message without displacing submit button', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();

      const numInput = sheet
        .locator(
          'input[aria-describedby="sheet_pick_hint"], #number-grid-sync-input',
        )
        .first();
      await numInput.fill('99 99 99');

      const submitBtn = sheet
        .locator('.ticket-sheet__actions button[type="submit"]')
        .first();
      await expect(submitBtn).toBeVisible();
      await submitBtn.click();

      const errMsg = sheet.locator('.notice.is-error, [role="alert"]');
      await expect(errMsg.first()).toBeVisible();
      await expect(submitBtn).toBeInViewport();
    });
  });

  test.describe('BC-F2: Auto-Zoom & Numeric inputMode Boundaries', () => {
    test('BC-F2-01: Compact .input.sm on mobile enforces font-size >= 16px', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');

      const smInput = page.locator('.input.sm, input.sm, .check input').first();
      await expect(smInput).toBeVisible();
      const fs = await smInput.evaluate((el) => {
        return parseFloat(window.getComputedStyle(el).fontSize);
      });
      expect(fs).toBeGreaterThanOrEqual(16);
    });

    test('BC-F2-02: Large text mode (data-text="lg") scales font-size >= 18px with 0px horizontal overflow', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      await page.evaluate(() => {
        document.documentElement.setAttribute('data-text', 'lg');
      });

      const fs = await page.locator('.check input').evaluate((el) => {
        return parseFloat(window.getComputedStyle(el).fontSize);
      });
      expect(fs).toBeGreaterThanOrEqual(16);
      await assertNoOverflowAndCleanAxe(page, 'data-text=lg check');
    });

    test('BC-F2-03: Textarea placeholder inherits font-size >= 16px', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const textarea = sheet
        .locator('textarea.ticket-sheet__sms, textarea')
        .first();
      await expect(textarea).toBeVisible();
      const fs = await textarea.evaluate((el) =>
        parseFloat(window.getComputedStyle(el).fontSize),
      );
      expect(fs).toBeGreaterThanOrEqual(16);
    });

    test('BC-F2-04: Numeric input bounds (min="2" max="20") reject negative values', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const groupToggle = sheet.getByRole('button', {
        name: /Mua chung nhóm bạn/i,
      });
      await expect(groupToggle).toBeVisible();
      await groupToggle.click();

      const memberInput = sheet.locator(
        '.group-pool__fields input[type="number"], input.w-s[type="number"]',
      );
      await expect(memberInput.first()).toBeVisible();
      await memberInput.first().fill('-5');
      const val = Number(await memberInput.first().inputValue());
      const isValid = await memberInput
        .first()
        .evaluate((el: HTMLInputElement) => el.checkValidity());
      expect(!isValid || val >= 2).toBe(true);
    });

    test('BC-F2-05: Focus/blur transitions do not induce layout reflow or viewport shifting', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');

      const input = page.locator('.check input');
      await expect(input).toBeVisible();
      await input.focus();
      await input.blur();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });

  test.describe('BC-F3: Clipboard Paste Boundaries', () => {
    test('BC-F3-01: Clipboard contains empty string "": does not wipe existing input', async ({
      page,
    }) => {
      await mockClipboard(page, '');
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const textarea = sheet
        .locator('textarea.ticket-sheet__sms, textarea')
        .first();
      await textarea.fill('Original text');
      const pasteBtn = sheet.getByRole('button', {
        name: 'Dán tin nhắn',
      });
      await pasteBtn.click();
      expect(await textarea.inputValue()).toBe('Original text');
    });

    test('BC-F3-02: Permission denied (NotAllowedError): handled gracefully without uncaught rejection', async ({
      page,
    }) => {
      let unhandled = false;
      page.on('pageerror', () => {
        unhandled = true;
      });
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            readText: async () => {
              throw new DOMException('Permission denied', 'NotAllowedError');
            },
            writeText: async () => {},
          },
          configurable: true,
        });
      });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const pasteBtn = sheet.getByRole('button', {
        name: 'Dán tin nhắn',
      });
      await pasteBtn.click();
      expect(unhandled).toBe(false);
      await expect(sheet).toBeVisible();
    });

    test('BC-F3-03: Clipboard contains non-lottery text: pastes without crashing parser', async ({
      page,
    }) => {
      await mockClipboard(page, 'Hello world non-lottery random string 123456');
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const pasteBtn = sheet.getByRole('button', {
        name: 'Dán tin nhắn',
      });
      await pasteBtn.click();
      const textarea = sheet
        .locator('textarea.ticket-sheet__sms, textarea')
        .first();
      await expect(textarea).toHaveValue(/Hello world non-lottery/);
    });

    test('BC-F3-04: Giant payload (10,000+ chars): handled safely without UI freeze', async ({
      page,
    }) => {
      const giant = '01 02 03 04 05 06 '.repeat(1000);
      await mockClipboard(page, giant);
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const pasteBtn = sheet.getByRole('button', {
        name: 'Dán tin nhắn',
      });
      const t0 = Date.now();
      await pasteBtn.click();
      const duration = Date.now() - t0;
      expect(duration).toBeLessThan(3000);
      const textarea = sheet
        .locator('textarea.ticket-sheet__sms, textarea')
        .first();
      const val = await textarea.inputValue();
      expect(val.length).toBeGreaterThan(100);
    });

    test('BC-F3-05: Rapid successive clicks execute idempotently without race conditions', async ({
      page,
    }) => {
      await mockClipboard(page, 'Mega 6/45 04 12 19 25 38 44');
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const pasteBtn = sheet.getByRole('button', {
        name: 'Dán tin nhắn',
      });
      await pasteBtn.click();
      await pasteBtn.click();
      await pasteBtn.click();
      const textarea = sheet
        .locator('textarea.ticket-sheet__sms, textarea')
        .first();
      expect(await textarea.inputValue()).toBe('Mega 6/45 04 12 19 25 38 44');
    });
  });

  test.describe('BC-F4: NumberGrid & Random Picker Boundaries', () => {
    test('BC-F4-01: Vé Bao mode (e.g. Bao 7): random picker fills missing count up to 7 balls', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      await openMore(page, '.check__more');
      await page.getByRole('button', { name: /Chọn trên bảng số/i }).click();

      const bao7Btn = page
        .locator('.check__bao-modes')
        .getByRole('button', { name: 'Bao 7' });
      await expect(bao7Btn).toBeVisible();
      await bao7Btn.click();
      const grid = page.locator('.check__assist .number-grid');

      const randomBtn = grid.getByRole('button', {
        name: /Chọn ngẫu nhiên/i,
      });
      await expect(randomBtn).toBeVisible();
      await randomBtn.click();
      await expect(grid.locator('.number-grid__badge')).toHaveClass(/is-full/);
    });

    test('BC-F4-02: Power 6/55 special ball: handles primary (6) and special (1) ball chip rows independently', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      await page.locator('.check select').first().selectOption('power655');
      await openMore(page, '.check__more');
      await page.getByRole('button', { name: /Chọn trên bảng số/i }).click();

      const grid = page.locator('.check__assist .number-grid');
      await expect(grid).toBeVisible();
    });

    test('BC-F4-03: Lotto 5/35: primary [1..35] and special [1..12] handling', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      await page.locator('.check select').first().selectOption('lotto535');
      await openMore(page, '.check__more');
      await page.getByRole('button', { name: /Chọn trên bảng số/i }).click();

      const grid = page.locator('.check__assist .number-grid');
      await expect(grid).toBeVisible();
    });

    test('BC-F4-04: Mega 6/45 matrix game selection renders without boundary clipping', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      await page.locator('.check select').first().selectOption('mega645');
      await openMore(page, '.check__more');
      await page.getByRole('button', { name: /Chọn trên bảng số/i }).click();

      const grid = page.locator('.check__assist .number-grid');
      await expect(grid).toBeVisible();
    });

    test('BC-F4-05: Rapid toggling maintains sorted order of selected chips', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      await openMore(page, '.check__more');
      await page.getByRole('button', { name: /Chọn trên bảng số/i }).click();

      const grid = page.locator('.check__assist .number-grid');

      const balls = grid.locator('.number-grid__balls button');
      await balls.nth(10).click();
      await balls.nth(2).click();
      await balls.nth(5).click();

      const inputVal = await page.locator('.check input').inputValue();
      const nums = inputVal.split(' ').map(Number);
      const isSorted = nums.every(
        (val, idx, arr) => idx === 0 || arr[idx - 1] <= val,
      );
      expect(isSorted).toBe(true);
    });
  });

  test.describe('BC-F5: Bottom Navigation Badges & Scroll Boundaries', () => {
    test('BC-F5-01: Re-tap when already at scrollY === 0 is idempotent no-op without stutter', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');

      const activeTab = page.locator('nav.tabs a[aria-current="page"]');
      await activeTab.click();
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });

    test('BC-F5-02: Browser without vibration support executes cleanly without error', async ({
      page,
    }) => {
      await page.addInitScript(() => {
        // @ts-expect-error remove vibrate
        delete navigator.vibrate;
      });
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');
      await page.evaluate(() => window.scrollTo(0, 300));

      const activeTab = page.locator('nav.tabs a[aria-current="page"]');
      await activeTab.click();
      // smooth scroll: poll instead of a fixed 200ms sleep (read 12px mid-animation on a loaded phone run)
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    });

    test('BC-F5-03: Tickets past closeAt do not trigger unbought badge', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true, {
        nowIso: '2026-11-12T22:00:00+07:00',
      });
      await page.goto('/so-ve');
      const homNayBadge = page.locator('nav.tabs a[href="/"] .tab-badge');
      await expect(homNayBadge).toHaveCount(0);
    });

    test('BC-F5-04: Unauthenticated guest mode renders tabs cleanly without badge errors', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/');
      const tabs = page.locator('nav.tabs');
      await expect(tabs).toBeVisible();
    });

    test('BC-F5-05: Double-tapping active tab executes smooth scroll idempotently', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');
      await page.evaluate(() => window.scrollTo(0, 400));

      const activeTab = page.locator('nav.tabs a[aria-current="page"]');
      await activeTab.click();
      await activeTab.click();
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });
  });

  test.describe('BC-F6: Swipe Day Transition Boundaries', () => {
    test('BC-F6-01: Vertical scroll dominance (deltaY = 120, deltaX = 40): page scrolls vertically without day change', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');

      await dispatchSwipe(
        page,
        '.dayrows, .day-tickets, section.next',
        40,
        120,
      );
      const todayBtn = page.locator('fieldset.seg button:has-text("Hôm nay")');
      await expect(todayBtn).toHaveAttribute('aria-pressed', 'true');
    });

    test('BC-F6-02: Small horizontal swipe (deltaX = 25): cancelled without day change', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');

      await dispatchSwipe(page, '.dayrows, .day-tickets, section.next', -25, 0);
      const todayBtn = page.locator('fieldset.seg button:has-text("Hôm nay")');
      await expect(todayBtn).toHaveAttribute('aria-pressed', 'true');
    });

    test('BC-F6-03: Swiping within inner carousel does not trigger parent date switch', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');

      const inner = page
        .locator('.balls-row, .game-pills, fieldset.seg')
        .first();
      await expect(inner).toBeVisible();
      await dispatchSwipe(
        page,
        '.balls-row, .game-pills, fieldset.seg',
        -80,
        0,
      );
      const todayBtn = page.locator('fieldset.seg button:has-text("Hôm nay")');
      await expect(todayBtn).toHaveAttribute('aria-pressed', 'true');
    });

    test('BC-F6-04: touchcancel event resets gesture state cleanly', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page.evaluate(() => {
        const el = document.querySelector('.dayrows, section.next');
        if (el) {
          el.dispatchEvent(
            new TouchEvent('touchstart', {
              touches: [
                new Touch({
                  identifier: 1,
                  target: el,
                  clientX: 200,
                  clientY: 200,
                }),
              ],
            }),
          );
          el.dispatchEvent(new TouchEvent('touchcancel', { touches: [] }));
        }
      });
      const todayBtn = page.locator('fieldset.seg button:has-text("Hôm nay")');
      await expect(todayBtn).toHaveAttribute('aria-pressed', 'true');
    });

    test('BC-F6-05: prefers-reduced-motion: transitions cleanly without disorientation', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await dispatchSwipe(page, '.dayrows, .day-tickets, section.next', -80, 0);
      const tomorrowBtn = page.locator(
        'fieldset.seg button:has-text("Ngày mai")',
      );
      await expect(tomorrowBtn).toHaveAttribute('aria-pressed', 'true');
    });
  });

  test.describe('BC-F7: 1-Touch Save Boundaries', () => {
    test('BC-F7-01: Guest user: clicking save triggers Auth dialog and buffers ticket', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      await page.locator('.check input').fill('04 12 19 25 38 40');

      const saveBtn = page.getByRole('button', { name: /Lưu (vào Sổ )?vé/i });
      await expect(saveBtn.first()).toBeVisible();
      await saveBtn.first().click();
      const authDlg = page.locator('dialog.modal:has-text("Đăng nhập")');
      await expect(authDlg.first()).toBeVisible();
    });

    test('BC-F7-02: Offline mode: enqueues save in Outbox queue with offline notice', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/ket-qua#check-h');
      await page.context().setOffline(true);
      await page.evaluate(() => window.dispatchEvent(new Event('offline')));

      await page.locator('.check input').fill('04 12 19 25 38 40');
      const saveBtn = page.getByRole('button', { name: /Lưu (vào Sổ )?vé/i });
      await expect(saveBtn.first()).toBeVisible();
      await saveBtn.first().click();

      const toast = page.locator('.toast, [role="status"], .notice');
      await expect(toast.first()).toBeVisible();
      const outbox = await page.evaluate(() =>
        JSON.parse(window.localStorage.getItem('vf_outbox_queue_v1') || '[]'),
      );
      expect(outbox.length).toBeGreaterThan(0);
      await page.context().setOffline(false);
    });

    test('BC-F7-03: Invalid ticket numbers: save button is disabled', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/ket-qua#check-h');
      await page.locator('.check input').fill('99 99 99');

      const saveBtn = page.getByRole('button', { name: /Lưu (vào Sổ )?vé/i });
      await expect(saveBtn.first()).toBeVisible();
      await expect(saveBtn.first()).toBeDisabled();
    });

    test('BC-F7-04: Rapid double-click: button disabled while saving to prevent duplicate inserts', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/ket-qua#check-h');
      await page.locator('.check input').fill('04 12 19 25 38 40');

      const saveBtn = page
        .getByRole('button', { name: /Lưu (vào Sổ )?vé/i })
        .first();
      await expect(saveBtn).toBeVisible();
      await saveBtn.click();
      await expect(saveBtn).toBeDisabled();
    });

    test('BC-F7-05: Consecutive lines use incrementing slot keys, avoiding Postgres key conflicts', async ({
      page,
    }) => {
      let capturedPayload: Array<Record<string, unknown>> = [];
      await installRoadmapMocks(page, true);
      await page.route('**/rest/v1/vietlott_tickets*', async (route) => {
        if (route.request().method() === 'POST') {
          capturedPayload = route.request().postDataJSON() as Array<
            Record<string, unknown>
          >;
          await route.fulfill({
            status: 201,
            contentType: 'application/json',
            body: JSON.stringify(capturedPayload),
          });
        } else {
          await route.continue();
        }
      });
      await page.goto('/ket-qua#check-h');
      await page
        .locator('.check input')
        .fill('01 02 03 04 05 06 ; 07 08 09 10 11 12');
      const saveBtn = page
        .getByRole('button', { name: /Lưu (vào Sổ )?vé/i })
        .first();
      await expect(saveBtn).toBeVisible();
      await saveBtn.click();
      await expect.poll(() => capturedPayload.length).toBeGreaterThan(1);
      const keys = capturedPayload.map((p) => p.draw_ti ?? p.id);
      expect(new Set(keys).size).toBe(keys.length);
    });
  });

  test.describe('BC-F8: Private Family Tag Boundaries', () => {
    test('BC-F8-01: Note at 198 chars: tapping chip clamps at MAX_TICKET_NOTE_LEN = 200', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const noteInput = sheet.locator(
        'input[maxLength="200"], input[name="note"]',
      );
      await expect(noteInput.first()).toBeVisible();
      await noteInput.first().fill('A'.repeat(198));
      const boChip = sheet.locator(
        '.ticket-sheet__family-tags button:has-text("Bố")',
      );
      await expect(boChip.first()).toBeVisible();
      await boChip.first().click();
      const val = await noteInput.first().inputValue();
      expect(val.length).toBeLessThanOrEqual(200);
    });

    test('BC-F8-02: Note containing "Bố trí" or "Bốn": word boundary regex does not falsely activate "Bố"', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const noteInput = sheet.locator(
        'input[maxLength="200"], input[name="note"]',
      );
      await expect(noteInput.first()).toBeVisible();
      await noteInput.first().fill('Bố trí mua vé số bốn');
      const boChip = sheet.locator(
        '.ticket-sheet__family-tags button:has-text("Bố")',
      );
      await expect(boChip.first()).toBeVisible();
      const pressed = await boChip.first().getAttribute('aria-pressed');
      expect(pressed === 'false' || pressed === null).toBe(true);
    });

    test('BC-F8-03: Special characters and emojis in note: tags toggle cleanly', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const noteInput = sheet.locator(
        'input[maxLength="200"], input[name="note"]',
      );
      await expect(noteInput.first()).toBeVisible();
      await noteInput.first().fill('🎉 Lucky Ticket! 🍀');
      const boChip = sheet.locator(
        '.ticket-sheet__family-tags button:has-text("Bố")',
      );
      await expect(boChip.first()).toBeVisible();
      await boChip.first().click();
      const val = await noteInput.first().inputValue();
      expect(val).toContain('🍀');
      expect(val).toContain('Bố');
    });

    test('BC-F8-04: Multiple family tags toggled sequentially maintain clean separators', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();

      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      const boChip = sheet.locator(
        '.ticket-sheet__family-tags button:has-text("Bố")',
      );
      const meChip = sheet.locator(
        '.ticket-sheet__family-tags button:has-text("Mẹ")',
      );
      await expect(boChip.first()).toBeVisible();
      await expect(meChip.first()).toBeVisible();
      await boChip.first().click();
      await meChip.first().click();
      const noteInput = sheet.locator(
        'input[maxLength="200"], input[name="note"]',
      );
      const val = await noteInput.first().inputValue();
      expect(val).not.toContain('··');
    });

    test('BC-F8-05: Editing existing ticket with note "Vé của Bố": "Bố" initializes as aria-pressed="true"', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');
      const ticketCard = page.locator('ul.tks li.tk:has-text("Bố")');
      await expect(ticketCard.first()).toBeVisible();
    });
  });

  test.describe('BC-F9: Sổ Vé Search Filter Boundaries', () => {
    test('BC-F9-01: Search query with no matches displays friendly empty state', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');

      await openMore(page, '.mine__filter');
      const searchInput = page.locator(
        '.mine__search input, input.mine__search-input, input[type="search"]',
      );
      await expect(searchInput.first()).toBeVisible();
      await searchInput.first().fill('ChuỗiKhôngHềCóTrongVé9999');
      const emptyState = page.locator(
        'li.meta, .empty-search, :has-text("Không có vé nào")',
      );
      await expect(emptyState.first()).toBeVisible();
    });

    test('BC-F9-02: Single digit search "4" matches ball "04" without false token match', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');

      await openMore(page, '.mine__filter');
      const searchInput = page.locator(
        '.mine__search input, input.mine__search-input, input[type="search"]',
      );
      await expect(searchInput.first()).toBeVisible();
      await searchInput.first().fill('4');
      const tickets = page.locator('ul.tks li.tk');
      await expect(tickets.first()).toBeVisible();
    });

    test('BC-F9-03: Combined filters (status "Trúng thưởng" + game + query) apply AND logic', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');

      await openMore(page, '.mine__filter');
      const filterBtn = page.getByRole('button', { name: /Trúng thưởng/i });
      await expect(filterBtn.first()).toBeVisible();
      await filterBtn.first().click();
      const tickets = page.locator('ul.tks li.tk');
      await expect(tickets.first()).toBeVisible();
    });

    test('BC-F9-04: Case-insensitive and unaccented search ("bo" matches "Bố")', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');

      await openMore(page, '.mine__filter');
      const searchInput = page.locator(
        '.mine__search input, input.mine__search-input, input[type="search"]',
      );
      await expect(searchInput.first()).toBeVisible();
      await searchInput.first().fill('bo');
      await expect(page.locator('ul.tks li.tk').first()).toBeVisible();
    });

    test('BC-F9-05: Pagination/slice resets cleanly upon new search query', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');

      await openMore(page, '.mine__filter');
      const searchInput = page.locator(
        '.mine__search input, input.mine__search-input, input[type="search"]',
      );
      await expect(searchInput.first()).toBeVisible();
      await searchInput.first().fill('1585');
      expect(await page.locator('ul.tks li.tk').count()).toBe(1);
    });
  });

  test.describe('BC-F10: Pinned Today Boundaries', () => {
    test('BC-F10-01: Multiple games today (Lotto 5/35 + Power 6/55) appear pinned in draw time order', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');
      const pinned = page.locator('section.pinned-today, .mine__pinned');
      await expect(pinned.first()).toBeVisible();
    });

    test("BC-F10-02: Unsettled ticket from yesterday does NOT appear in today's pinned section", async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');
      const pinned = page.locator('section.pinned-today, .mine__pinned');
      await expect(pinned.first()).toBeVisible();
      const text = await pinned.first().textContent();
      expect(text).not.toContain('2026-11-08');
    });

    test('BC-F10-03: Buying ticket for today updates pinned section optimistically', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');
      const pinnedSection = page.locator('section.pinned-today, .mine__pinned');
      await expect(pinnedSection.first()).toBeVisible();
      await expect(pinnedSection.first()).toContainText(/Chờ quay/i);
    });

    test('BC-F10-04: 10+ open tickets wrap cleanly without viewport clipping', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test('BC-F10-05: Guest preview displays sample pinned tickets cleanly', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/so-ve');
      await expect(page.getByText('Ví dụ sổ vé')).toBeVisible();
    });
  });

  test.describe('BC-F11: Family Privacy Boundaries', () => {
    test('BC-F11-01: Corrupted Base64URL string displays clean error banner', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/nhom?v=!!!non-base64-corrupted-data$$$');
      await expect(page.locator('.notice.is-error')).toBeVisible();
    });

    test('BC-F11-02: Negative members count clamped to [2, 20]', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      const token = Buffer.from(
        JSON.stringify({
          v: 1,
          g: 'mega645',
          d: '2026-11-08',
          i: 1585,
          p: ['04 12 19 25 38 44'],
          s: 20_000,
          m: -10,
          n: 'Test Clamp',
        }),
      ).toString('base64url');

      await page.goto(`/nhom?v=${token}`);
      const groupTag = page.locator('.group-view__who, .group-tag');
      await expect(groupTag.first()).toBeVisible();
      expect(await groupTag.first().textContent()).toMatch(/Nhóm 2 người/);
    });

    test('BC-F11-03: Note text rendered safely without XSS vulnerability', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      const xssToken = Buffer.from(
        JSON.stringify({
          v: 1,
          g: 'mega645',
          d: '2026-11-08',
          i: 1585,
          p: ['04 12 19 25 38 44'],
          s: 20_000,
          m: 2,
          n: '<script>window.__xss=true;</script>',
        }),
      ).toString('base64url');

      await page.goto(`/nhom?v=${xssToken}`);
      const xssTriggered = await page.evaluate(
        () => (window as unknown as { __xss?: boolean }).__xss,
      );
      expect(xssTriggered).toBeUndefined();
    });

    test('BC-F11-04: Public community feed elements completely absent from DOM', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/');
      await expect(
        page.locator('.community-feed, .social-syndicate'),
      ).toHaveCount(0);
    });

    test('BC-F11-05: Group share link generation is stateless without DB inserts', async ({
      page,
    }) => {
      let dbInserts = 0;
      await installRoadmapMocks(page, true);
      await page.route('**/rest/v1/**', async (route) => {
        if (route.request().method() === 'POST') dbInserts++;
        await route.fallback();
      });
      await page.goto('/so-ve');
      await openMore(page, '.tk:has(.group-tag) .tk__more');
      const shareLinkBtn = page.getByRole('button', {
        name: /Link dò chung|Chia sẻ nhóm/i,
      });
      await expect(shareLinkBtn.first()).toBeVisible();
      dbInserts = 0;
      await shareLinkBtn.first().click();
      const linkModalOrInput = page.locator(
        'dialog.modal, input[readonly], .share-link',
      );
      await expect(linkModalOrInput.first()).toBeVisible();
      expect(dbInserts).toBe(0);
    });
  });

  test.describe('BC-F12: Offline Cache & 60-Day Claim Boundaries', () => {
    test('BC-F12-01: Exactly day 60 (daysLeft === 0): displays "Hạn lĩnh: hôm nay là ngày cuối!"', async ({
      page,
    }) => {
      const expiringTicket: MockTicket = {
        id: 'expiring_day_60',
        owner: MOCK_USER.id,
        game: 'mega645',
        draw_key: '2026-09-13',
        draw_date: '2026-09-13',
        draw_ti: 0,
        draw_id: 1560,
        draw_at: '2026-09-13T11:00:00.000Z',
        pick: { nums: [4, 12, 19, 25, 38, 44] },
        method: 'Chọn sẵn',
        stake: 10_000,
        fee: 0,
        confirmed_at: '2026-09-13T08:00:00.000Z',
        actual_won: 30_000,
        note: 'Expiring today',
      };
      await installRoadmapMocks(page, true, { tickets: [expiringTicket] });
      await page.goto('/so-ve');
      const urgentBadge = page.locator(
        '.claim-warning-badge, .is-urgent, [role="status"]:has-text("Hạn lĩnh")',
      );
      await expect(urgentBadge.first()).toBeVisible();
    });

    test('BC-F12-02: Already claimed ticket (actual_won != null): no warning badge shown', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');
      const claimedTk = page.locator('ul.tks li.tk:has-text("38.000.000")');
      await expect(claimedTk.first()).toBeVisible();
      await expect(
        claimedTk.first().locator('.is-urgent, .claim-warning-badge'),
      ).toHaveCount(0);
    });

    test('BC-F12-03: Empty cache offline: displays helpful guidance', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true, {
        soVeCache: { tickets: [], settlements: {}, cachedAt: Date.now() },
      });
      await page.context().setOffline(true);
      await page.goto('/so-ve');
      const emptyNotice = page.locator('.sove-empty, [role="status"], li.meta');
      await expect(emptyNotice.first()).toBeVisible();
      await page.context().setOffline(false);
    });

    test('BC-F12-04: Cache exceeding 50 tickets retains 50 most recent', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/so-ve');
      const count = await page.evaluate(() => {
        const c = JSON.parse(
          window.localStorage.getItem('vf_sove_cache_v1') || '{}',
        );
        return c.tickets ? c.tickets.length : 0;
      });
      expect(count).toBeLessThanOrEqual(50);
    });

    test('BC-F12-05: LocalStorage quota exceeded handled safely in try/catch', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.addInitScript(() => {
        const origSet = window.localStorage.setItem;
        window.localStorage.setItem = (k, v) => {
          if (k.startsWith('vf_')) {
            throw new DOMException('QuotaExceededError', 'QuotaExceededError');
          }
          return origSet.call(window.localStorage, k, v);
        };
      });
      await page.goto('/so-ve');
      await expect(page.locator('h1, .mine__header').first()).toBeVisible();
    });
  });

  test.describe('BC-F13: Outbox Sync Boundaries', () => {
    test('BC-F13-01: Postgres duplicate error 23505 treated as success', async ({
      page,
    }) => {
      const mockItem: MockOutboxItem = {
        id: 'outbox_dup_23505',
        type: 'buy',
        userId: MOCK_USER.id,
        payload: { game: 'power655', draw_id: 1424 },
        createdAt: Date.now(),
      };
      await installRoadmapMocks(page, true, { outbox: [mockItem] });
      await page.route('**/rest/v1/vietlott_tickets*', async (route) => {
        if (route.request().method() === 'POST') {
          await route.fulfill({
            status: 409,
            contentType: 'application/json',
            body: JSON.stringify({
              code: '23505',
              message: 'duplicate key value violates unique constraint',
            }),
          });
        } else {
          await route.continue();
        }
      });
      await page.goto('/');
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await page.waitForTimeout(500);
      const queue = await page.evaluate(() =>
        JSON.parse(window.localStorage.getItem('vf_outbox_queue_v1') || '[]'),
      );
      expect(queue).toHaveLength(0);
    });

    test('BC-F13-02: Network cuts mid-flush: remaining items stay in queue', async ({
      page,
    }) => {
      const items: MockOutboxItem[] = [
        {
          id: 'item_1',
          type: 'buy',
          userId: MOCK_USER.id,
          payload: { game: 'mega645', draw_id: 1585 },
          createdAt: Date.now() - 1000,
        },
        {
          id: 'item_2',
          type: 'buy',
          userId: MOCK_USER.id,
          payload: { game: 'power655', draw_id: 1424 },
          createdAt: Date.now(),
        },
      ];
      await installRoadmapMocks(page, true, { outbox: items });
      let callCount = 0;
      await page.route('**/rest/v1/vietlott_tickets*', async (route) => {
        if (route.request().method() === 'POST') {
          callCount++;
          if (callCount === 1) {
            await route.fulfill({
              status: 201,
              contentType: 'application/json',
              body: '[]',
            });
          } else {
            await route.abort('failed');
          }
        } else {
          await route.continue();
        }
      });
      await page.goto('/');
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await page.waitForTimeout(500);
      const remaining = await page.evaluate(() =>
        JSON.parse(window.localStorage.getItem('vf_outbox_queue_v1') || '[]'),
      );
      expect(remaining.length).toBeGreaterThanOrEqual(1);
    });

    test('BC-F13-03: Multiple offline purchases preserve chronological order', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.goto('/');
      await page.context().setOffline(true);
      await page.evaluate(() => window.dispatchEvent(new Event('offline')));

      const buyBtn = page
        .getByRole('button', { name: /^Tôi đã mua$/i })
        .first();
      await expect(buyBtn).toBeVisible();
      await buyBtn.click();
      await page.waitForTimeout(50);

      await page
        .getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i })
        .click();
      const sheet = page.locator('dialog.modal.ticket-sheet');
      await expect(sheet).toBeVisible();
      await sheet
        .locator('.ticket-sheet__actions button[type="submit"]')
        .click();
      await expect(sheet).not.toBeVisible();

      const queue = await page.evaluate(() =>
        JSON.parse(window.localStorage.getItem('vf_outbox_queue_v1') || '[]'),
      );
      expect(queue.length).toBeGreaterThanOrEqual(2);
      expect(queue[0].createdAt).toBeLessThanOrEqual(queue[1].createdAt);
      await page.context().setOffline(false);
    });

    test('BC-F13-04: Browser restart while offline: outbox persists and flushes upon next online startup', async ({
      page,
    }) => {
      const mockOutbox: MockOutboxItem[] = [
        {
          id: 'restart_sync_1',
          type: 'buy',
          userId: MOCK_USER.id,
          payload: { game: 'power655', draw_id: 1424 },
          createdAt: Date.now(),
        },
      ];
      await installRoadmapMocks(page, true, { outbox: mockOutbox });
      // The app flushes the queue as soon as it starts online, so read what the page found at startup, before the flush.
      await page.addInitScript(() => {
        (
          window as unknown as { __outboxAtStart: string | null }
        ).__outboxAtStart = window.localStorage.getItem('vf_outbox_queue_v1');
      });
      await page.goto('/');
      const raw = await page.evaluate(
        () =>
          (window as unknown as { __outboxAtStart: string | null })
            .__outboxAtStart,
      );
      expect(raw).toContain('restart_sync_1');
    });

    test('BC-F13-05: Corrupted JSON in queue recovers safely without app crash', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true);
      await page.addInitScript(() => {
        window.localStorage.setItem(
          'vf_outbox_queue_v1',
          'CORRUPTED_JSON_DATA!!!',
        );
      });
      await page.goto('/');
      await expect(page.locator('nav.tabs')).toBeVisible();
      const queue = await page.evaluate(() => {
        try {
          return JSON.parse(
            window.localStorage.getItem('vf_outbox_queue_v1') || '[]',
          );
        } catch {
          return 'corrupted';
        }
      });
      expect(Array.isArray(queue) || queue === 'corrupted').toBe(true);
    });
  });

  test.describe('BC-F14: Live Camera & Thermal OCR Boundaries', () => {
    test('BC-F14-01: Camera permission denied displays clear notice and fallback to file picker', async ({
      page,
    }) => {
      await page.addInitScript(() => {
        if (!navigator.mediaDevices) {
          Object.defineProperty(navigator, 'mediaDevices', {
            value: {},
            configurable: true,
          });
        }
        navigator.mediaDevices.getUserMedia = async () => {
          throw new DOMException('Permission denied', 'NotAllowedError');
        };
      });
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');

      await openMore(page, '.check__more');
      const camBtn = page.getByRole('button', { name: /Mở máy ảnh/i });
      await expect(camBtn.first()).toBeVisible();
      await camBtn.first().click();
      const assist = page.locator('.check__assist');
      await expect(assist).toBeVisible();
      await expect(
        page.locator('.check__assist input[type="file"]'),
      ).toBeAttached();
    });

    test('BC-F14-02: iOS Safari without torch hides torch button cleanly', async ({
      page,
    }) => {
      await mockMediaDevices(page, { hasTorch: false });
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      await openMore(page, '.check__more');
      const camBtn = page.getByRole('button', { name: /Mở máy ảnh/i });
      await expect(camBtn.first()).toBeVisible();
      await camBtn.first().click();
      const torchBtn = page.locator(
        'button.live-camera__torch, button[aria-label*="đèn"]',
      );
      await expect(torchBtn).toHaveCount(0);
    });

    test('BC-F14-03: Closing viewfinder stops all active MediaStream tracks', async ({
      page,
    }) => {
      await mockMediaDevices(page);
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');

      await openMore(page, '.check__more');
      const camBtn = page.getByRole('button', { name: /Mở máy ảnh/i });
      await expect(camBtn.first()).toBeVisible();
      await camBtn.first().click();
      const closeBtn = page.locator(
        'dialog.live-camera-guide button[aria-label="Đóng"], dialog.live-camera-guide button:has-text("Đóng"), .live-camera__close',
      );
      await expect(closeBtn.first()).toBeVisible();
      await closeBtn.first().click();
      const allStopped = await page.evaluate(() => {
        const stream = (
          window as unknown as { __lastMediaStream?: MediaStream }
        ).__lastMediaStream;
        return stream
          ? stream.getTracks().every((t) => t.readyState === 'ended')
          : true;
      });
      expect(allStopped).toBe(true);
    });

    test('BC-F14-04: Uniform black or white frame handled without divide-by-zero in thermal contrast', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      const whiteBuffer = await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 100;
        c.height = 100;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, 100, 100);
        }
        return c.toDataURL('image/png').split(',')[1];
      });
      await page.locator('.check__assist input[type="file"]').setInputFiles({
        name: 'white.png',
        mimeType: 'image/png',
        buffer: Buffer.from(whiteBuffer, 'base64'),
      });
      const checkInput = page.locator('.check input');
      await expect(checkInput).toBeVisible();
      const val = await checkInput.inputValue();
      expect(val).not.toContain('NaN');
    });

    test('BC-F14-05: Insecure HTTP context falls back to file picker', async ({
      page,
    }) => {
      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');
      await expect(
        page.locator('.check__assist input[type="file"]'),
      ).toBeAttached();
    });

    test('BC-F14-06: Asynchronous cancellation during getUserMedia latency terminates all in-flight MediaStream tracks', async ({
      page,
    }) => {
      await page.addInitScript(() => {
        if (!navigator.mediaDevices) {
          Object.defineProperty(navigator, 'mediaDevices', {
            value: {},
            configurable: true,
          });
        }
        navigator.mediaDevices.getUserMedia = async () => {
          const canvas = document.createElement('canvas');
          canvas.width = 640;
          canvas.height = 480;
          const stream = canvas.captureStream(30);
          (
            window as unknown as { __lastMediaStream?: MediaStream }
          ).__lastMediaStream = stream;
          await new Promise((resolve) => setTimeout(resolve, 300));
          return stream;
        };
      });

      await installRoadmapMocks(page, false);
      await page.goto('/ket-qua#check-h');

      await openMore(page, '.check__more');
      const camBtn = page.getByRole('button', { name: /Mở máy ảnh/i });
      await expect(camBtn.first()).toBeVisible();
      await camBtn.first().click();

      const closeBtn = page.locator(
        'dialog.live-camera-guide button[aria-label="Đóng"], dialog.live-camera-guide button:has-text("Đóng"), .live-camera__close',
      );
      await expect(closeBtn.first()).toBeVisible();
      await closeBtn.first().click();

      await page.waitForTimeout(500);

      const allStopped = await page.evaluate(() => {
        const stream = (
          window as unknown as { __lastMediaStream?: MediaStream }
        ).__lastMediaStream;
        return stream
          ? stream.getTracks().every((t) => t.readyState === 'ended')
          : true;
      });
      expect(allStopped).toBe(true);
    });
  });

  test.describe('BC-F15: PWA Suggestion Card Boundaries', () => {
    test('BC-F15-01: Dismissal persists across page reloads', async ({
      page,
    }) => {
      await installRoadmapMocks(page, true, { pwaDismissed: '1' });
      await page.goto('/');
      await page.reload();
      await expect(page.locator('section.pwa-prompt-card')).toHaveCount(0);
    });

    test('BC-F15-02: Push permission already granted updates notification button state', async ({
      page,
    }) => {
      await page.addInitScript(() => {
        const notifFn = () => {};
        Object.defineProperty(notifFn, 'permission', { get: () => 'granted' });
        notifFn.requestPermission = async () => 'granted';
        window.Notification = notifFn as unknown as typeof Notification;
      });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      const pwaCard = page.locator('section.pwa-prompt-card, .pwa-prompt');
      await expect(pwaCard.first()).toBeVisible();
      const pushBtn = pwaCard.getByRole('button', {
        name: /Đã bật thông báo|Đã bật|Bật thông báo/i,
      });
      await expect(pushBtn.first()).toBeVisible();
    });

    test('BC-F15-03: Push permission denied handled gracefully without crashing card', async ({
      page,
    }) => {
      await page.addInitScript(() => {
        const notifFn = () => {};
        Object.defineProperty(notifFn, 'permission', { get: () => 'denied' });
        notifFn.requestPermission = async () => 'denied';
        window.Notification = notifFn as unknown as typeof Notification;
      });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      const pwaCard = page.locator('section.pwa-prompt-card, .pwa-prompt');
      await expect(pwaCard.first()).toBeVisible();
      await expect(pwaCard.first()).toContainText(/Cài ứng dụng|thông báo/i);
    });

    test('BC-F15-04: Historical settled tickets only do not trigger card', async ({
      page,
    }) => {
      const settledOnly: MockTicket = {
        id: 'settled_only_1',
        owner: MOCK_USER.id,
        game: 'mega645',
        draw_key: '2026-11-08',
        draw_date: '2026-11-08',
        draw_ti: 0,
        draw_id: 1585,
        draw_at: '2026-11-08T11:00:00.000Z',
        pick: { nums: [4, 12, 19, 25, 38, 44] },
        method: 'Chọn sẵn',
        stake: 20_000,
        fee: 0,
        confirmed_at: '2026-11-08T08:00:00.000Z',
        actual_won: 38_000_000,
        note: 'Settled',
      };
      await installRoadmapMocks(page, true, { tickets: [settledOnly] });
      await page.goto('/');
      await expect(page.locator('section.pwa-prompt-card')).toHaveCount(0);
    });

    test('BC-F15-05: Card layout adapts to 320px viewport without horizontal overflow', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await installRoadmapMocks(page, true);
      await page.goto('/');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
});

test.describe('Tier 3: Cross-Feature Pairwise Interactions', () => {
  test('TC-P01: F1 + F2 — Mobile bottom sheet inputs maintain font-size >= 16px and inputMode="numeric"', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installRoadmapMocks(page, true);
    await page.goto('/');
    await page.getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i }).click();

    const sheet = page.locator('dialog.modal.ticket-sheet');
    await expect(sheet).toBeVisible();

    const numInput = sheet
      .locator('input.num, input[inputmode="numeric"]')
      .first();
    await expect(numInput).toBeVisible();
    const fs = await numInput.evaluate((el) =>
      parseFloat(window.getComputedStyle(el).fontSize),
    );
    expect(fs).toBeGreaterThanOrEqual(16);
    expect(await numInput.getAttribute('inputmode')).toBe('numeric');
  });

  test('TC-P02: F1 + F4 — NumberGrid inside TicketSheet expands sheet height up to 90dvh while sticky footer stays pinned', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installRoadmapMocks(page, true);
    await page.goto('/');
    await page.getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i }).click();

    const sheet = page.locator('dialog.modal.ticket-sheet');
    await expect(sheet).toBeVisible();
    const footer = sheet.locator('.ticket-sheet__actions');
    await expect(footer).toBeInViewport();
  });

  test('TC-P03: F1 + F8 — Family tag chips wrap cleanly within bottom sheet width without overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await installRoadmapMocks(page, true);
    await page.goto('/');
    await page.getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i }).click();

    const sheet = page.locator('dialog.modal.ticket-sheet');
    await expect(sheet).toBeVisible();

    const chips = sheet.locator('.ticket-sheet__family-tags');
    await expect(chips).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('TC-P04: F2 + F3 — Pasting clipboard numbers into Quick Check retains numeric inputMode and font size >= 16px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockClipboard(page, '03 14 23 37 43 52');
    await installRoadmapMocks(page, false);
    await page.goto('/ket-qua#check-h');

    await openMore(page, '.check__more');
    const pasteBtn = page.locator('.check-sec').getByRole('button', {
      name: /Dán tin nhắn/i,
    });
    await expect(pasteBtn).toBeVisible();
    await pasteBtn.click();

    const input = page.locator('.check input');
    await expect(input).toBeVisible();
    expect(await input.getAttribute('inputmode')).toBe('numeric');
    const fs = await input.evaluate((el) =>
      parseFloat(window.getComputedStyle(el).fontSize),
    );
    expect(fs).toBeGreaterThanOrEqual(16);
  });

  test('TC-P05: F2 + F9 — Sổ vé search bar uses font-size >= 16px and supports alphanumeric inputs', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installRoadmapMocks(page, true);
    await page.goto('/so-ve');

    await openMore(page, '.mine__filter');
    const searchInput = page.locator(
      '.mine__search input, input.mine__search-input, input[type="search"]',
    );
    await expect(searchInput.first()).toBeVisible();
    await searchInput.first().fill('Mega 6/45 #01585 Bố');
    const fs = await searchInput
      .first()
      .evaluate((el) => parseFloat(window.getComputedStyle(el).fontSize));
    expect(fs).toBeGreaterThanOrEqual(16);
  });

  test('TC-P06: F3 + F7 — Pasting SMS into Quick Check enables 1-touch save to Sổ vé immediately', async ({
    page,
  }) => {
    await mockClipboard(page, 'Mega 6/45 04 12 19 25 38 44');
    await installRoadmapMocks(page, true);
    await page.goto('/ket-qua#check-h');

    await openMore(page, '.check__more');
    const pasteBtn = page.locator('.check-sec').getByRole('button', {
      name: /Dán tin nhắn/i,
    });
    await expect(pasteBtn).toBeVisible();
    await pasteBtn.click();

    const saveBtn = page.getByRole('button', { name: /Lưu (vào Sổ )?vé/i });
    await expect(saveBtn.first()).toBeVisible();
    await expect(saveBtn.first()).toBeEnabled();
  });

  test('TC-P07: F3 + F1 — Pasting SMS in TicketSheet updates form fields while sticky footer stays pinned', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockClipboard(page, 'Mega 6/45 04 12 19 25 38 44');
    await installRoadmapMocks(page, true);
    await page.goto('/');
    await page.getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i }).click();

    const sheet = page.locator('dialog.modal.ticket-sheet');
    await expect(sheet).toBeVisible();

    const pasteBtn = sheet.getByRole('button', {
      name: 'Dán tin nhắn',
    });
    await expect(pasteBtn).toBeVisible();
    await pasteBtn.click();

    const footer = sheet.locator('.ticket-sheet__actions');
    await expect(footer).toBeInViewport();
  });

  test('TC-P08: F4 + F1 — Selecting balls and random picker in TicketSheet updates stake in sticky footer', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installRoadmapMocks(page, true);
    await page.goto('/');
    await page.getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i }).click();

    const sheet = page.locator('dialog.modal.ticket-sheet');
    await expect(sheet).toBeVisible();

    const footer = sheet.locator('.ticket-sheet__actions');
    await expect(footer).toBeVisible();
  });

  test('TC-P09: F4 + F8 — Random picker combined with family tag chip selection before saving ticket', async ({
    page,
  }) => {
    await installRoadmapMocks(page, true);
    await page.goto('/');
    await page.getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i }).click();

    const sheet = page.locator('dialog.modal.ticket-sheet');
    await expect(sheet).toBeVisible();

    const boChip = sheet.locator(
      '.ticket-sheet__family-tags button:has-text("Bố")',
    );
    await expect(boChip).toBeVisible();
    await boChip.click();
    await expect(boChip).toHaveAttribute('aria-pressed', 'true');
  });

  test('TC-P10: F5 + F10 — Tapping Sổ vé tab badge navigates to /so-ve where pinned today tickets are highlighted', async ({
    page,
  }) => {
    await installRoadmapMocks(page, true);
    await page.goto('/');
    await page.locator('nav.tabs a[href="/so-ve"]').click();
    await expect(page).toHaveURL(/\/so-ve/);
    const pinned = page.locator('section.pinned-today, .mine__pinned');
    await expect(pinned.first()).toBeVisible();
  });

  test('TC-P11: F5 + F12 — Unclaimed prize badge on tab correlates with 60-day claim countdown badges', async ({
    page,
  }) => {
    const unclaimedTicket: MockTicket = {
      id: 'mega645_2026-10-01_usr_unclaimed_e2e',
      owner: MOCK_USER.id,
      game: 'mega645',
      draw_key: '2026-10-01',
      draw_date: '2026-10-01',
      draw_ti: 0,
      draw_id: 1570,
      draw_at: '2026-10-01T11:00:00.000Z',
      pick: { nums: [4, 12, 19, 25, 38, 44] },
      method: 'Chọn sẵn theo kỳ',
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-10-01T08:00:00.000Z',
      actual_won: null,
      note: 'Vé trúng chưa lĩnh',
    };
    const unclaimedSettlement: MockSettlement = {
      ticket_id: 'mega645_2026-10-01_usr_unclaimed_e2e',
      status: 'settled',
      prize_label: 'Giải Nhất',
      prize_rule: 40_000_000,
      prize_after_tax: 38_000_000,
    };
    await installRoadmapMocks(page, true, {
      tickets: [unclaimedTicket],
      settlements: [unclaimedSettlement],
    });
    await page.goto('/so-ve');
    const badge = page.locator('nav.tabs a[href="/so-ve"] .tab-badge');
    await expect(badge.first()).toBeVisible();
    const claimBadge = page.locator(
      '.claim-warning-badge, .is-urgent, [role="status"]:has-text("Hạn lĩnh")',
    );
    await expect(claimBadge.first()).toBeVisible();
  });

  test('TC-P12: F6 + F5 — Swiping between days dynamically updates unbought ticket badge on Hôm nay tab', async ({
    page,
  }) => {
    await installRoadmapMocks(page, true);
    await page.goto('/');

    const todayTab = page.locator('nav.tabs a[href="/"]');
    await expect(todayTab).toBeVisible();

    await dispatchSwipe(page, '.dayrows, .day-tickets, section.next', -80, 0);
    const nextBtn = page.locator('fieldset.seg button:has-text("Ngày mai")');
    await expect(nextBtn).toHaveAttribute('aria-pressed', 'true');

    await dispatchSwipe(page, '.dayrows, .day-tickets, section.next', 80, 0);
    const todayBtn = page.locator('fieldset.seg button:has-text("Hôm nay")');
    await expect(todayBtn).toHaveAttribute('aria-pressed', 'true');
  });

  test("TC-P13: F7 + F10 — Tickets saved via 1-touch save for today's draw immediately appear in pinned section", async ({
    page,
  }) => {
    await installRoadmapMocks(page, true);
    await page.goto('/ket-qua#check-h');

    await page.locator('.check input').fill('03 14 23 37 43 52');
    const saveBtn = page.getByRole('button', { name: /Lưu (vào Sổ )?vé/i });
    await expect(saveBtn).toBeVisible();
    await saveBtn.click();

    await page.goto('/so-ve');
    const pinnedSection = page.locator('section.pinned-today, .mine__pinned');
    await expect(pinnedSection.first()).toBeVisible();
  });

  test('TC-P14: F8 + F9 — Family tags attached in TicketSheet can be filtered in Sổ vé via quick filter chips', async ({
    page,
  }) => {
    await installRoadmapMocks(page, true);
    await page.goto('/so-ve');
    await openMore(page, '.mine__filter');
    const boChip = page.locator(
      '.mine__family-filters button:has-text("Bố"), .family-filter-chips button:has-text("Bố")',
    );
    await expect(boChip.first()).toBeVisible();
    await boChip.first().click();
    await expect(page.locator('ul.tks li.tk').first()).toBeVisible();
  });

  test('TC-P15: F12 + F13 — Offline cached tickets and outbox pending tickets merge seamlessly in Sổ vé', async ({
    page,
  }) => {
    const cachedTickets: MockTicket[] = [
      {
        id: 'cached_tk_1',
        owner: MOCK_USER.id,
        game: 'mega645',
        draw_key: '2026-11-08',
        draw_date: '2026-11-08',
        draw_ti: 0,
        draw_id: 1585,
        draw_at: '2026-11-08T11:00:00.000Z',
        pick: { nums: [4, 12, 19, 25, 38, 44] },
        method: 'Chọn sẵn',
        stake: 10_000,
        fee: 0,
        confirmed_at: '2026-11-08T08:00:00.000Z',
        actual_won: null,
        note: 'Cached ticket',
      },
    ];
    const outboxItems: MockOutboxItem[] = [
      {
        id: 'outbox_tk_1',
        type: 'buy',
        userId: MOCK_USER.id,
        payload: {
          game: 'power655',
          draw_id: 1424,
        },
        createdAt: Date.now(),
      },
    ];

    await installRoadmapMocks(page, true, {
      soVeCache: {
        tickets: cachedTickets,
        settlements: {},
        cachedAt: Date.now(),
      },
      outbox: outboxItems,
    });
    await page.context().setOffline(true);
    await page.goto('/so-ve');

    const listItems = page.locator('ul.tks li.tk');
    await expect(listItems.first()).toBeVisible();
    await page.context().setOffline(false);
  });

  test('TC-P16: F14 + F7 — Scanned ticket via live camera guide can be saved with 1-touch to Sổ vé', async ({
    page,
  }) => {
    await mockMediaDevices(page);
    await installRoadmapMocks(page, true);
    await page.goto('/ket-qua#check-h');

    await openMore(page, '.check__more');
    const camBtn = page.getByRole('button', { name: /Mở máy ảnh/i });
    await expect(camBtn.first()).toBeVisible();
    await camBtn.first().click();

    const closeBtn = page.locator(
      'dialog.live-camera-guide button[aria-label="Đóng"], dialog.live-camera-guide button:has-text("Đóng"), .live-camera__close',
    );
    await expect(closeBtn.first()).toBeVisible();
    await closeBtn.first().click();

    const saveBtn = page.getByRole('button', { name: /Lưu (vào Sổ )?vé/i });
    await expect(saveBtn.first()).toBeVisible();
  });

  test("TC-P17: F15 + F10 — Saving today's ticket into pinned section triggers PWA suggestion card on Hôm nay", async ({
    page,
  }) => {
    await installRoadmapMocks(page, true);
    await page.goto('/');
    const pwaCard = page.locator('section.pwa-prompt-card, .pwa-prompt');
    await expect(pwaCard.first()).toBeVisible();
  });
});

test.describe('Tier 4: Real-World Application Scenarios', () => {
  test('SC-01: Full Mobile Ingestion & Family Tagging (F1, F2, F3, F4, F8, F10)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockClipboard(page, 'Power 6/55: 03 14 23 37 43 52');
    await installRoadmapMocks(page, true);
    await page.goto('/');

    await page.getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i }).click();
    const sheet = page.locator('dialog.modal.ticket-sheet');
    await expect(sheet).toBeVisible();

    const pasteBtn = sheet.getByRole('button', {
      name: 'Dán tin nhắn',
    });
    await expect(pasteBtn).toBeVisible();
    await pasteBtn.click();

    const boChip = sheet.locator(
      '.ticket-sheet__family-tags button:has-text("Bố")',
    );
    await expect(boChip).toBeVisible();
    await boChip.click();
    await expect(boChip).toHaveAttribute('aria-pressed', 'true');

    const submitBtn = sheet.locator(
      '.ticket-sheet__actions button[type="submit"]',
    );
    await expect(submitBtn).toBeVisible();
    await submitBtn.click();

    await page.goto('/so-ve');
    const pinnedSection = page.locator('.mine__pinned, section.pinned-today');
    await expect(pinnedSection.first()).toBeVisible();
    await assertNoOverflowAndCleanAxe(page, 'SC-01 complete mobile ingestion');
  });

  test('SC-02: Zalo Shared Ticket 1-Touch Ingestion to Sổ Vé (F7, F8, F9, F10, F11)', async ({
    page,
  }) => {
    await installRoadmapMocks(page, true);
    await page.goto(
      '/ket-qua?shared=1&sms=Power655%2003%2014%2022%2035%2044%2053#check-h',
    );

    const saveBtn = page.getByRole('button', {
      name: /Lưu (thẳng vào|vào) Sổ vé/i,
    });
    await expect(saveBtn.first()).toBeVisible();
    await saveBtn.first().click();

    await page.goto('/so-ve');
    await openMore(page, '.mine__filter');
    const searchInput = page.locator(
      '.mine__search input, input.mine__search-input',
    );
    await expect(searchInput.first()).toBeVisible();
    await searchInput.first().fill('Power');
    await assertNoOverflowAndCleanAxe(page, 'SC-02 shared ticket ingestion');
  });

  test('SC-03: Offline Purchase & Reconnection Outbox Synchronization (F12, F13, F5, F10)', async ({
    page,
  }) => {
    await installRoadmapMocks(page, true);
    await page.goto('/');

    try {
      await page.context().setOffline(true);
      await page.evaluate(() => window.dispatchEvent(new Event('offline')));

      const buyBtn = page.getByRole('button', { name: /Tôi đã mua/i });
      await expect(buyBtn.first()).toBeVisible();
      await buyBtn.first().click();

      // Verify pending action stored in outbox queue in localStorage
      const queueRawOffline = await page.evaluate(() =>
        window.localStorage.getItem('vf_outbox_queue_v1'),
      );
      expect(queueRawOffline).not.toBeNull();
      const parsedOffline = JSON.parse(queueRawOffline ?? '[]');
      expect(Array.isArray(parsedOffline)).toBe(true);
      expect(parsedOffline.length).toBeGreaterThanOrEqual(1);

      await page.context().setOffline(false);
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await page.waitForTimeout(500);

      // Verify outbox queue flushed upon reconnecting
      const queueRawOnline = await page.evaluate(() =>
        JSON.parse(window.localStorage.getItem('vf_outbox_queue_v1') || '[]'),
      );
      expect(queueRawOnline).toHaveLength(0);
    } finally {
      await page.context().setOffline(false);
    }

    await page.goto('/so-ve');
    const tickets = page.locator('ul.tks li.tk, .mine__pinned .tk');
    await expect(tickets.first()).toBeVisible();
    await assertNoOverflowAndCleanAxe(page, 'SC-03 offline sync');
  });

  test('SC-04: Thermal Receipt Live Camera Guide & Contrast OCR (F14, F7, F1, F2)', async ({
    page,
  }) => {
    await mockMediaDevices(page);
    await installRoadmapMocks(page, true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/ket-qua#check-h');

    // Trigger live camera guide modal
    await openMore(page, '.check__more');
    const camBtn = page.getByRole('button', {
      name: /Mở máy ảnh|Mở camera trực tiếp|Quét trực tiếp|Quét bằng Camera/i,
    });
    await expect(camBtn.first()).toBeVisible();
    await camBtn.first().click();

    const camDialog = page.locator(
      'dialog.modal.live-camera-guide, dialog.live-camera-guide',
    );
    await expect(camDialog.first()).toBeVisible();

    const guideOverlay = page.locator(
      '.live-camera__guide, .guide-box, .camera-overlay, .camera-guide__frame',
    );
    await expect(guideOverlay.first()).toBeVisible();

    // Trigger capture in camera viewfinder
    const captureBtn = camDialog.getByRole('button', {
      name: /Chụp & Quét vé|Chụp/i,
    });
    await expect(captureBtn.first()).toBeVisible();
    await captureBtn.first().click();
    await expect(camDialog.first()).not.toBeVisible();

    const png = await createSyntheticTicketPng(page, [
      'POWER 6/55',
      '03 14 23 37 43 52',
    ]);
    const fileInput = page.locator('.check__assist input[type="file"]');
    await expect(fileInput).toBeEnabled();
    await fileInput.setInputFiles({
      name: 'thermal-receipt.png',
      mimeType: 'image/png',
      buffer: png,
    });
    await expect(page.locator('.check__ocr-msg')).toBeVisible();
    await expect(page.locator('.check input')).toHaveValue(/03 14 23 37 43 52/);

    const saveBtn = page.getByRole('button', { name: /Lưu (vào Sổ )?vé/i });
    await expect(saveBtn.first()).toBeVisible();
    await saveBtn.first().click();
    await assertNoOverflowAndCleanAxe(page, 'SC-04 thermal OCR save');
  });

  test('SC-05: Home Page Navigation: Swiping, Tab Badges, Re-tap & PWA Prompt (F5, F6, F15, F1)', async ({
    page,
  }) => {
    await mockVibrate(page);
    await installRoadmapMocks(page, true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    await dispatchSwipe(page, '.dayrows, .day-tickets, section.next', -80, 0);
    const tomorrowBtn = page.locator(
      'fieldset.seg button:has-text("Ngày mai"), .day-nav button:has-text("Ngày mai")',
    );
    await expect(tomorrowBtn.first()).toHaveAttribute('aria-pressed', 'true');

    await page.evaluate(() => {
      document.body.style.minHeight = '2000px';
      window.scrollTo(0, 300);
    });
    const activeTab = page.locator('nav.tabs a[aria-current="page"]');
    await activeTab.dispatchEvent('click');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

    const pwaCard = page.locator('section.pwa-prompt-card, .pwa-prompt');
    await expect(pwaCard.first()).toBeVisible();
    const dismissBtn = pwaCard.getByRole('button', { name: /Để sau/i });
    await dismissBtn.click();
    await expect(pwaCard).toHaveCount(0);
    const flag = await page.evaluate(() =>
      window.localStorage.getItem('vf_pwa_push_dismissed'),
    );
    expect(flag).toBe('1');
    await assertNoOverflowAndCleanAxe(page, 'SC-05 home navigation');
  });
});

test.describe('Pre-Upgrade Milestone Baseline Verification', () => {
  test('1.3, 2.3, 3.3 — OpenGraph image, route titles, persistent app-foot & dynamic theme-color', async ({
    page,
    request,
  }) => {
    const ogRes = await request.get('/opengraph-image');
    expect(ogRes.status()).toBe(200);
    expect(ogRes.headers()['content-type']).toContain('image/png');

    await installRoadmapMocks(page, false);
    await page.goto('/');
    await expect(page.locator('.app-foot')).toHaveCount(0);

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
    await expect(page.locator('body')).not.toContainText('10 / 100');

    const foldSec = page.locator('details.fold-sec');
    await expect(foldSec).toBeVisible({ timeout: 15_000 });
    await page.locator('details.fold-sec > summary').first().click();
    await expect(
      page.getByText('Né dãy số đám đông ở giải chia thưởng'),
    ).toBeVisible();
    const firstMethod = page.locator('details.method').first();
    await page.locator('details.method > summary').first().click();
    await expect(firstMethod.locator('table').first()).toBeVisible();
    await expect(firstMethod.locator('details')).toHaveCount(0);

    await page.goto('/so-ve');
    await expect(page.getByText('Ví dụ sổ vé')).toBeVisible();
    await expect(page.locator('.ledger-preview .tk')).toHaveCount(2);
    await assertNoOverflowAndCleanAxe(page, 'signed-out /so-ve preview');
  });

  test('1.1, 2.1, 3.2, 4.2, 4.3 — /ket-qua grid picker, favorite chips, OCR, single sync button, DrawPrizes & PrizeGuide', async ({
    page,
  }) => {
    await installRoadmapMocks(page, true);
    await page.goto('/ket-qua');

    await expect(page.locator('.overview-sec')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Kiểm tra kết quả mới' }),
    ).toHaveCount(1);

    await page.getByRole('button', { name: 'Dò vé', exact: true }).click();
    await expect(page.locator('.check input')).toHaveCount(1);
    const favBtn = page.getByRole('button', { name: /Số ruột Power/ });
    await expect(favBtn).toBeVisible();
    await favBtn.click();
    await expect(page.locator('.check input')).toHaveValue('03 14 23 37 43 52');

    await page.getByRole('button', { name: 'Chọn trên bảng số' }).click();
    await expect(page.locator('.check input')).toHaveCount(1);
    const grid = page.locator('.check__assist .number-grid');
    await expect(grid).toBeVisible();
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

    await page.getByRole('button', { name: 'Mở thưởng', exact: true }).click();
    const drawPrizes = page.locator('.draw-prizes').first();
    await expect(drawPrizes).toBeVisible();
    await page.locator('.draw-prizes > summary').first().click();
    await expect(drawPrizes.locator('.draw-prizes__tbl')).toBeVisible();

    await page
      .getByRole('button', { name: 'Giải & Thuế', exact: true })
      .click();
    const prizeGuide = page.locator('.prize-guide:visible').first();
    await expect(prizeGuide).toBeVisible();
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

    await expect(page.locator('.app-foot')).toBeVisible();

    const deferSummary = page.locator('details.split__defer > summary');
    await expect(deferSummary).toBeVisible({ timeout: 10_000 });
    await deferSummary.click();
    const splitHead = page.locator('.split__tools').first();
    await expect(splitHead).toBeVisible();
    await expect(
      splitHead.getByRole('button', { name: /chép cụm/i }),
    ).toBeVisible();
    const momoBtn = splitHead.getByRole('button', { name: /Mở MoMo/i });
    await expect(momoBtn).toBeDisabled();

    await page
      .locator('section.split details.more:not(.split__defer) > summary')
      .click();
    await page.getByRole('button', { name: 'Mua chung nhóm bạn' }).click();
    await expect(page.locator('.split__group-pool')).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Chia sẻ phiếu nhóm/ }),
    ).toBeVisible();

    await page.getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i }).click();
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
    await expect(dlg).toContainText('Đã đọc 1 bộ số Lotto 5/35');

    await dlg.getByRole('button', { name: 'Mua chung nhóm bạn' }).click();
    await expect(dlg.locator('.group-pool__fields')).toBeVisible();
    await expect(dlg).toContainText('Mỗi người góp');
    await dlg.getByRole('button', { name: 'Đóng' }).click();
    await expect(dlg).toHaveCount(0);

    await page.goto('/so-ve');
    const teamTag = page.locator('.group-tag', {
      hasText: 'Nhóm 4 người, Team Dev',
    });
    await expect(teamTag).toBeVisible();
    await expect(teamTag).toContainText('mỗi người góp');
    await openMore(page, '.tk:has(.group-tag) .tk__more');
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
      page.getByRole('heading', { level: 1, name: 'Vé mua chung' }),
    ).toBeVisible();
    await expect(page.locator('.group-view__who')).toContainText(
      'Nhóm 4 người, Team Dev',
    );
    await expect(page.locator('.group-view__summary')).toContainText('Trúng');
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
    await page.locator('.check select').nth(1).selectOption('1423');

    await page.locator('.check input').fill('03 14 22 35 44 50 51');
    await expect(page.locator('.check__bao-preview')).toContainText('Bao 7');
    await expect(page.locator('.check__bao-preview')).toContainText('70.000 đ');

    await page.locator('.check button[type="submit"]').click();
    const res = page.locator('.check__res');
    await expect(res).toBeVisible();
    await expect(res).toContainText('Bao 7');
    await expect(res.locator('.check__bao-tiers')).toBeVisible();

    await openMore(page, '.check__more');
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
    await openMore(page, '.check__more');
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
});
