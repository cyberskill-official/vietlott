import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const norm = (s: string) => s.replace(/\s+/g, ' ');

test('Celebration replay: check.tsx contracts', () => {
  const checkCode = norm(
    readFileSync(new URL('../app/ket-qua/check.tsx', import.meta.url), 'utf8'),
  );

  assert.doesNotMatch(
    checkCode,
    /className=\{`check__res[^`]*`\}(?:\s+data-game=\{game\})?\s+onClick=/,
    'check__res container must not have an onClick handler',
  );

  assert.match(
    checkCode,
    /<button[^>]*className="linkish tk__replay"[^>]*type="button"[^>]*onClick=\{\(\)\s*=>\s*setFwKey\(\(k\)\s*=>\s*k\s*\+\s*1\)\}/,
    'check.tsx must provide a native button element incrementing celebration replay counter',
  );

  assert.ok(
    checkCode.includes('Bắn lại pháo hoa'),
    'check.tsx replay button must read "Bắn lại pháo hoa"',
  );
});

test('Celebration replay: mine.tsx contracts', () => {
  const mineCode = norm(
    readFileSync(new URL('../app/ket-qua/mine.tsx', import.meta.url), 'utf8'),
  );

  assert.doesNotMatch(
    mineCode,
    /className=\{`tk[^`]*`\}(?:\s+data-game=\{r\.t\.game\})?\s+onClick=/,
    'tk list item container must not have an onClick handler',
  );

  assert.match(
    mineCode,
    /<button[^>]*className="linkish tk__replay"[^>]*type="button"[^>]*onClick=\{\(\)\s*=>\s*setFwKey\(\(prev\)\s*=>\s*\(\{\s*\.\.\.prev,\s*\[r\.t\.id\]:\s*\(prev\[r\.t\.id\]\s*\?\?\s*0\)\s*\+\s*1,?\s*\}\s*\)\s*\)\s*\}/,
    'mine.tsx must provide a native button element incrementing celebration replay counter for each ticket',
  );

  assert.ok(
    mineCode.includes('Bắn lại pháo hoa'),
    'mine.tsx replay button must read "Bắn lại pháo hoa"',
  );
});

test('Celebration replay: globals.css styling and reduced motion', () => {
  const css = norm(
    readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8'),
  );

  assert.doesNotMatch(
    css,
    /\.dayrow\.is-win,\s*\.tk\.is-win,\s*\.check__res\.is-win\s*\{[^}]*cursor:\s*pointer/,
    'Non-interactive ticket containers must not have cursor: pointer',
  );

  assert.ok(
    css.includes('.tk__share, .tk__replay'),
    'globals.css must define .tk__replay styling',
  );

  assert.ok(
    css.includes('@media (prefers-reduced-motion: reduce)'),
    'globals.css must handle prefers-reduced-motion',
  );
});
