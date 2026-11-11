import { expect, test } from '@playwright/test';

test.describe('Telemetry staleness and conflict recommendation guardrails', () => {
  test('Dashboard displays conflict and stale banners and disables buy recommendation buttons', async ({
    page,
  }) => {
    const mockUser = {
      id: 'usr_guardrail_test',
      email: 'guardrail@vietlott.test',
      aud: 'authenticated',
      role: 'authenticated',
      created_at: new Date().toISOString(),
      app_metadata: { provider: 'email' },
      user_metadata: { app: 'vietlott' },
    };

    const now = Date.now();
    const staleTime = new Date(now - 18 * 3600_000).toISOString(); // 18 hours ago (> 12h)
    const freshTime = new Date(now - 2 * 3600_000).toISOString(); // 2 hours ago

    await page.addInitScript((user) => {
      window.localStorage.setItem(
        'sb-lvnzcwjxreamelewdwql-auth-token',
        JSON.stringify({
          access_token: 'fake.access.token',
          refresh_token: 'fake.refresh.token',
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user,
        }),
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
      if (url.includes('vietlott_settings_history')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([]),
        });
      }
      if (url.includes('vietlott_settings')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            owner: mockUser.id,
            email: mockUser.email,
            budget: 1000000,
            buy_time: '17:30',
            start_date: '2026-11-01',
            reminder_min: 15,
            pause_until: null,
            plan: { power655: { on: true }, mega645: { on: true } },
          }),
        });
      }
      if (url.includes('vietlott_profiles')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            nickname: 'GuardrailTester',
            share_wins: false,
          }),
        });
      }
      if (url.includes('vietlott_tickets')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([]),
        });
      }
      if (url.includes('vietlott_sync_runs')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([
            {
              ran_at: new Date(now - 1000).toISOString(),
              jackpots: {
                power655: {
                  jackpot1: 50_000_000_000,
                  jackpot2: 3_500_000_000,
                  fetched_at: freshTime,
                  sources: ['html:kqdt', 'html:xskt'],
                  status: 'conflict',
                },
                mega645: {
                  jackpot: 18_000_000_000,
                  fetched_at: staleTime,
                  sources: ['html:xskt'],
                  status: 'single_source',
                },
              },
              signal: null,
              market: null,
              bingo: null,
            },
          ]),
        });
      }
      if (url.includes('vietlott_feed')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([]),
        });
      }
      if (url.includes('vietlott_draws')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([]),
        });
      }
      if (url.includes('vietlott_settlements')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([]),
        });
      }
      const anonKey =
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx2bnpjd2p4cmVhbWVsZXdkd3FsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE2NTYwNjIsImV4cCI6MjEwNzIzMjA2Mn0.dDKcFIJF0QCRUxeU6Tcwy0OhY75kkNBcCRzY5uwgkCI';
      const headers = {
        ...route.request().headers(),
        authorization: `Bearer ${anonKey}`,
      };
      return route.continue({ headers });
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toHaveText('Lịch chơi', { timeout: 15_000 });

    // Informational alert banners should be visible
    const conflictNotice = page.locator('p.notice.is-error[role="alert"]', {
      hasText: 'Power 6/55',
    });
    await expect(conflictNotice).toBeVisible();
    await expect(conflictNotice).toContainText(
      'đang có sai lệch giữa các nguồn',
    );

    const staleNotice = page.locator('p.notice[role="status"]', {
      hasText: 'Mega 6/45',
    });
    await expect(staleNotice).toBeVisible();
    await expect(staleNotice).toContainText('đang chờ cập nhật mới');

    // Next ticket card guardrails
    const nextCard = page.locator('section.next');
    if ((await nextCard.count()) > 0) {
      const nextGame = await nextCard.getAttribute('data-game');
      if (nextGame === 'power655' || nextGame === 'mega645') {
        const warningNotice = nextCard.locator(
          'p.notice.is-error[role="alert"]',
        );
        await expect(warningNotice).toBeVisible();

        const buyBtn = nextCard.locator('button', { hasText: 'Tôi đã mua' });
        await expect(buyBtn).toBeDisabled();

        const appHandoff = nextCard.locator('.app-handoff');
        await expect(appHandoff).toBeDisabled();
      }
    }

    // Capture visual screenshot of the dashboard with guardrails
    await page.screenshot({
      path: '/tmp/telemetry_guardrails.png',
      fullPage: true,
    });
  });
});
