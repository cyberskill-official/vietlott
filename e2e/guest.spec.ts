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

test('thiet-lap: renders explicit expected value copy for strategy cards and budget', async ({ page }) => {
  await page.goto('/thiet-lap');
  await expect(page.getByText(/Bỏ 10\.000 đ, kỳ vọng nhận lại/).first()).toBeVisible();
  await expect(page.getByText(/Kỳ vọng toán học mỗi 10\.000 đ tiền vé nhận lại/)).toBeVisible();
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

test('Dò vé: the latest Power draw\'s own numbers win Jackpot 1', async ({ page }) => {
  await page.goto('/ket-qua');
  const latest = page.locator('.latest .ball:not(.special)'); await expect(latest.nth(5)).toBeVisible();
  const nums = (await latest.allTextContents()).slice(0, 6).join(' ');
  await expect(page.locator('.check select').nth(1).locator('option')).not.toHaveCount(0);
  await page.locator('.check input').fill(nums); await page.getByRole('button', { name: 'Dò', exact: true }).click();
  await expect(page.locator('.check__verdict')).toContainText('Jackpot 1');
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
