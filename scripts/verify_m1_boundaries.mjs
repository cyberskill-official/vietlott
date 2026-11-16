import { chromium } from '@playwright/test';

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3100';

const VIEWPORTS = [
  { name: '320px (iPhone SE 1st gen)', width: 320, height: 568 },
  { name: '360px (Galaxy S Compact)', width: 360, height: 740 },
  { name: '375px (iPhone SE 2/3 / X)', width: 375, height: 667 },
  { name: '390px (iPhone 12/13/14)', width: 390, height: 844 },
  { name: '412px (Pixel 7 / Galaxy S20+)', width: 412, height: 915 },
  { name: '428px (iPhone 14 Plus / Pro Max)', width: 428, height: 926 },
];

const ROUTES = ['/', '/ung-ho', '/so-ve', '/ket-qua', '/thiet-lap'];
const TEXT_MODES = [
  { name: 'Normal', lg: false },
  { name: 'Chữ to (data-text="lg")', lg: true },
];
const USER_STATES = [
  { name: 'Guest', signedIn: false },
  { name: 'Signed-In', signedIn: true },
];

const mockUser = {
  id: 'usr_m1_challenger',
  email: 'challenger@vietlott.test',
  aud: 'authenticated',
  role: 'authenticated',
  created_at: '2026-11-01T00:00:00Z',
  app_metadata: { provider: 'email' },
  user_metadata: { app: 'vietlott' },
};

const mockTickets = [
  {
    id: 'lotto535_2026-11-12T21_usr_m1',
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
    id: 'mega645_2026-11-08_usr_m1',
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
    note: 'Mua tại đại lý',
  },
];

const mockSettlements = [
  {
    ticket_id: 'mega645_2026-11-08_usr_m1',
    status: 'settled',
    prize_label: 'Giải Nhất',
    prize_rule: 40_000_000,
    prize_after_tax: 38_000_000,
  },
];

async function setupMocks(page, signedIn) {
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
          salt: 'VF-CHALLENGER-2026',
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
        const prof = { nickname: 'Challenger', share_wins: true };
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(isSingle ? prof : [prof]),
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
      return route.continue();
    });
  }
}

async function auditPage(page) {
  return await page.evaluate(() => {
    for (const a of document.getAnimations()) {
      if (
        a.effect?.getComputedTiming().iterations === Number.POSITIVE_INFINITY
      ) {
        a.pause();
      } else {
        a.finish();
      }
    }
    const vw = window.innerWidth;
    const docOverflow = document.documentElement.scrollWidth - vw;
    const bodyOverflow = document.body.scrollWidth - vw;

    const clippedControls = [];
    const interactiveSelectors =
      'button, a, input, select, textarea, [role="button"], [role="tab"]';
    for (const el of Array.from(
      document.querySelectorAll(interactiveSelectors),
    )) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      // Skip controls inside intentionally scrollable containers
      if (
        el.closest(
          '.tabs, .chips, .filter-bar, .strip__days, .scroll, [role="tablist"]',
        )
      ) {
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;

      if (r.right > vw + 1 || r.left < -1) {
        clippedControls.push({
          tag: el.tagName.toLowerCase(),
          cls: el.className,
          text: (el.textContent ?? '').trim().slice(0, 30),
          rect: {
            left: Math.round(r.left),
            right: Math.round(r.right),
            width: Math.round(r.width),
            height: Math.round(r.height),
          },
          vw,
        });
      }
    }

    // Topbar inspection
    const topbar = document.querySelector('.topbar');
    let topbarData = null;
    if (topbar) {
      const tbRect = topbar.getBoundingClientRect();
      const wordmark = topbar.querySelector('.wordmark');
      const topbarUser = topbar.querySelector('.topbar__user');
      const wmRect = wordmark ? wordmark.getBoundingClientRect() : null;
      const userRect = topbarUser ? topbarUser.getBoundingClientRect() : null;
      const themeToggle = topbar.querySelector(
        '.topbar__user .iconbtn:last-child',
      );
      const themeRect = themeToggle
        ? themeToggle.getBoundingClientRect()
        : null;

      topbarData = {
        topbarRight: Math.round(tbRect.right),
        wordmark: wmRect
          ? {
              left: Math.round(wmRect.left),
              right: Math.round(wmRect.right),
              width: Math.round(wmRect.width),
              height: Math.round(wmRect.height),
            }
          : null,
        topbarUser: userRect
          ? {
              left: Math.round(userRect.left),
              right: Math.round(userRect.right),
              width: Math.round(userRect.width),
            }
          : null,
        themeToggleRight: themeRect ? Math.round(themeRect.right) : null,
        overlap:
          wmRect && userRect && wmRect.right > userRect.left
            ? Math.round(wmRect.right - userRect.left)
            : 0,
      };
    }

    // /ung-ho specific inspection
    let supportData = null;
    const supportCred = document.querySelector('.support__cred');
    if (supportCred) {
      const cRect = supportCred.getBoundingClientRect();
      const btn = supportCred.querySelector('.btn');
      const btnRect = btn ? btn.getBoundingClientRect() : null;
      const strong = supportCred.querySelector('strong');
      const strongRect = strong ? strong.getBoundingClientRect() : null;

      supportData = {
        credRight: Math.round(cRect.right),
        credWidth: Math.round(cRect.width),
        btnRight: btnRect ? Math.round(btnRect.right) : null,
        btnWidth: btnRect ? Math.round(btnRect.width) : null,
        strongRight: strongRect ? Math.round(strongRect.right) : null,
        overflow: cRect.right > vw,
      };
    }

    // Ball chips inspection
    const ballChips = [];
    for (const chip of Array.from(
      document.querySelectorAll('.ball-chip:not(.special)'),
    )) {
      const r = chip.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const aspectDiff = Math.abs(r.width - r.height);
      ballChips.push({
        w: Math.round(r.width),
        h: Math.round(r.height),
        aspectDiff: Math.round(aspectDiff),
        distorted: aspectDiff > 2 || r.width > 44 || r.width < 36,
      });
    }

    return {
      docOverflow,
      bodyOverflow,
      clippedControls,
      topbarData,
      supportData,
      ballChipsCount: ballChips.length,
      distortedBallChips: ballChips.filter((b) => b.distorted).slice(0, 5),
    };
  });
}

async function run() {
  console.log('='.repeat(70));
  console.log('M1 MOBILE VIEWPORT BOUNDARY CHALLENGE SUITE');
  console.log(`Base URL: ${BASE_URL}`);
  console.log('='.repeat(70));

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  let totalScenarios = 0;
  let passedScenarios = 0;
  let failedScenarios = 0;
  const failureReports = [];
  const metrics = [];

  for (const vp of VIEWPORTS) {
    console.log(
      `\n>>> Testing Viewport: ${vp.name} (${vp.width}x${vp.height})`,
    );

    for (const user of USER_STATES) {
      for (const mode of TEXT_MODES) {
        for (const route of ROUTES) {
          totalScenarios++;
          const label = `[${vp.width}px | ${user.name} | ${mode.name} | ${route}]`;

          const page = await browser.newPage({
            viewport: { width: vp.width, height: vp.height },
          });

          try {
            await setupMocks(page, user.signedIn);
            await page.goto(`${BASE_URL}${route}`, {
              waitUntil: 'domcontentloaded',
              timeout: 15000,
            });

            // Apply text mode
            if (mode.lg) {
              await page.evaluate(() => {
                document.documentElement.setAttribute('data-text', 'lg');
              });
            } else {
              await page.evaluate(() => {
                document.documentElement.removeAttribute('data-text');
              });
            }

            // Wait a tick for styles to settle
            await page.waitForTimeout(100);

            const report = await auditPage(page);

            const issues = [];
            if (report.docOverflow > 0) {
              issues.push(`html scrollWidth overflow: ${report.docOverflow}px`);
            }
            if (report.bodyOverflow > 0) {
              issues.push(
                `body scrollWidth overflow: ${report.bodyOverflow}px`,
              );
            }
            if (report.clippedControls.length > 0) {
              issues.push(
                `${report.clippedControls.length} clipped interactive control(s): ` +
                  report.clippedControls
                    .map(
                      (c) =>
                        `<${c.tag}> "${c.text}" [right: ${c.rect.right}px > ${c.vw}px]`,
                    )
                    .join('; '),
              );
            }
            if (report.topbarData) {
              if (report.topbarData.overlap > 0) {
                issues.push(
                  `topbar wordmark and user controls overlap by ${report.topbarData.overlap}px`,
                );
              }
              if (
                report.topbarData.themeToggleRight &&
                report.topbarData.themeToggleRight > vp.width
              ) {
                issues.push(
                  `topbar theme toggle extends offscreen: ${report.topbarData.themeToggleRight}px > ${vp.width}px`,
                );
              }
            }
            if (report.supportData?.overflow) {
              issues.push(
                `/ung-ho credential box overflows viewport: ${report.supportData.credRight}px > ${vp.width}px`,
              );
            }
            if (report.distortedBallChips.length > 0) {
              issues.push(
                `distorted ball chips: ` +
                  report.distortedBallChips
                    .map((b) => `${b.w}x${b.h}px (diff=${b.aspectDiff})`)
                    .join(', '),
              );
            }

            metrics.push({
              vp: vp.width,
              user: user.name,
              mode: mode.name,
              route,
              docOverflow: report.docOverflow,
              topbarThemeRight: report.topbarData?.themeToggleRight,
              supportCredRight: report.supportData?.credRight,
              passed: issues.length === 0,
            });

            if (issues.length > 0) {
              failedScenarios++;
              const failMsg = `FAIL: ${label} -> ${issues.join(' | ')}`;
              console.error(`  ❌ ${failMsg}`);
              failureReports.push({ label, issues });
            } else {
              passedScenarios++;
              if (route === '/' || route === '/ung-ho') {
                console.log(
                  `  ✅ ${label}: 0px overflow (Theme: ${report.topbarData?.themeToggleRight ?? 'N/A'}px, Cred: ${report.supportData?.credRight ?? 'N/A'}px)`,
                );
              }
            }
          } catch (err) {
            failedScenarios++;
            const errMsg = `ERROR: ${label} -> ${err.message}`;
            console.error(`  💥 ${errMsg}`);
            failureReports.push({ label, issues: [errMsg] });
          } finally {
            await page.close();
          }
        }
      }
    }
  }

  await browser.close();

  console.log(`\n${'='.repeat(70)}`);
  console.log('CHALLENGE SUMMARY');
  console.log(`Total Scenarios Tested: ${totalScenarios}`);
  console.log(`Passed: ${passedScenarios}`);
  console.log(`Failed: ${failedScenarios}`);
  console.log(`Verdict: ${failedScenarios === 0 ? 'APPROVE' : 'REJECT'}`);
  console.log('='.repeat(70));

  if (failureReports.length > 0) {
    console.error('\nFailure Details:');
    for (const f of failureReports) {
      console.error(`- ${f.label}`);
      for (const iss of f.issues) {
        console.error(`    ${iss}`);
      }
    }
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
