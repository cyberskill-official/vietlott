// A signed-out visitor: every page renders without errors or sideways scrolling; Kết quả lists and pages draws and Dò vé
// settles a ticket; the sign-in dialog offers Google and email; Chữ to survives a reload.
import { expect, test, type Page } from '@playwright/test';

const errors = (page: Page) => { const e: string[] = []; page.on('pageerror', (x) => e.push(x.message)); page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && e.push(m.text())); return e; };
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

for (const [path, text] of [['/', 'Chơi Vietlott có kế hoạch'], ['/ket-qua', 'Kết quả các kỳ quay'], ['/phuong-phap', 'Giá trị kỳ vọng trên mỗi 10.000 đ tiền vé'], ['/thiet-lap', 'Đăng nhập hoặc tạo tài khoản'],
  ['/chinh-sach-rieng-tu', 'Chính sách quyền riêng tư'], ['/ung-ho', 'Ủng hộ tác giả']] as const) {
  test(`${path} renders`, async ({ page }) => {
    const e = errors(page); await page.goto(path);
    await expect(page.getByText(text).first()).toBeVisible();
    await page.waitForLoadState('networkidle'); await noSideScroll(page); expect(e).toEqual([]);
  });
}

test('phuong-phap: renders distinct labels for expected returns', async ({ page }) => {
  await page.goto('/phuong-phap');
  await expect(page.getByRole('heading', { name: 'Giá trị kỳ vọng trên mỗi 10.000 đ tiền vé' })).toBeVisible();
  await expect(page.getByText(/Kỳ vọng toán học lý thuyết tính từ xác suất và cơ cấu giải thưởng/)).toBeVisible();
  await expect(page.locator('ul.bars')).toHaveAttribute('aria-label', 'Kỳ vọng toán học lý thuyết trên mỗi 10.000 đ tiền vé');
});

test('home: next draws and money back per game', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.up li').first()).toBeVisible();
  await expect(page.getByText('Mỗi 10.000 đ tiền vé trả lại bao nhiêu')).toBeVisible();
});

test('Kết quả: draws, another game, Xem thêm adds 30', async ({ page }) => {
  await page.goto('/ket-qua');
  const rows = page.locator('.draws > li'); await expect(rows.nth(20)).toBeVisible();
  const n = await rows.count();
  await page.getByRole('button', { name: /Xem thêm 30 kỳ/ }).click(); await expect(rows).toHaveCount(n + 30);
  await page.getByRole('button', { name: /^Mega 6\/45/ }).click(); await expect(page.getByText(/Mới nhất: kỳ #/)).toBeVisible();
});

test('Dò vé: the latest Power draw\'s own numbers win Jackpot 1, and multi-line SMS settles Dãy A & B', async ({ page }) => {
  await page.goto('/ket-qua');
  await expect(page.getByText(/Tự động cập nhật mỗi 30 phút sau giờ quay/)).toBeVisible();
  const latest = page.locator('.latest .ball:not(.special)'); await expect(latest.nth(5)).toBeVisible();
  const balls = (await latest.allTextContents()).slice(0, 6);
  const nums = balls.join(' ');
  await expect(page.locator('.check select').nth(1).locator('option')).not.toHaveCount(0);
  await page.locator('.check input').fill(nums); await page.getByRole('button', { name: 'Dò', exact: true }).click();
  await expect(page.locator('.check__verdict')).toContainText('Jackpot 1');
  await expect(page.locator('.check__res.is-win .fw')).toBeAttached();
  await page.getByRole('button', { name: 'Khoe vé trúng' }).click();
  await expect(page.getByText(/Đã tải ảnh vé trúng về máy/)).toBeVisible();

  // Multi-line SMS format: Dãy A matches first 3 numbers (50.000 đ), Dãy B matches all 6
  const allDrawn = new Set((await page.locator('.latest .ball').allTextContents()).map((x) => x.replace('ĐB', '').trim()));
  const misses: string[] = [];
  for (let i = 1; i <= 55 && misses.length < 3; i++) {
    const s = String(i).padStart(2, '0');
    if (!allDrawn.has(s)) misses.push(s);
  }
  const lineA = [...balls.slice(0, 3), ...misses].join(' ');
  await page.locator('.check input').fill(`Power 6/55 A: ${lineA} 10.000đ B: ${nums} 10.000đ`);
  await page.getByRole('button', { name: 'Dò', exact: true }).click();
  await expect(page.getByText('Dãy A', { exact: true })).toBeVisible();
  await expect(page.getByText('Dãy B', { exact: true })).toBeVisible();
  await expect(page.locator('.check__verdict')).toContainText('Trúng 2/2 dãy');
});

test('sign-in dialog offers Google and email', async ({ page }) => {
  await page.goto('/thiet-lap');
  await page.getByRole('button', { name: 'Đăng nhập hoặc tạo tài khoản' }).click();
  const dlg = page.locator('dialog[open]');
  await expect(dlg.getByRole('button', { name: 'Đăng nhập bằng Google' })).toBeVisible();
  await expect(dlg.getByLabel('Email')).toBeVisible();
});

test('Chữ to is kept after a reload', async ({ page }) => {
  await page.goto('/');
  const h1 = page.getByRole('heading', { level: 1 }), before = await h1.evaluate((x) => parseFloat(getComputedStyle(x).fontSize));
  await page.getByRole('button', { name: 'Chữ to' }).click(); await page.reload();
  await expect(page.getByRole('button', { name: 'Chữ to' })).toHaveAttribute('aria-pressed', 'true');
  expect(await h1.evaluate((x) => parseFloat(getComputedStyle(x).fontSize))).toBeGreaterThan(before * 1.1);
});

test('offline: the saved tickets of today open with no connection', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const days = [{ label: 'Hôm nay, thứ ba 10/11', split: 0, items: [{ game: 'Max 3D', time: '18:00', id: '', numbers: '516', status: 'cần mua trước 17:45' }] }];
    await (await caches.open('vf-offline')).put('/__vf-today', new Response(JSON.stringify({ savedAt: Date.now(), days })));
  });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Bạn đang không có mạng' })).toBeVisible();
  await expect(page.getByText('516')).toBeVisible();
  await expect(page.getByText('cần mua trước 17:45')).toBeVisible();
  await context.setOffline(false);
});

test('Dò vé: historical lookup controls for date and draw ID', async ({ page }) => {
  await page.goto('/ket-qua');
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
  await expect(page.locator('.notice.is-error')).toContainText('Không tìm thấy kỳ quay #99999999');
});
