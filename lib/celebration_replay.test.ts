import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('Celebration replay: check.tsx contracts', () => {
  const checkCode = readFileSync(
    new URL('../app/ket-qua/check.tsx', import.meta.url),
    'utf8',
  );

  // Must not attach pointer onClick to non-interactive check__res container (WCAG Failure F54)
  assert.ok(
    !checkCode.includes(
      'check__res$' + "{won ? ' is-win' : ''}\" data-game={game} onClick",
    ),
    'check__res container must not have an onClick handler',
  );

  // Must render a native button with type="button" and class linkish tk__replay
  assert.ok(
    checkCode.includes(
      'className="linkish tk__replay" type="button" onClick={() => setFwKey((k) => k + 1)}',
    ),
    'check.tsx must provide a native button element incrementing celebration replay counter',
  );

  // Must include text / accessible name "Bắn lại pháo hoa"
  assert.ok(
    checkCode.includes('Bắn lại pháo hoa'),
    'check.tsx replay button must read "Bắn lại pháo hoa"',
  );
});

test('Celebration replay: mine.tsx contracts', () => {
  const mineCode = readFileSync(
    new URL('../app/ket-qua/mine.tsx', import.meta.url),
    'utf8',
  );

  // Must not attach pointer onClick to non-interactive tk container (WCAG Failure F54)
  assert.ok(
    !mineCode.includes(
      'className={`tk$' +
        "{won ? ' is-win' : ''}`} data-game={r.t.game} onClick",
    ),
    'tk list item container must not have an onClick handler',
  );

  // Must render a native button with type="button" and class linkish tk__replay next to share button
  assert.ok(
    mineCode.includes(
      'className="linkish tk__replay" type="button" onClick={() => setFwKey((prev) => ({ ...prev, [r.t.id]: (prev[r.t.id] ?? 0) + 1 }))}',
    ),
    'mine.tsx must provide a native button element incrementing celebration replay counter for each ticket',
  );

  // Must include text / accessible name "Bắn lại pháo hoa"
  assert.ok(
    mineCode.includes('Bắn lại pháo hoa'),
    'mine.tsx replay button must read "Bắn lại pháo hoa"',
  );
});

test('Celebration replay: globals.css styling and reduced motion', () => {
  const css = readFileSync(
    new URL('../app/globals.css', import.meta.url),
    'utf8',
  );

  // Container must not have cursor: pointer styling
  assert.ok(
    !css.includes(
      '.dayrow.is-win, .tk.is-win, .check__res.is-win {\n  position: relative; overflow: clip; cursor: pointer;',
    ),
    'Non-interactive ticket containers must not have cursor: pointer',
  );

  // Dedicated replay button must have styling classes
  assert.ok(
    css.includes('.tk__share, .tk__replay'),
    'globals.css must define .tk__replay styling',
  );

  // prefers-reduced-motion must be respected
  assert.ok(
    css.includes('@media (prefers-reduced-motion: reduce)'),
    'globals.css must handle prefers-reduced-motion',
  );
});
