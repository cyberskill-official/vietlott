import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'x';
const { CHECK_DRAFT_STORAGE_KEY, diagnosePickError, PLAN_DRAFT_STORAGE_KEY } =
  await import('./app.ts');

const read = (rel: string) =>
  readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('diagnosePickError returns specific actionable Vietnamese messages across all 6 games', () => {
  assert.match(diagnosePickError('power655', '   '), /Chưa có số nào/);
  assert.match(
    diagnosePickError('power655', 'abc xyz'),
    /Chưa thấy chữ số hợp lệ/,
  );
  assert.match(
    diagnosePickError('power655', '01 02 03 04 05 60'),
    /Số “60” ngoài khoảng 01–55/,
  );
  assert.match(
    diagnosePickError('mega645', '01 02 03 04 05 46'),
    /Số “46” ngoài khoảng 01–45/,
  );
  assert.match(
    diagnosePickError('power655', '01 02 03 04 05 05'),
    /Số 05 bị trùng/,
  );
  assert.match(diagnosePickError('power655', '01 02 03'), /thiếu 3/);
  assert.match(
    diagnosePickError('lotto535', '01 02 03 04 38 05'),
    /Số chính “38” ngoài khoảng 01–35/,
  );
  assert.match(
    diagnosePickError('lotto535', '01 02 03 04 05 13'),
    /Số đặc biệt “13” ngoài khoảng 01–12/,
  );
  assert.match(diagnosePickError('max3d', '12'), /đúng 3 chữ số/);
  assert.match(diagnosePickError('max3dplus', '123'), /cần 2 bộ 3 chữ số/);
  assert.match(diagnosePickError('bingo18', 'invalid'), /Bingo18 chưa đúng/);
  assert.match(
    diagnosePickError('power655', '01 02 03 04 05 06 ; 01 02 60'),
    /^Dãy 2: .*60.*01–55/,
  );
});

test('mobile revamp static architectural contracts across routes, shell, and CSS', () => {
  assert.equal(PLAN_DRAFT_STORAGE_KEY, 'vf_plan_draft_v1');
  assert.equal(CHECK_DRAFT_STORAGE_KEY, 'vf_check_draft_v1');

  const shell = read('app/shell.tsx');
  assert.ok(shell.indexOf('<main') < shell.indexOf('<nav className="tabs"'));
  assert.match(shell, /noValidate/);
  assert.match(shell, /auth-email-err/);
  assert.match(shell, /vf_plan_draft_v1/);
  assert.match(shell, /vf_check_draft_v1/);

  const css = read('app/globals.css');
  assert.ok(!css.includes('--color-danger'));
  assert.ok(!css.includes('is-check-first'));
  assert.match(css, /\.kq-panel:not\(\.is-active\)/);
  assert.match(css, /\.check__grid-dock/);

  const kqPage = read('app/ket-qua/page.tsx');
  assert.ok(!kqPage.includes('is-check-first'));
  assert.ok(!kqPage.includes('jump-check'));
  assert.match(kqPage, /Mở thưởng/);
  assert.match(kqPage, /Dò vé/);
  assert.match(kqPage, /Giải & Thuế/);

  const check = read('app/ket-qua/check.tsx');
  assert.match(check, /<label htmlFor="check-draw-id-input">Mã kỳ<\/label>/);
  assert.match(check, /\+ Thêm dãy \(;\)/);
  assert.match(check, /Dò ngay/);
  assert.match(check, /CHECK_DRAFT_STORAGE_KEY/);

  const thietLap = read('app/thiet-lap/page.tsx');
  assert.ok(!thietLap.includes('section className="section app-info"'));
  assert.match(thietLap, /PLAN_DRAFT_STORAGE_KEY/);
  assert.match(thietLap, /Lưu kế hoạch/);
  assert.match(thietLap, /sim__legend/);

  const methods = read('app/phuong-phap/page.tsx');
  assert.ok(!methods.includes('vạch đen'));
  assert.match(methods, /vạch đứng\s+đậm nét/);
  assert.match(methods, /jchart__axis/);
});

test('mobile declutter v2 contracts across Home, TicketSheet, /so-ve, /ket-qua, /thiet-lap, and /thong-ke (PH-28..PH-36)', () => {
  const home = read('app/page.tsx');
  assert.match(home, /ticket-sub-bar/);
  assert.match(home, /Tùy chọn vé/);
  assert.match(home, /details className="more notice split-soon"/);
  assert.match(home, /guest-upcoming/);
  assert.ok(home.indexOf('Nhận lại bao nhiêu') < home.indexOf('Kỳ sắp quay'));

  const balls = read('app/balls.tsx');
  assert.match(balls, /collapsibleInput/);
  assert.match(balls, /number-grid__sync-fold/);

  const sheet = read('app/ticket-sheet.tsx');
  assert.match(sheet, /collapsibleInput/);

  const check = read('app/ket-qua/check.tsx');
  assert.ok(!check.includes('kỳ #{fmtId('));
  assert.match(check, /setShowGrid\(false\);\s*check\(\);/);

  const prizeGuide = read('app/ket-qua/prize-guide.tsx');
  assert.match(prizeGuide, /bao-calc-fold/);
  assert.match(prizeGuide, /whiteSpace:\s*'nowrap'/);

  const thietLap = read('app/thiet-lap/page.tsx');
  assert.match(thietLap, /wizard-games-fold/);
  assert.match(thietLap, /Phần ngân sách đầu tháng đã qua/);

  const thongKe = read('app/thong-ke/page.tsx');
  assert.match(thongKe, /pwd-box/);
  assert.match(thongKe, /admin-acct__head/);
  assert.match(thongKe, /className="is-wide"/);

  const css = read('app/globals.css');
  assert.match(css, /\.apply\.is-dirty \.btn[\s\S]*min-height:\s*44px/);
  assert.match(css, /@keyframes rise\s*\{\s*from\s*\{\s*transform:/);
  assert.match(css, /@keyframes pop\s*\{\s*from\s*\{\s*transform:/);
});
