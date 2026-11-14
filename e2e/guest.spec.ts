// A signed-out visitor: every page renders without errors or sideways scrolling; Kết quả lists and pages draws and Dò vé
// settles a ticket; the sign-in dialog offers Google and email; Chữ to survives a reload.
import { expect, type Page, test } from '@playwright/test';

/** Opens a "Thêm" / "Lọc" disclosure (details.more) the way a user would, if it is still closed. */
async function openMore(page: Page, selector: string) {
  const d = page.locator(selector).first();
  if ((await d.getAttribute('open')) === null)
    await d.locator('> summary').click();
}

const errors = (page: Page) => {
  const e: string[] = [];
  page.on('pageerror', (x) => e.push(x.message));
  page.on(
    'console',
    (m) =>
      m.type() === 'error' &&
      !/favicon|Failed to load resource/.test(m.text()) &&
      e.push(m.text()),
  );
  return e;
};
const noSideScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(0);

test.beforeEach(async ({ page }) => {
  await page.route('http://localhost:54321/rest/v1/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '[]',
    });
  });
});

for (const [path, text] of [
  ['/', 'Chơi Vietlott có kế hoạch'],
  ['/so-ve', 'Sổ vé'],
  ['/ket-qua', 'Các kỳ quay'],
  ['/phuong-phap', 'Giá trị kỳ vọng trên mỗi 10.000 đ tiền vé'],
  ['/thiet-lap', 'Đăng nhập hoặc tạo tài khoản'],
  ['/chinh-sach-rieng-tu', 'Chính sách quyền riêng tư'],
  ['/ung-ho', 'Ủng hộ tác giả'],
] as const) {
  test(`${path} renders`, async ({ page }) => {
    const e = errors(page);
    await page.goto(path);
    await expect(page.getByText(text).first()).toBeVisible();
    if (path === '/ung-ho') {
      await expect(page.locator('a[href="momo://"]')).toBeVisible();
      await expect(
        page.locator('a[href="/momo-qr.jpg"][download]'),
      ).toBeVisible();
      const copyBtn = page.getByRole('button', { name: /số tài khoản/i });
      await expect(copyBtn).toBeVisible();
      await copyBtn.click();
      await expect(
        page.getByRole('button', { name: /đã chép số tài khoản/i }),
      ).toBeVisible();
      await expect(page.locator('.support__momo [role="status"]')).toHaveText(
        'Đã chép số tài khoản',
      );
    }
    await page.waitForLoadState('networkidle');
    await noSideScroll(page);
    expect(e).toEqual([]);
  });
}

test('ung-ho: MoMo deep link, credential copy triggers, and QR download link', async ({
  page,
}, testInfo) => {
  await page.goto('/ung-ho');

  // 1. Direct MoMo deep link
  const deepLink = page.locator('a[href="momo://"]');
  await expect(deepLink).toBeVisible();
  await expect(deepLink).toContainText('Mở ứng dụng MoMo');

  // 2. Credential copy triggers, temporary check feedback, and live region announcements
  const liveRegion = page.locator('.support__momo [role="status"]');
  await expect(liveRegion).toHaveAttribute('aria-live', 'polite');
  await expect(liveRegion).toHaveAttribute('aria-atomic', 'true');

  const accountBtn = page.getByRole('button', { name: /số tài khoản/i });
  await expect(accountBtn).toBeVisible();
  await accountBtn.click();
  await expect(accountBtn).toHaveAttribute(
    'aria-label',
    'Đã chép số tài khoản',
  );
  await expect(accountBtn).toContainText('Đã chép');
  await expect(liveRegion).toHaveText('Đã chép số tài khoản');

  const nameBtn = page.getByRole('button', { name: /người nhận/i });
  await expect(nameBtn).toBeVisible();
  await nameBtn.click();
  await expect(nameBtn).toHaveAttribute('aria-label', 'Đã chép tên người nhận');
  await expect(nameBtn).toContainText('Đã chép');
  await expect(liveRegion).toHaveText('Đã chép tên người nhận');

  // 3. QR download link
  const downloadLink = page.getByRole('link', { name: 'Lưu ảnh mã' });
  await expect(downloadLink).toBeVisible();
  await expect(downloadLink).toHaveAttribute('href', '/momo-qr.jpg');
  await expect(downloadLink).toHaveAttribute(
    'download',
    'ung-ho-vietlott-fortune-momo.jpg',
  );

  // 4. Screenshot artifact capture
  if (testInfo.project.name === 'phone') {
    await page.screenshot({ path: '/tmp/ung_ho_mobile.png' });
  } else {
    await page.screenshot({ path: '/tmp/ung_ho_desktop.png' });
  }
});

test('phuong-phap: renders distinct labels for expected returns and neutral audit copy', async ({
  page,
}) => {
  await page.goto('/phuong-phap');
  await expect(
    page.getByRole('heading', {
      name: 'Giá trị kỳ vọng trên mỗi 10.000 đ tiền vé',
    }),
  ).toBeVisible();
  await expect(
    page.getByText(
      /Kỳ vọng toán học lý thuyết tính từ xác suất và cơ cấu giải thưởng/,
    ),
  ).toBeVisible();
  await expect(page.locator('ul.bars')).toHaveAttribute(
    'aria-label',
    'Kỳ vọng toán học lý thuyết trên mỗi 10.000 đ tiền vé',
  );

  // Verify that effective badges and strategy adoption claims are not rendered
  await expect(page.getByText('có tác dụng', { exact: true })).toHaveCount(0);
  await expect(page.locator('.tag.ok:has-text("có tác dụng")')).toHaveCount(0);
  await expect(page.locator('.tag:has-text("có tác dụng")')).toHaveCount(0);
  await expect(page.getByText('chưa chắc', { exact: true })).toHaveCount(0);
  await expect(page.locator('.tag:has-text("chưa chắc")')).toHaveCount(0);
  await expect(
    page.getByText(/Một cách chọn số chỉ được dùng khi/),
  ).toHaveCount(0);

  // When details section is loaded, verify historical audit copy and neutral observation badges
  const detailsSec = page.locator('details.fold-sec');
  if ((await detailsSec.count()) > 0) {
    await detailsSec.locator('> summary').click();
    await expect(
      page.getByText(/Bảng dưới đây chỉ phục vụ kiểm chứng thống kê lịch sử/),
    ).toBeVisible();
    await expect(
      page.getByText(/Mỗi kỳ quay xổ số hoàn toàn độc lập và ngẫu nhiên/),
    ).toBeVisible();
    await expect(
      page.getByText(
        /ứng dụng luôn chọn số ngẫu nhiên và không áp dụng bất kỳ chiến thuật chọn số nào/,
      ),
    ).toBeVisible();

    // Open first game method details if available and verify table badges
    const firstMethod = page.locator('ul.methods details.method').first();
    if ((await firstMethod.count()) > 0) {
      await firstMethod.locator('> summary').click();
      const tableFold = firstMethod.locator('details.more');
      if ((await tableFold.count()) > 0) {
        await tableFold.locator('> summary').click();
        await expect(
          firstMethod.getByText('có tác dụng', { exact: true }),
        ).toHaveCount(0);
        await expect(
          firstMethod.getByText('chưa chắc', { exact: true }),
        ).toHaveCount(0);
      }
    }
  }

  await page.screenshot({
    path: '/tmp/phuong_phap_neutralized.png',
    fullPage: true,
  });
});

test('home: next draws and money back per game', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.up li').first()).toBeVisible();
  await expect(
    page.getByText('Mỗi 10.000 đ tiền vé trả lại bao nhiêu'),
  ).toBeVisible();
});

test('Kết quả: draws, another game, Xem thêm adds 30', async ({ page }) => {
  await page.goto('/ket-qua');
  // Latest results come before the check form.
  const headings = await page.locator('h2').allTextContents();
  expect(headings.indexOf('Các kỳ quay')).toBeLessThan(
    headings.indexOf('Dò vé'),
  );
  await page.getByRole('link', { name: 'Dò vé' }).click();
  await expect(page.locator('#check-h')).toBeInViewport();
  const rows = page.locator('.draws > li');
  await expect(rows.nth(5)).toBeVisible();
  const n = await rows.count();
  expect(n).toBeLessThan(15);
  await page.getByRole('button', { name: /Xem thêm 30 kỳ/ }).click();
  await expect(rows).toHaveCount(n + 30);
  await page.getByRole('button', { name: /^Mega 6\/45/ }).click();
  await expect(page.getByText(/Kỳ mới nhất #/)).toBeVisible();
});

test("Dò vé: the latest Power draw's own numbers win Jackpot 1, and multi-line SMS settles Dãy A & B", async ({
  page,
}) => {
  await page.goto('/ket-qua');
  await expect(page.getByText(/^Cập nhật \d/)).toBeVisible();
  const latest = page.locator('.latest .ball:not(.special)');
  await expect(latest.nth(5)).toBeVisible();
  const balls = (await latest.allTextContents()).slice(0, 6);
  const nums = balls.join(' ');
  await expect(
    page.locator('.check select').nth(1).locator('option'),
  ).not.toHaveCount(0);
  await page.locator('.check input').fill(nums);
  await page.getByRole('button', { name: 'Dò', exact: true }).click();
  await expect(page.locator('.check__verdict')).toContainText('Jackpot 1');
  // The result is scrolled into view and focused, not left under the fold.
  await expect(page.locator('.check__verdict')).toBeInViewport();
  await expect(page.locator('.check > .check__res')).toBeFocused();
  await expect(page.locator('.check__res.is-win .fw')).toBeAttached();
  await openMore(page, '.check__res-more');
  await page.getByRole('button', { name: 'Khoe vé trúng' }).click();
  await expect(page.getByText(/Đã tải ảnh vé trúng về máy/)).toBeVisible();

  // Multi-line SMS format: Dãy A matches first 3 numbers (50.000 đ), Dãy B matches all 6
  const allDrawn = new Set(
    (await page.locator('.latest .ball').allTextContents()).map((x) =>
      x.replace('ĐB', '').trim(),
    ),
  );
  const misses: string[] = [];
  for (let i = 1; i <= 55 && misses.length < 3; i++) {
    const s = String(i).padStart(2, '0');
    if (!allDrawn.has(s)) misses.push(s);
  }
  const lineA = [...balls.slice(0, 3), ...misses].join(' ');
  await page
    .locator('.check input')
    .fill(`Power 6/55 A: ${lineA} 10.000đ B: ${nums} 10.000đ`);
  await page.getByRole('button', { name: 'Dò', exact: true }).click();
  await expect(page.getByText('Dãy A', { exact: true })).toBeVisible();
  await expect(page.getByText('Dãy B', { exact: true })).toBeVisible();
  await expect(page.locator('.check__verdict')).toContainText('Trúng 2/2 dãy');
});

test('sign-in dialog offers Google and email', async ({ page }) => {
  await page.goto('/thiet-lap');
  await page
    .getByRole('button', { name: 'Đăng nhập hoặc tạo tài khoản' })
    .click();
  const dlg = page.locator('dialog[open]');
  await expect(
    dlg.getByRole('button', { name: 'Đăng nhập bằng Google' }),
  ).toBeVisible();
  await expect(dlg.getByLabel('Email')).toBeVisible();
  await expect(
    dlg.getByRole('button', { name: 'Quên mật khẩu?' }),
  ).toBeVisible();
});

test('sign-in dialog handles password reset flow with status feedback', async ({
  page,
}) => {
  await page.goto('/thiet-lap');
  await page
    .getByRole('button', { name: 'Đăng nhập hoặc tạo tài khoản' })
    .click();
  const dlg = page.locator('dialog[open]');
  const resetBtn = dlg.getByRole('button', { name: 'Quên mật khẩu?' });
  await expect(resetBtn).toBeVisible();

  // 1. Trigger reset without email to verify validation feedback
  await resetBtn.click();
  const notice = dlg.locator('[role="status"]');
  await expect(notice).toBeVisible();
  await expect(notice).toHaveClass(/is-error/);
  await expect(notice).toContainText(
    'Vui lòng nhập email để đặt lại mật khẩu.',
  );

  // 2. Intercept Supabase recover endpoint and submit reset request
  await page.route(/\/auth\/v1\/recover/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({}),
    });
  });

  await dlg.getByLabel('Email').fill('guest@example.com');
  await resetBtn.click();

  // 3. Verify success confirmation feedback
  await expect(notice).toBeVisible();
  await expect(notice).toHaveClass(/is-ok/);
  await expect(notice).toContainText(
    'Đã gửi email khôi phục mật khẩu. Vui lòng kiểm tra hộp thư của bạn.',
  );

  // 4. Capture screenshot of password reset feedback in auth dialog
  await page.screenshot({ path: '/tmp/auth_password_reset.png' });
});

test('sign-in dialog displays localized rate limit feedback for password reset', async ({
  page,
}) => {
  await page.goto('/thiet-lap');
  await page
    .getByRole('button', { name: 'Đăng nhập hoặc tạo tài khoản' })
    .click();
  const dlg = page.locator('dialog[open]');
  const resetBtn = dlg.getByRole('button', { name: 'Quên mật khẩu?' });

  await page.route(/\/auth\/v1\/recover/, async (route) => {
    await route.fulfill({
      status: 429,
      contentType: 'application/json',
      body: JSON.stringify({
        message:
          'For security purposes, you can only request this once every 60 seconds',
      }),
    });
  });

  await dlg.getByLabel('Email').fill('guest@example.com');
  await resetBtn.click();

  const notice = dlg.locator('[role="status"]');
  await expect(notice).toBeVisible();
  await expect(notice).toHaveClass(/is-error/);
  await expect(notice).toContainText(
    'Vì lý do bảo mật, bạn chỉ có thể yêu cầu lại sau 60 giây.',
  );
});

test('password recovery flow: displays UpdatePassword dialog and saves password', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Đăng nhập' })).toBeVisible();

  // Mock user endpoint for updateUser
  await page.route(/\/auth\/v1\/user/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ id: 'u1', email: 'recovered@example.com' }),
    });
  });

  await page.evaluate(() => {
    const dummy = {
      access_token: 'fake-jwt',
      refresh_token: 'fake-refresh',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      token_type: 'bearer',
      user: { id: 'u1', email: 'recovered@example.com' },
    };
    // Support either localhost or remote hostname for auth token storage
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('sb-') && key.endsWith('-auth-token')) {
        localStorage.setItem(key, JSON.stringify(dummy));
      }
    }
    localStorage.setItem('sb-localhost-auth-token', JSON.stringify(dummy));
    localStorage.setItem(
      'sb-lvnzcwjxreamelewdwql-auth-token',
      JSON.stringify(dummy),
    );
    window.dispatchEvent(new Event('vf-recovery'));
  });

  const dlg = page.locator('dialog[open]');
  await expect(dlg).toBeVisible();
  await expect(
    dlg.getByRole('heading', { name: 'Đặt lại mật khẩu' }),
  ).toBeVisible();
  await expect(dlg.getByLabel('Mật khẩu mới')).toBeVisible();

  // Enter new password and save
  await dlg.getByLabel('Mật khẩu mới').fill('newpassword123');
  await dlg.getByRole('button', { name: 'Lưu mật khẩu' }).click();

  const notice = dlg.locator('[role="status"]');
  await expect(notice).toBeVisible();
  await expect(notice).toHaveClass(/is-ok/);
  await expect(notice).toContainText('Đã cập nhật mật khẩu mới.');

  await page.screenshot({ path: '/tmp/auth_password_update.png' });
});

test('Chữ to is kept after a reload', async ({ page }) => {
  await page.goto('/');
  const h1 = page.locator('.hero h1');
  await expect(h1).toBeVisible();
  const before = await h1.evaluate((x) =>
    parseFloat(getComputedStyle(x).fontSize),
  );
  await page.getByRole('button', { name: 'Chữ to' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Chữ to' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(h1).toBeVisible();
  expect(
    await h1.evaluate((x) => parseFloat(getComputedStyle(x).fontSize)),
  ).toBeGreaterThan(before * 1.1);
});

test('offline: the saved tickets of today open with no connection', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const days = [
      {
        label: 'Hôm nay, thứ ba 10/11',
        split: 0,
        items: [
          {
            game: 'Max 3D',
            time: '18:00',
            id: '',
            numbers: '516',
            status: 'cần mua trước 17:45',
          },
        ],
      },
    ];
    await (await caches.open('vf-offline')).put(
      '/__vf-today',
      new Response(JSON.stringify({ savedAt: Date.now(), days })),
    );
  });
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await context.setOffline(true);
  // setOffline can reach the service worker a moment after the page: retry the reload until the worker sees no network
  await expect(async () => {
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Bạn đang không có mạng' }),
    ).toBeVisible({ timeout: 3000 });
  }).toPass();
  await expect(page.getByText('516')).toBeVisible();
  await expect(page.getByText('cần mua trước 17:45')).toBeVisible();
  await context.setOffline(false);
});

test('Dò vé: historical lookup controls for date and draw ID', async ({
  page,
}) => {
  await page.goto('/ket-qua');
  await openMore(page, '.check__more');
  const dateInput = page.locator('.check__lookup input[type="date"]');
  const drawIdInput = page.locator('.check__lookup input[type="number"]');
  await expect(dateInput).toBeVisible();
  await expect(drawIdInput).toBeVisible();

  const minDate = await dateInput.getAttribute('min');
  const maxDate = await dateInput.getAttribute('max');
  expect(minDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(maxDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

  await drawIdInput.fill('99999999');
  await page.getByRole('button', { name: 'Tìm kỳ' }).click();
  await expect(page.locator('.notice.is-error')).toBeVisible();
  await expect(page.locator('.notice.is-error')).toContainText(
    'Không tìm thấy kỳ quay #99999999',
  );
});

test('Kết quả: search controls filter by draw ID, date, clear filters, and handle empty state', async ({
  page,
}) => {
  await page.goto('/ket-qua');
  await openMore(page, '.draws__find');
  const searchBar = page.locator('.draws__search');
  await expect(searchBar).toBeVisible();

  const drawIdInput = searchBar.locator('input[type="number"]');
  const dateInput = searchBar.locator('input[type="date"]');
  const clearBtn = searchBar.getByRole('button', { name: 'Xóa bộ lọc' });

  await expect(drawIdInput).toBeVisible();
  await expect(dateInput).toBeVisible();
  await expect(clearBtn).toBeVisible();

  // Date picker bounds: min is game operational history, max is today
  const minDate = await dateInput.getAttribute('min');
  const maxDate = await dateInput.getAttribute('max');
  expect(minDate).toBe('2017-08-01'); // Power 6/55 start date
  expect(maxDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

  // 1. Direct draw ID verification
  await drawIdInput.fill('1420');
  const rows = page.locator('.draws > li');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('#01420');

  // 2. Non-existent draw ID displays empty state message with instructions
  await drawIdInput.fill('99999999');
  await expect(page.locator('.notice.is-error')).toBeVisible();
  await expect(page.locator('.notice.is-error')).toContainText(
    'Không tìm thấy kỳ quay #99999999',
  );
  await expect(page.locator('.notice.is-error')).toContainText(
    'Vui lòng kiểm tra lại số kỳ trên vé',
  );
  await expect(page.getByText(/Không tìm thấy kỳ quay #99999999/)).toHaveCount(
    1,
  );

  // 3. Clear button resets active filters and restores the latest draws
  await clearBtn.click();
  await expect(drawIdInput).toHaveValue('');
  await expect(dateInput).toHaveValue('');
  await expect(page.locator('.draws > li').nth(5)).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Xem thêm 30 kỳ/ }),
  ).toBeVisible();

  // 4. Switching game chip clears filters and updates operational minDate
  await drawIdInput.fill('1420');
  await expect(drawIdInput).toHaveValue('1420');
  await page.getByRole('button', { name: /^Mega 6\/45/ }).click();
  await expect(drawIdInput).toHaveValue('');
  const megaMinDate = await dateInput.getAttribute('min');
  expect(megaMinDate).toBe('2016-07-20'); // Mega 6/45 start date
});

test('capture search controls screenshots', async ({ page }) => {
  await page.goto('/ket-qua');
  await openMore(page, '.draws__find');
  const searchBar = page.locator('.draws__search');
  await expect(searchBar).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: '/tmp/draw_search_controls.png' });

  // Filter by Draw ID 1420
  await searchBar.locator('input[type="number"]').fill('1420');
  await expect(page.locator('.draws > li').first()).toContainText('#01420');
  await page.screenshot({ path: '/tmp/draw_search_filtered.png' });

  // Filter by non-existent draw ID 99999999
  await searchBar.locator('input[type="number"]').fill('99999999');
  await expect(page.locator('.notice.is-error')).toBeVisible();
  await page.screenshot({ path: '/tmp/draw_search_empty_state.png' });
});

test('planner "Tự do theo trò" fits a narrow phone and caps the custom budget', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/thiet-lap');
  const custom = page.getByLabel('Ngân sách khác (đ)');
  await custom.fill('5000');
  await expect(page.getByText('Chưa đủ mua 1 vé')).toBeVisible();
  await custom.fill('999999999999');
  await expect(custom).toHaveValue('50.000.000');
  await page.getByRole('button', { name: 'Tự do theo trò' }).click();
  await expect(page.locator('.step .tag')).toBeVisible();
  const widest = await page.evaluate(() =>
    Math.max(
      ...[...document.querySelectorAll('main *')].map(
        (e) => e.getBoundingClientRect().right,
      ),
    ),
  );
  expect(widest).toBeLessThanOrEqual(320.5);
});
