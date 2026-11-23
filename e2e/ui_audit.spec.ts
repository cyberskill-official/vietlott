// Full-viewport UI & SVG geometry audit across Phone (Pixel 7 + 360px compact) and Desktop (1280x900)
// for both Signed-In (SplitCard with bought checkmarks, Claims trophy banner, Next buy card, TicketSheet,
// Sổ vé, Kết quả, Phương pháp, Thiết lập, Ủng hộ, Chính sách) and Dark / Chữ to modes.
import { expect, type Page, test } from '@playwright/test';
import { autoExpandTicketSheet } from './sheet_helpers';

test.beforeEach(async ({ page }) => {
  await autoExpandTicketSheet(page);
});

async function auditDomAndIcons(page: Page, label: string) {
  const report = await page.evaluate(() => {
    for (const a of document.getAnimations()) {
      if (
        a.effect?.getComputedTiming().iterations === Number.POSITIVE_INFINITY
      ) {
        a.pause();
      } else {
        a.finish();
      }
    }
    const docOverflow =
      document.documentElement.scrollWidth - window.innerWidth;
    const bodyOverflow = document.body.scrollWidth - window.innerWidth;
    const badSvgs: string[] = [];
    const clippedControls: string[] = [];
    const overflowElements: string[] = [];
    const siblingOverlaps: string[] = [];

    for (const svg of Array.from(document.querySelectorAll('svg'))) {
      const style = window.getComputedStyle(svg);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (svg.closest('.month__chart, .jchart')) continue;
      const r = svg.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      // UI icons must never expand to the browser's 300x150 default SVG viewport
      if (r.width > 64 || r.height > 64) {
        const parentCls = svg.parentElement?.className ?? '';
        badSvgs.push(
          `oversized svg (${Math.round(r.width)}x${Math.round(r.height)}) in <${svg.parentElement?.tagName.toLowerCase()} class="${parentCls}">`,
        );
      }
      if (r.right > window.innerWidth + 1 || r.left < -1) {
        badSvgs.push(
          `offscreen svg (left=${Math.round(r.left)}, right=${Math.round(r.right)}, vw=${window.innerWidth})`,
        );
      }
    }

    for (const el of Array.from(
      document.querySelectorAll('button, a.btn, input, select'),
    )) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (
        el.closest(
          '.tabs, .chips, .filter-bar, .strip__days, .scroll, [role="tablist"]',
        )
      )
        continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.right > window.innerWidth + 2 || r.left < -2) {
        clippedControls.push(
          `<${el.tagName.toLowerCase()} class="${(el as HTMLElement).className}"> text="${(el.textContent ?? '').trim().slice(0, 24)}" (left=${Math.round(r.left)}, right=${Math.round(r.right)}, vw=${window.innerWidth})`,
        );
      }
    }

    if (docOverflow > 0 || bodyOverflow > 0) {
      for (const el of Array.from(document.querySelectorAll('*'))) {
        if (el.closest('.strip__days, .scroll')) continue;
        const r = el.getBoundingClientRect();
        if (r.right > window.innerWidth + 1) {
          overflowElements.push(
            `<${el.tagName.toLowerCase()} class="${(el as HTMLElement).className}"> right=${Math.round(r.right)} width=${Math.round(r.width)} vw=${window.innerWidth}`,
          );
        }
      }
    }

    for (const row of Array.from(
      document.querySelectorAll(
        '.dayrow, .topbar, .date-bar, .split__group li',
      ),
    )) {
      const kids = Array.from(row.children).filter((c) => {
        const s = window.getComputedStyle(c);
        if (
          s.display === 'none' ||
          s.visibility === 'hidden' ||
          s.position === 'absolute' ||
          c.classList.contains('fw')
        )
          return false;
        const r = c.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      for (let i = 0; i < kids.length; i++) {
        for (let j = i + 1; j < kids.length; j++) {
          const a = kids[i].getBoundingClientRect();
          const b = kids[j].getBoundingClientRect();
          // Include visible inner .ball / .stub descendants in case a flex wrapper shrinks while balls overflow
          let rightA = a.right;
          for (const inner of Array.from(
            kids[i].querySelectorAll('.ball, .stub'),
          )) {
            rightA = Math.max(rightA, inner.getBoundingClientRect().right);
          }
          const overlapX = Math.min(rightA, b.right) - Math.max(a.left, b.left);
          const overlapY =
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (overlapX > 3 && overlapY > 3) {
            siblingOverlaps.push(
              `overlap (${Math.round(overlapX)}x${Math.round(overlapY)}px) in <${row.tagName.toLowerCase()} class="${(row as HTMLElement).className}"> between .${(kids[i] as HTMLElement).className} and .${(kids[j] as HTMLElement).className}`,
            );
          }
        }
      }
    }

    const transparentDialogs: string[] = [];
    const distortedBallChips: string[] = [];
    const isTransparentBg = (bg: string) => {
      if (!bg || bg === 'transparent') return true;
      const rgba = bg.match(
        /rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+(?:\s*[,/]\s*([\d.]+))?\s*\)/i,
      );
      if (rgba) return rgba[1] !== undefined && Number(rgba[1]) < 0.9;
      const oklchAlpha = bg.match(/\/\s*([\d.]+)\s*\)$/);
      if (oklchAlpha) return Number(oklchAlpha[1]) < 0.9;
      return false;
    };

    for (const dlg of Array.from(document.querySelectorAll('dialog[open]'))) {
      const dlgStyle = window.getComputedStyle(dlg);
      if (dlgStyle.display === 'none' || dlgStyle.visibility === 'hidden')
        continue;
      const authCard = dlg.querySelector('.auth');
      const surfaceEl =
        !isTransparentBg(dlgStyle.backgroundColor) || !authCard
          ? dlg
          : authCard;
      const surfaceBg = window.getComputedStyle(surfaceEl).backgroundColor;
      if (isTransparentBg(surfaceBg)) {
        transparentDialogs.push(
          `<dialog class="${(dlg as HTMLElement).className}"> has transparent surface background="${surfaceBg}"`,
        );
      }
      const closeBtn = dlg.querySelector('.modal__x');
      const heading = dlg.querySelector('h1, h2');
      if (closeBtn && heading) {
        const cr = closeBtn.getBoundingClientRect();
        // Close button sits inside padded heading box only if padding-right reserves space; check actual text range via Range
        const range = document.createRange();
        range.selectNodeContents(heading);
        const textRect = range.getBoundingClientRect();
        const ox =
          Math.min(cr.right, textRect.right) - Math.max(cr.left, textRect.left);
        const oy =
          Math.min(cr.bottom, textRect.bottom) - Math.max(cr.top, textRect.top);
        if (ox > 2 && oy > 2) {
          siblingOverlaps.push(
            `dialog close button overlaps heading text (${Math.round(ox)}x${Math.round(oy)}px) in .${(dlg as HTMLElement).className}`,
          );
        }
      }
    }

    for (const chip of Array.from(
      document.querySelectorAll('.ball-chip:not(.special)'),
    )) {
      const r = chip.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.width > 48 || Math.abs(r.width - r.height) > 10) {
        distortedBallChips.push(
          `ball-chip (${Math.round(r.width)}x${Math.round(r.height)}px)`,
        );
      }
    }

    return {
      docOverflow,
      bodyOverflow,
      badSvgs,
      clippedControls,
      overflowElements: overflowElements.slice(0, 10),
      siblingOverlaps,
      transparentDialogs,
      distortedBallChips: distortedBallChips.slice(0, 5),
    };
  });

  expect(
    report.transparentDialogs,
    `${label}: dialog[open] must have an opaque card surface`,
  ).toEqual([]);
  expect(
    report.distortedBallChips,
    `${label}: .ball-chip geometry must stay compact and circular`,
  ).toEqual([]);
  expect(
    report.overflowElements,
    `${label}: elements overflowing viewport (docOverflow=${report.docOverflow}, bodyOverflow=${report.bodyOverflow})`,
  ).toEqual([]);
  expect(
    report.docOverflow,
    `${label}: html horizontal overflow`,
  ).toBeLessThanOrEqual(0);
  expect(
    report.bodyOverflow,
    `${label}: body horizontal overflow`,
  ).toBeLessThanOrEqual(0);
  expect(report.badSvgs, `${label}: oversized or offscreen SVGs`).toEqual([]);
  expect(
    report.clippedControls,
    `${label}: clipped interactive controls`,
  ).toEqual([]);
  expect(
    report.siblingOverlaps,
    `${label}: overlapping sibling elements`,
  ).toEqual([]);
}

async function installSignedInMocks(
  page: Page,
  signedIn = true,
  opts?: { nowIso?: string; extraSettlements?: Record<string, unknown>[] },
) {
  const fixedNowIso = opts?.nowIso ?? '2026-11-12T10:00:00+07:00'; // Thursday 10:00 VN
  const fixedNowMs = Date.parse(fixedNowIso);
  const freshIso = new Date(fixedNowMs - 15 * 60_000).toISOString();

  await page.clock.install({ time: new Date(fixedNowIso) });

  const mockUser = {
    id: 'usr_ui_audit',
    email: 'audit@vietlott.test',
    aud: 'authenticated',
    role: 'authenticated',
    created_at: '2026-11-01T00:00:00Z',
    app_metadata: { provider: 'email' },
    user_metadata: { app: 'vietlott' },
  };

  if (signedIn) {
    await page.addInitScript((user) => {
      const tokenPayload = JSON.stringify({
        access_token: 'fake.access.token',
        refresh_token: 'fake.refresh.token',
        token_type: 'bearer',
        expires_in: 86400,
        expires_at: Math.floor(Date.now() / 1000) + 86400,
        user,
      });
      window.localStorage.setItem('sb-localhost-auth-token', tokenPayload);
      window.localStorage.setItem(
        'sb-lvnzcwjxreamelewdwql-auth-token',
        tokenPayload,
      );
    }, mockUser);

    await page.route('**/auth/v1/user*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockUser),
      });
    });
  }

  const mockTickets = [
    // 3 bought tickets on today's Lotto 5/35 21:00 Split Day (reproducing /home/antigravity/image.png!)
    {
      id: 'lotto535_2026-11-12T21_usr_ui_audit',
      owner: mockUser.id,
      game: 'lotto535',
      draw_key: '2026-11-12T21',
      draw_date: '2026-11-12',
      draw_ti: 1,
      draw_id: 1004,
      draw_at: '2026-11-12T14:00:00.000Z',
      pick: { nums: [2, 11, 19, 27, 34], special: 4 },
      method: 'Ngày chia giải: số đặc biệt 04',
      stake: 10_000,
      fee: 300,
      confirmed_at: '2026-11-12T02:30:00.000Z',
      actual_won: null,
      note: null,
    },
    {
      id: 'lotto535_2026-11-12T21#2_usr_ui_audit',
      owner: mockUser.id,
      game: 'lotto535',
      draw_key: '2026-11-12T21#2',
      draw_date: '2026-11-12',
      draw_ti: 1,
      draw_id: 1004,
      draw_at: '2026-11-12T14:00:00.000Z',
      pick: { nums: [3, 13, 21, 28, 35], special: 7 },
      method: 'Ngày chia giải: số đặc biệt 07',
      stake: 10_000,
      fee: 300,
      confirmed_at: '2026-11-12T02:30:00.000Z',
      actual_won: null,
      note: null,
    },
    {
      id: 'lotto535_2026-11-12T21#3_usr_ui_audit',
      owner: mockUser.id,
      game: 'lotto535',
      draw_key: '2026-11-12T21#3',
      draw_date: '2026-11-12',
      draw_ti: 1,
      draw_id: 1004,
      draw_at: '2026-11-12T14:00:00.000Z',
      pick: { nums: [5, 14, 22, 30, 33], special: 4 },
      method: 'Ngày chia giải: số đặc biệt 04',
      stake: 10_000,
      fee: 300,
      confirmed_at: '2026-11-12T02:30:00.000Z',
      actual_won: null,
      note: null,
    },
    // Unclaimed winning ticket to render Claims section with trophy SVG icon
    {
      id: 'mega645_2026-11-08_usr_ui_audit',
      owner: mockUser.id,
      game: 'mega645',
      draw_key: '2026-11-08',
      draw_date: '2026-11-08',
      draw_ti: 0,
      draw_id: 1585,
      draw_at: '2026-11-08T11:00:00.000Z',
      pick: { nums: [4, 12, 19, 25, 38, 44] },
      method: 'Chọn sẵn theo kỳ',
      stake: 10_000,
      fee: 0,
      confirmed_at: '2026-11-08T08:00:00.000Z',
      actual_won: null,
      note: 'Mua tại đại lý Quận 1',
    },
    // Settled ticket with actual_won recorded (renders .meta.ok check SVG in Sổ vé / Vé của tôi)
    {
      id: 'max3d_2026-11-09_usr_ui_audit',
      owner: mockUser.id,
      game: 'max3d',
      draw_key: '2026-11-09',
      draw_date: '2026-11-09',
      draw_ti: 0,
      draw_id: 1156,
      draw_at: '2026-11-09T11:00:00.000Z',
      pick: { num: '418' },
      method: 'Chọn sẵn theo kỳ',
      stake: 10_000,
      fee: 300,
      confirmed_at: '2026-11-09T08:00:00.000Z',
      actual_won: 100_000,
      note: null,
    },
  ];

  const mockSettlements = [
    {
      ticket_id: 'mega645_2026-11-08_usr_ui_audit',
      status: 'settled',
      prize_label: 'Giải Nhất',
      prize_rule: 40_000_000,
      prize_after_tax: 38_000_000,
    },
    {
      ticket_id: 'max3d_2026-11-09_usr_ui_audit',
      status: 'settled',
      prize_label: 'Giải Ba',
      prize_rule: 100_000,
      prize_after_tax: 100_000,
    },
    ...(opts?.extraSettlements ?? []),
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
          { tier: 'Jpot2', winners: 0, value: 6_200_000_000 },
          { tier: 'G.1', winners: 12, value: 40_000_000 },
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
        owner: mockUser.id,
        email: mockUser.email,
        salt: 'VF-AUDIT-2026',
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
      const prof = { nickname: 'AuditTester', share_wins: true };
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
            id: 'fav_1',
            game: 'power655',
            label: 'Bộ số kỷ niệm',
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
        id: 500,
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
        summary: {
          methods: null,
        },
      };
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(isSingle ? syncRow : [syncRow]),
      });
    }
    if (url.includes('vietlott_draws')) {
      const gameMatch = url.match(/game=eq\.([a-z0-9]+)/);
      const rows = gameMatch
        ? (mockDrawsByGame[gameMatch[1]] ?? [])
        : Object.values(mockDrawsByGame).flat();
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(isSingle ? (rows[0] ?? null) : rows),
      });
    }
    if (url.includes('vietlott_feed') || url.includes('vietlott_community')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          url.includes('vietlott_community')
            ? {
                players: 5,
                tickets: 42,
                spent_total: 420_000,
                won_total: 150_000,
              }
            : [],
        ),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '[]',
    });
  });
}

test.describe('Full Mobile & Desktop UI Geometry and SVG Sizing Audit', () => {
  test('Signed-in Hôm nay: SplitCard checkmarks, Claims trophy, Next card, TicketSheet, Dark Mode, Chữ to, and 360px compact phone', async ({
    page,
  }, testInfo) => {
    const errs: string[] = [];
    page.on('pageerror', (x) => errs.push(x.message));

    await installSignedInMocks(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Hôm nay',
      { timeout: 15_000 },
    );

    // 1. Exact regression check for reported tester UI bug (/home/antigravity/image.png):
    // SplitCard must render bought checkmarks at ~16x16px, never 300x150px!
    const splitSection = page.locator('section.split');
    await expect(splitSection).toBeVisible();
    const boughtChecks = splitSection.locator('.split__group li.is-done svg');
    await expect(boughtChecks.first()).toBeVisible();
    expect(await boughtChecks.count()).toBe(3);
    const checkBox = await boughtChecks.first().boundingBox();
    expect(checkBox).not.toBeNull();
    if (!checkBox) throw new Error('Missing checkBox');
    expect(checkBox.width).toBeGreaterThanOrEqual(12);
    expect(checkBox.width).toBeLessThanOrEqual(22);
    expect(checkBox.height).toBeGreaterThanOrEqual(12);
    expect(checkBox.height).toBeLessThanOrEqual(22);

    // 2. Claims trophy icon must also be bounded cleanly (~20x20px)
    const claimTrophy = page.locator('section.claim summary > svg');
    await expect(claimTrophy).toBeVisible();
    const trophyBox = await claimTrophy.boundingBox();
    expect(trophyBox).not.toBeNull();
    if (!trophyBox) throw new Error('Missing trophyBox');
    expect(trophyBox.width).toBeLessThanOrEqual(26);
    expect(trophyBox.height).toBeLessThanOrEqual(26);

    // Verify SplitCard pre-13:00 guardrail banner & midday countdown at 10:00 AM ICT
    await expect(splitSection).toContainText('Đợi sau 13:05 hãy đặt.');
    // one countdown on the screen: the next ticket's. The split card states its time.
    await expect(page.locator('[role="timer"]')).toHaveCount(1);
    await expect(splitSection).toContainText('hạn mua 20:30');

    // Verify primary 18:00 draw (Max 3D Pro) is promoted to Hero Next card while live Bingo18 is collapsed to quick-buy strip, with NO sms: link
    const nextSection = page.locator('section.next').first();
    await expect(nextSection).toContainText('quay 18:00 hôm nay, kỳ #00804');
    await expect(nextSection).toContainText('Hạn mua 17:45');
    const bingoStrip = page.locator('.bingo-quick-strip');
    await expect(bingoStrip).toContainText('Bingo18');
    await expect(bingoStrip).toContainText('10:06');
    await expect(bingoStrip).toContainText('#195779');
    await expect(bingoStrip).toContainText('hạn 10:05');
    await expect(page.locator('a[href^="sms:"]')).toHaveCount(0);
    await expect(
      splitSection.getByRole('button', { name: 'Dán SMS đã mua' }),
    ).toBeVisible();

    // 3. Full DOM & SVG audit in Light Mode
    await auditDomAndIcons(page, `Hôm nay Light (${testInfo.project.name})`);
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
    await page.screenshot({
      path: `/tmp/ui_audit_split_${testInfo.project.name}.png`,
      fullPage: true,
    });

    // 4. Open TicketSheet modal ("Ghi vé / Dán SMS"), verify opaque surface, test all real MoMo SMS strings + 30-line batch + NumberGrid
    await page.getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i }).click();
    const sheetDlg = page.locator('dialog[open]');
    await expect(sheetDlg).toBeVisible();
    await expect(sheetDlg.locator('a[href^="sms:"]')).toHaveCount(0);
    await auditDomAndIcons(
      page,
      `TicketSheet Free Modal (${testInfo.project.name})`,
    );
    await page.screenshot({
      path: `/tmp/ui_audit_sheet_${testInfo.project.name}.png`,
    });

    const smsBox = sheetDlg.locator('textarea.ticket-sheet__sms');
    await smsBox.fill('MOMO BINGO18 S D04 T 10000 MVHZZc');
    await expect(sheetDlg.locator('select').first()).toHaveValue('bingo18');

    await smsBox.fill('MOMO 3D K1 S 890 T 10000 M0c5Rs');
    await expect(sheetDlg.locator('select').first()).toHaveValue('max3d');
    await expect(
      sheetDlg.locator('button[data-subgame="max3d"]'),
    ).toHaveAttribute('aria-pressed', 'true');

    await smsBox.fill('MOMO 3DC K1 S 024 872 T 10000 MUPmb4');
    await expect(sheetDlg.locator('select').first()).toHaveValue('max3d');
    await expect(
      sheetDlg.locator('button[data-subgame="max3dplus"]'),
    ).toHaveAttribute('aria-pressed', 'true');

    await smsBox.fill('MOMO 3DP K1 S 480 229 T 10000 MqGy6e');
    await expect(sheetDlg.locator('select').first()).toHaveValue('max3dpro');

    // Paste 5 real MoMo Lotto 5/35 batch SMS messages (including pure-letter token MsJxPK + 14:02 timestamp = 30 tickets)
    await smsBox.fill(
      [
        'MOMO 535 K1 S 05 08 23 24 29-01 S 02 03 27 31 34-12 S 07 12 20 25 33-02 S 10 11 13 16 26-01 S 06 14 18 22 28-12 S 09 15 17 30 32-02 M27t7C\n14:02',
        'MOMO 535 K1 S 01 04 19 21 35-01 S 06 08 16 20 27-12 S 02 11 12 14 17-02 S 07 13 19 28 30-01 S 01 15 22 24 26-12 S 03 04 18 23 32-02 MsJxPK\n14:02',
        'MOMO 535 K1 S 05 09 25 34 35-01 S 10 21 30 31 33-12 S 01 03 08 12 28-01 S 02 13 15 23 25-02 S 04 07 10 22 34-12 S 05 06 26 32 33-01 MPx8UO\n14:02',
        'MOMO 535 K1 S 16 17 18 31 35-02 S 09 14 19 20 29-12 S 11 21 24 27 30-01 S 04 08 13 17 33-02 S 02 05 16 19 22-01 S 07 14 24 31 32-12 M13YpB\n14:02',
        'MOMO 535 K1 S 03 20 26 30 35-02 S 01 11 18 25 29-01 S 09 10 23 27 28-12 S 06 12 15 21 34-02 S 08 22 25 30 31-01 S 01 02 10 20 32-12 M70mja\n14:02',
      ].join('\n'),
    );
    await expect(sheetDlg.locator('select').first()).toHaveValue('lotto535');
    await expect(sheetDlg).toContainText('Đã đọc 30 bộ số từ tin nhắn');

    // Switch to Lotto 5/35 inside TicketSheet at 10:00 AM to audit NumberGrid .ball-chip + pre-13:00 warning
    await smsBox.fill('');
    await sheetDlg.locator('select').first().selectOption('lotto535');
    await expect(sheetDlg.locator('.number-grid')).toBeVisible();
    await expect(sheetDlg).toContainText('còn bán kỳ 13:00');
    await auditDomAndIcons(
      page,
      `TicketSheet Lotto 5/35 NumberGrid (${testInfo.project.name})`,
    );
    await sheetDlg.getByRole('button', { name: 'Đóng' }).click();
    await expect(sheetDlg).toHaveCount(0);

    // Also audit surfaced quick action (.ticket-quick "Đổi số"), "Tùy chọn vé" (.ticket-more), and slot-mode TicketSheet
    const heroCard = page.locator('section.next').first();
    const heroQuick = heroCard.locator('.ticket-quick');
    const heroMore = heroCard.locator('.ticket-more');
    await heroMore.locator('summary').click();
    await expect(
      heroMore.getByRole('button', { name: 'Sao chép bộ số' }),
    ).toBeVisible();
    await expect(
      heroMore.getByRole('button', { name: /Lưu số yêu thích|Bỏ lưu/i }),
    ).toBeVisible();
    for (const name of ['Cách mua', 'Vì sao'])
      await expect(heroMore.getByRole('button', { name })).toBeVisible();
    await heroQuick.getByRole('button', { name: /Đổi số/i }).click();
    await expect(sheetDlg).toBeVisible();
    await auditDomAndIcons(
      page,
      `TicketSheet Slot Modal (${testInfo.project.name})`,
    );
    await sheetDlg.getByRole('button', { name: 'Đóng' }).click();
    await expect(sheetDlg).toHaveCount(0);

    // 5. Toggle Dark Mode + Chữ to (large text) and verify zero layout or SVG overflow
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
      document.documentElement.setAttribute('data-text', 'lg');
    });
    await auditDomAndIcons(
      page,
      `Hôm nay Dark + Chữ to (${testInfo.project.name})`,
    );

    // 6. Extra-compact 360px phone & 820px tablet viewport checks
    if (testInfo.project.name === 'phone') {
      await page.setViewportSize({ width: 360, height: 740 });
      await auditDomAndIcons(page, 'Hôm nay 360px Compact Phone');
    } else {
      await page.setViewportSize({ width: 820, height: 1180 });
      await auditDomAndIcons(page, 'Hôm nay 820px Tablet');
    }

    expect(errs).toEqual([]);
  });

  test('Hôm nay puts the ticket to buy first, confirms a purchase visibly, and the SMS box rejects unreadable text', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await page.setViewportSize({ width: 390, height: 664 });
    await installSignedInMocks(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Hôm nay',
      { timeout: 15_000 },
    );

    // The primary button is on the first screen, above the fixed tab bar; the claim card is one collapsed line below it.
    const buyBtn = page
      .locator('section.next')
      .getByRole('button', { name: 'Tôi đã mua', exact: true });
    const buyBox = await buyBtn.boundingBox();
    const tabsBox = await page.locator('nav.tabs').boundingBox();
    if (!buyBox || !tabsBox) throw new Error('Missing buy button or tab bar');
    expect(buyBox.y + buyBox.height).toBeLessThanOrEqual(tabsBox.y);
    const claim = page.locator('section.claim details').first();
    await expect(claim).not.toHaveAttribute('open', '');
    await expect(claim.locator('summary')).toContainText(
      /trúng .* ngày để lĩnh/,
    );
    const claimBox = await claim.boundingBox();
    if (!claimBox) throw new Error('Missing claim card');
    expect(claimBox.y).toBeGreaterThan(buyBox.y);
    await claim.locator('summary').click();
    await expect(
      claim.getByRole('button', { name: 'Đã nhận tiền' }),
    ).toBeVisible();

    // The month line's accessible name is its visible text (axe label-content-name-mismatch).
    await expect(page.locator('a.budget-pill')).not.toHaveAttribute(
      'aria-label',
      /.*/,
    );

    // Buying swaps the hero card for the next ticket: a visible confirmation with undo appears next to it.
    await buyBtn.click();
    const okNote = page.locator('.ticket-swipe-area > .notice.is-ok');
    await expect(okNote).toContainText('Đã ghi nhận mua vé Max 3D Pro');
    await expect(
      okNote.getByRole('button', { name: 'Hoàn tác' }),
    ).toBeVisible();

    // SMS box: a kỳ with no date resolves the upcoming draw; unreadable text says so and drops the pasted numbers.
    await page.getByRole('button', { name: /^Ghi vé( \/ Dán SMS)?$/i }).click();
    const dlg = page.locator('dialog[open]');
    const sms = dlg.locator('#sheet-sms');
    await sms.fill('MEGA 6/45\nKY #01589\nA: 04 12 19 25 38 44');
    await expect(dlg.locator('input[type="date"]')).toHaveValue('2026-11-18');
    const picked = dlg.locator('button[aria-pressed="true"]', {
      hasText: /^04$/,
    });
    await expect(picked).toHaveCount(1);
    await sms.fill('xin chao day khong phai sms');
    await expect(dlg.getByRole('alert')).toContainText(
      'Không đọc được tin nhắn này',
    );
    await expect(picked).toHaveCount(0);
    await expect(dlg.locator('input[type="date"]')).toHaveValue('2026-11-12');
  });

  test('Signed-in multi-route sweep (/so-ve, /ket-qua, /phuong-phap, /thiet-lap, /ung-ho, /chinh-sach-rieng-tu)', async ({
    page,
  }, testInfo) => {
    const errs: string[] = [];
    page.on('pageerror', (x) => errs.push(x.message));

    await installSignedInMocks(page, true);

    for (const [routePath, marker] of [
      ['/so-ve', 'Sổ vé'],
      ['/ket-qua', 'Các kỳ quay'],
      ['/phuong-phap', 'Tiền nhận lại'],
      ['/thiet-lap', 'Ngân sách'],
      ['/ung-ho', 'Ủng hộ tác giả'],
      ['/chinh-sach-rieng-tu', 'Chính sách quyền riêng tư'],
    ] as const) {
      await page.goto(routePath);
      await expect(page.getByText(marker).first()).toBeVisible({
        timeout: 15_000,
      });
      await auditDomAndIcons(page, `${routePath} (${testInfo.project.name})`);

      // On /so-ve and /ket-qua, also switch internal sub-tabs and audit each sub-tab
      if (routePath === '/so-ve') {
        for (const tabLabel of ['Vé đã mua', 'Thống kê']) {
          const tab = page.getByRole('tab', {
            name: new RegExp(tabLabel, 'i'),
          });
          if ((await tab.count()) > 0) {
            await tab.click();
            await auditDomAndIcons(
              page,
              `/so-ve [${tabLabel}] (${testInfo.project.name})`,
            );
          }
        }
      }
      if (routePath === '/ket-qua') {
        const mineTab = page.getByRole('tab', { name: /Vé của tôi/i });
        if ((await mineTab.count()) > 0) {
          await mineTab.click();
          await auditDomAndIcons(
            page,
            `/ket-qua [Vé của tôi] (${testInfo.project.name})`,
          );
        }
      }
    }

    expect(errs).toEqual([]);
  });

  test('Guest multi-route sweep + Sign-In dialog GoogleG SVG + Dò vé multi-stake settlement', async ({
    page,
  }, testInfo) => {
    const errs: string[] = [];
    page.on('pageerror', (x) => errs.push(x.message));

    await installSignedInMocks(page, false);

    for (const [routePath, marker] of [
      ['/', 'Chơi Vietlott có kế hoạch'],
      ['/so-ve', 'Sổ vé'],
      ['/ket-qua', 'Các kỳ quay'],
      ['/phuong-phap', 'Tiền nhận lại'],
      ['/thiet-lap', 'Lưu kế hoạch'],
      ['/ung-ho', 'Ủng hộ tác giả'],
      ['/chinh-sach-rieng-tu', 'Chính sách quyền riêng tư'],
    ] as const) {
      await page.goto(routePath);
      await expect(page.getByText(marker).first()).toBeVisible({
        timeout: 15_000,
      });
      await auditDomAndIcons(
        page,
        `Guest ${routePath} (${testInfo.project.name})`,
      );
    }

    // Open Sign-In dialog on '/' and verify GoogleG SVG icon + dialog geometry
    await page.goto('/');
    const signInBtn = page.getByRole('button', { name: /Đăng nhập/i }).first();
    await signInBtn.click();
    const authDlg = page.locator('dialog[open]');
    await expect(authDlg).toBeVisible();
    await auditDomAndIcons(
      page,
      `Guest Sign-In Dialog (${testInfo.project.name})`,
    );
    await authDlg.getByRole('button', { name: 'Đóng' }).click();
    await expect(authDlg).toHaveCount(0);

    // Verify Dò vé on /ket-qua with Power 6/55 5-number hit (Giải Nhất = 40.000.000 đ -> 38.000.000 đ sau thuế)
    await page.goto('/ket-qua?view=check');
    await page.locator('.check__nums input').fill('03 14 22 35 44 01');
    await page.getByRole('button', { name: 'Dò', exact: true }).click();
    await expect(page.locator('.check__verdict')).toContainText('38.000.000');
    await auditDomAndIcons(
      page,
      `Guest /ket-qua Dò vé (${testInfo.project.name})`,
    );

    expect(errs).toEqual([]);
  });

  test('Post-draw Chia giải settlement on Hôm nay, SMS wrong-draw 1-tap switch, and Bingo18 dual-draw handoff banner', async ({
    page,
  }, testInfo) => {
    const errs: string[] = [];
    page.on('pageerror', (x) => errs.push(x.message));

    await installSignedInMocks(page, true, {
      nowIso: '2026-11-12T23:55:00+07:00',
      extraSettlements: [
        {
          ticket_id: 'lotto535_2026-11-12T21_usr_ui_audit',
          status: 'settled',
          prize_label: 'Giải Năm',
          prize_rule: 30_000,
          prize_after_tax: 30_000,
        },
        {
          ticket_id: 'lotto535_2026-11-12T21#2_usr_ui_audit',
          status: 'settled',
          prize_label: 'Không trúng',
          prize_rule: 0,
          prize_after_tax: 0,
        },
        {
          ticket_id: 'lotto535_2026-11-12T21#3_usr_ui_audit',
          status: 'settled',
          prize_label: 'Không trúng',
          prize_rule: 0,
          prize_after_tax: 0,
        },
      ],
    });

    // Inject a Bingo18 pending handoff from 5 minutes earlier (#195895, 21:42) to verify cross-boundary dual-draw confirmation banner
    await page.addInitScript(() => {
      window.sessionStorage.setItem(
        'vf-pending-handoff',
        JSON.stringify({
          game: 'bingo18',
          slotKey: '195895',
          pickLabel: '1 số trùng · 4',
          appName: 'MoMo',
          at: Date.parse('2026-11-12T23:50:00+07:00'),
          expectedId: 195895,
          drawAt: Date.parse('2026-11-12T21:42:00+07:00'),
          pick: { bet: { type: 'one', num: 4 } },
          method: 'Tối ưu hoàn trả',
        }),
      );
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Hôm nay',
      { timeout: 15_000 },
    );

    // 1. Verify Chia giải summary row on Hôm nay shows draw ID #01004, Giải Năm (+30.000 đ), and link to /so-ve
    const splitDayRow = page
      .locator('.dayrow[data-game="lotto535"]')
      .filter({ hasText: 'Chia giải,' });
    await expect(splitDayRow).toBeVisible();
    await expect(splitDayRow).toContainText('21:00, kỳ #01004');
    await expect(splitDayRow).toContainText('Trúng 1/3 vé · Giải Năm');
    await expect(splitDayRow).toContainText('+30.000');
    await expect(
      splitDayRow.getByRole('link', { name: /Xem vé trúng/i }),
    ).toBeVisible();

    // 2. Verify Bingo18 dual-draw post-handoff banner offers both #195895 (21:42) and #195896 (21:48)
    const handoffBanner = page.locator('.handoff-banner');
    await expect(handoffBanner).toBeVisible();
    await expect(handoffBanner).toContainText('Kỳ #195895, 21:42');
    await expect(handoffBanner).toContainText('Kỳ #195896, 21:48');

    await auditDomAndIcons(
      page,
      `Post-draw Chia giải win + Bingo18 handoff (${testInfo.project.name})`,
    );

    // 3. Click "Mã kỳ khác / Dán SMS" on handoff banner -> opens slot-mode TicketSheet with SMS box open -> paste #01003 SMS -> verify 1-tap switch
    await handoffBanner.getByRole('button', { name: 'Mã kỳ khác' }).click();
    const sheetDlg = page.locator('dialog[open]');
    await expect(sheetDlg).toBeVisible();
    await expect(sheetDlg).toContainText('kỳ #195895');

    const smsBox = sheetDlg.locator('textarea.ticket-sheet__sms');
    await expect(smsBox).toBeVisible();
    await smsBox.fill(
      'Vietlott SMS: LOTTO 5/35 Ky #01003 Ngay 12/11/2026 13:00 A: 02 08 12 19 31 + 05',
    );
    await expect(sheetDlg).toContainText(
      'Tin nhắn SMS là của Lotto 5/35 kỳ #01003 · 13:00',
    );
    await auditDomAndIcons(
      page,
      `TicketSheet SMS wrong-draw alert (${testInfo.project.name})`,
    );

    await sheetDlg
      .getByRole('button', {
        name: /Chuyển sang lưu đúng Lotto 5\/35 kỳ #01003/i,
      })
      .click();
    await expect(sheetDlg).toContainText('13:00');
    await expect(sheetDlg).toContainText('kỳ #01003');
    await sheetDlg.getByRole('button', { name: 'Đóng' }).click();
    await expect(sheetDlg).toHaveCount(0);

    expect(errs).toEqual([]);
  });

  test('UX v6 end-to-end: 6-mode GameLogo without HOT, LiveJackpotStrip, mobile TTS, Favorites manager, Kết quả mode switch, and Sổ vé same-draw grouping', async ({
    page,
  }, testInfo) => {
    const errs: string[] = [];
    page.on('pageerror', (x) => errs.push(x.message));

    let ttsCalls = 0;
    await page.route('**/api/tts**', async (route) => {
      ttsCalls += 1;
      await route.fulfill({ status: 503, body: 'offline fallback test' });
    });

    await installSignedInMocks(page, true);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Hôm nay',
      { timeout: 15_000 },
    );

    // 1. GameLogo SVG data URIs render with 0 "HOT" badge text
    const logoSrcs = await page
      .locator('img.game-logo')
      .evaluateAll((els) =>
        els.map((el) => (el as HTMLImageElement).getAttribute('src') ?? ''),
      );
    expect(logoSrcs.length).toBeGreaterThan(0);
    for (const src of logoSrcs) {
      expect(decodeURIComponent(src)).not.toContain('>HOT<');
    }

    // 2. Mobile TTS button inside "Tùy chọn vé" invokes /api/tts and falls back cleanly without uncaught errors
    const heroMore = page.locator('section.next .ticket-more').first();
    await heroMore.locator('summary').click();
    await heroMore.getByRole('button', { name: /Đọc to/i }).click();
    await expect.poll(() => ttsCalls).toBeGreaterThan(0);

    // 3. LiveJackpotStrip opens TicketSheet for Power 6/55 with surfaced Favorite & History check buttons
    await page.locator('.jp-strip__item[data-game="power655"]').click();
    const sheetDlg = page.locator('dialog[open]');
    await expect(sheetDlg).toBeVisible();
    await expect(sheetDlg.locator('select').first()).toHaveValue('power655');
    // Select 6 balls quickly via random button so singlePick is valid even in free mode
    await sheetDlg.getByRole('button', { name: /Chọn ngẫu nhiên/i }).click();
    await expect(
      sheetDlg.getByRole('button', { name: /Lưu số yêu thích|Đã lưu/i }),
    ).toBeVisible();
    await sheetDlg.getByRole('button', { name: 'Từng về chưa?' }).click();
    await expect(sheetDlg).toContainText(/kỳ đã qua/i);
    await sheetDlg.getByRole('button', { name: 'Đóng' }).click();
    await expect(sheetDlg).toHaveCount(0);

    // 4. /ket-qua tab switch: phone uses 3 tabs (Mở thưởng, Dò vé, Giải & Thuế); desktop shows 2 tabs (Mở thưởng & Dò vé | Giải & Thuế)
    await page.goto('/ket-qua');
    await expect(page.locator('#draws-h')).toBeVisible();
    await expect(
      page
        .locator('fieldset[aria-label="Lọc kết quả theo trò chơi"]')
        .locator('button'),
    ).toHaveCount(6);
    if (testInfo.project.name === 'phone') {
      await page.getByRole('button', { name: 'Dò vé', exact: true }).click();
    }
    await expect(page.locator('#check-h')).toBeVisible();
    await page
      .getByRole('button', { name: 'Giải & Thuế', exact: true })
      .click();
    await expect(page.locator('.prize-guide').first()).toBeVisible();
    await auditDomAndIcons(
      page,
      `/ket-qua check-first (${testInfo.project.name})`,
    );

    // 5. /thiet-lap consolidates to 6 plan modes, removes JSON file backup/restore, and supports direct Favorite input
    await page.goto('/thiet-lap');
    await page.getByRole('button', { name: 'Sửa trò chơi' }).click();
    await expect(page.locator('ul.games > li')).toHaveCount(6);
    await expect(page.getByText(/Tải tệp JSON|Khôi phục từ tệp/i)).toHaveCount(
      0,
    );
    await page.getByRole('tab', { name: 'Tài khoản' }).click();
    await expect(page.getByText('Đồng bộ dữ liệu')).toBeVisible();
    await page.getByRole('tab', { name: 'Bộ số ruột' }).click();
    await page.getByRole('button', { name: /Thêm bộ số mới/i }).click();
    await expect(page.locator('.fav-add-form .number-grid')).toBeVisible();
    await auditDomAndIcons(
      page,
      `/thiet-lap + Favorite form (${testInfo.project.name})`,
    );

    // 6. /so-ve post-draw groups multi-line same-draw tickets cleanly and expands via "Bung từng vé"
    await page.clock.setFixedTime(new Date('2026-11-13T08:00:00+07:00'));
    await page.goto('/so-ve');
    await expect(page.locator('.tk-group').first()).toBeVisible();
    await page.getByRole('button', { name: 'Bung từng vé' }).click();
    await expect(
      page.getByRole('button', { name: 'Gộp cùng kỳ' }),
    ).toBeVisible();
    await auditDomAndIcons(
      page,
      `/so-ve expanded multi-line (${testInfo.project.name})`,
    );

    expect(errs).toEqual([]);
  });
});
