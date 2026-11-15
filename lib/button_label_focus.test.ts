// Tests for button label focus-within outline styling and WCAG 2.4.7 (Focus Visible) compliance.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('Button label focus: globals.css outline rules and selectors', () => {
  const css = readFileSync(
    new URL('../app/globals.css', import.meta.url),
    'utf8',
  );

  // label.btn:focus-within rule with 2px solid var(--color-focus) and 2px outline-offset
  assert.ok(
    css.includes(
      'label.btn:focus-within { outline: 2px solid var(--color-focus); outline-offset: 2px; }',
    ),
    'globals.css must define label.btn:focus-within with 2px solid var(--color-focus) and 2px offset',
  );

  // .btn:has(input.visually-hidden:focus-visible) rule for modern browsers
  assert.ok(
    css.includes(
      '.btn:has(input.visually-hidden:focus-visible) { outline: 2px solid var(--color-focus); outline-offset: 2px; }',
    ),
    'globals.css must define .btn:has(input.visually-hidden:focus-visible) focus ring',
  );

  // Suppress mouse click focus outlines in modern browsers via :not(:focus-visible)
  assert.ok(
    css.includes(
      '.btn:has(input.visually-hidden:focus:not(:focus-visible)) { outline: none; }',
    ),
    'globals.css must suppress focus outline on mouse click when not :focus-visible',
  );

  // Ensure color token is defined in CSS variables
  assert.ok(
    css.includes('--color-focus:'),
    'globals.css must define --color-focus variable',
  );

  // Visually hidden clips child inputs
  assert.ok(
    css.includes(
      '.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }',
    ),
    'globals.css must define .visually-hidden class',
  );
});

test('Button label focus: file input label & cloud-only settings contracts', () => {
  const settingsCode = readFileSync(
    new URL('../app/thiet-lap/page.tsx', import.meta.url),
    'utf8',
  );
  const ticketSheetCode = readFileSync(
    new URL('../app/ticket-sheet.tsx', import.meta.url),
    'utf8',
  );

  // Legacy JSON file backup/restore is removed because all data is synced to cloud
  assert.ok(
    !settingsCode.includes('exportJson') &&
      !settingsCode.includes('Khôi phục từ tệp'),
    'Settings page must not render legacy JSON file backup/restore controls',
  );

  // File inputs across the app (such as OCR image upload) must be enclosed in <label> with visually-hidden input
  assert.ok(
    /<label[^>]*>[\s\S]*?<input[^>]*type="file"[^>]*className="visually-hidden"/.test(
      ticketSheetCode,
    ),
    'Ticket sheet must enclose visually-hidden file input inside a <label>',
  );
});
