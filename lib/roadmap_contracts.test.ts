import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

test('Theme color meta & dynamic sync match light/dark surface tokens', () => {
  const layout = read('app/layout.tsx');
  const theme = read('app/theme.tsx');
  assert.match(layout, /#f8f6f2/);
  assert.match(layout, /#121318/);
  assert.match(layout, /metadataBase/);
  assert.match(layout, /openGraph:/);
  assert.match(layout, /twitter:/);
  assert.match(layout, /meta\[name="theme-color"\]/);
  assert.match(theme, /THEME_COLOR_LIGHT\s*=\s*'#f8f6f2'/);
  assert.match(theme, /THEME_COLOR_DARK\s*=\s*'#121318'/);
  assert.match(theme, /syncThemeColor\(/);
});

test('OpenGraph image and route metadata layouts exist', () => {
  assert.equal(existsSync(join(ROOT, 'app/opengraph-image.tsx')), true);
  for (const route of [
    'ket-qua',
    'so-ve',
    'phuong-phap',
    'thiet-lap',
    'nhom',
  ]) {
    const file = join(ROOT, 'app', route, 'layout.tsx');
    assert.equal(
      existsSync(file),
      true,
      `Missing metadata layout for /${route}`,
    );
    const src = readFileSync(file, 'utf8');
    assert.match(src, /export const metadata:\s*Metadata/);
  }
});

test('Persistent footer appears on authenticated / and secondary pages without duplicating Guest', () => {
  const shell = read('app/shell.tsx');
  assert.match(shell, /registered \|\| path !== '\/'/);
  assert.match(shell, /className="meta fine links app-foot"/);
});

test('Method page flattens nested details to 2 levels and replaces confusing 10/100 card', () => {
  const method = read('app/phuong-phap/page.tsx');
  assert.ok(!method.includes('10 / 100'));
  assert.match(method, /Né dãy số đám đông ở giải chia thưởng/);
  // No nested <details> inside details.method sections
  const methodBlocks = method.split('<details className="method"');
  for (const block of methodBlocks.slice(1)) {
    const endIdx = block.indexOf('</details>');
    assert.ok(endIdx > -1);
    assert.ok(
      !block.slice(0, endIdx).includes('<details'),
      'Nested <details> inside details.method violates 2-level hierarchy',
    );
  }
});

test('Ket qua removes duplicate header sync button, queries prizes/jackpot, and renders PrizeGuide 20M rule', () => {
  const kq = read('app/ket-qua/page.tsx');
  const guide = read('app/ket-qua/prize-guide.tsx');
  const check = read('app/ket-qua/check.tsx');
  assert.match(kq, /overview-grid scroll/);
  assert.match(kq, /prizes,jackpot/);
  assert.match(kq, /<DrawPrizes/);
  assert.match(kq, /<PrizeGuide\s+game=\{game\}/);
  // #overview-h contains heading directly without duplicate refresh button
  assert.match(kq, /<h2 id="overview-h">Tổng hợp kỳ mới nhất<\/h2>/);
  assert.match(guide, /109\/2025\/QH15/);
  assert.match(guide, /20\.000\.000 đ/);
  assert.match(check, /check__assist/);
  assert.match(check, /Chọn trên bảng số/);
  assert.match(check, /Quét ảnh vé/);
  assert.match(check, /<NumberGrid[\s\S]*showInput=\{false\}/);
});

test('Service worker caches splitGroups and exposes offline clipboard helper', () => {
  const sw = read('public/sw.js');
  const page = read('app/page.tsx');
  assert.match(sw, /function renderSplitBlock\(d\)/);
  assert.match(sw, /splitGroups/);
  assert.match(sw, /data-copy/);
  assert.match(page, /splitGroups/);
  assert.match(page, /Chép \${g\.length} bộ số/);
  assert.match(page, /is-fade-left/);
  assert.match(page, /is-fade-right/);
});

test('Balls haptics honor prefers-reduced-motion', () => {
  const balls = read('app/balls.tsx');
  assert.match(balls, /prefers-reduced-motion:\s*reduce/);
  assert.match(balls, /navigator\.vibrate\(12\)/);
});

test('So ve signed-out page renders visual preview ledger', () => {
  const sove = read('app/so-ve/page.tsx');
  assert.match(sove, /Xem trước giao diện Sổ vé/);
  assert.match(sove, /Mẫu minh họa/);
});
