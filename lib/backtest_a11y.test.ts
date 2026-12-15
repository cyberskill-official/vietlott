import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const norm = (s: string) => s.replace(/\s+/g, ' ');

test('Backtest a11y: check.tsx contracts for focus retention and polite live region', () => {
  const checkCode = norm(
    readFileSync(new URL('../app/ket-qua/check.tsx', import.meta.url), 'utf8'),
  );

  // 1. checkAll must have early return guard when busy
  assert.ok(
    checkCode.includes('async function checkAll() { if (busy) return;'),
    'checkAll must ignore click events when busy is true',
  );

  // 2. Backtest button must use disabled={!text.trim()} and aria-disabled={busy}
  assert.match(
    checkCode,
    /<button[^>]*disabled=\{!text\.trim\(\)\}[^>]*aria-disabled=\{busy\}[^>]*onClick=\{checkAll\}/,
    'backtest button must retain focus by using aria-disabled={busy} and disabled={!text.trim()}',
  );

  // 3. History container must have role="status" and aria-live="polite"
  assert.match(
    checkCode,
    /<div[^>]*className="check__res check__hist"[^>]*role="status"[^>]*aria-live="polite"/,
    'History container must have role="status" and aria-live="polite"',
  );
});

test('Backtest a11y: globals.css styling supports aria-disabled on buttons', () => {
  const css = norm(
    readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8'),
  );

  assert.ok(
    css.includes('.btn:disabled, .btn[aria-disabled="true"]'),
    'globals.css must style .btn[aria-disabled="true"] identically to .btn:disabled',
  );
});
