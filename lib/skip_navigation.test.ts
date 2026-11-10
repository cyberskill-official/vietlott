import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('Skip navigation: app/shell.tsx markup and accessibility contracts', () => {
  const shellCode = readFileSync(
    new URL('../app/shell.tsx', import.meta.url),
    'utf8',
  );

  // Must provide skip navigation anchor link targeting #main-content
  assert.ok(
    shellCode.includes('<a href="#main-content" className="skip-link">'),
    'app/shell.tsx must render skip navigation anchor with class "skip-link"',
  );

  // Skip link text must be descriptive
  assert.ok(
    shellCode.includes('Chuyển đến nội dung chính'),
    'app/shell.tsx skip link must contain accessible text',
  );

  // Skip link must appear before header and nav
  const skipIdx = shellCode.indexOf('className="skip-link"');
  const headerIdx = shellCode.indexOf('<header className="topbar">');
  const navIdx = shellCode.indexOf('<nav className="tabs"');
  assert.ok(
    skipIdx > 0 && skipIdx < headerIdx,
    'Skip link must precede the <header> element',
  );
  assert.ok(headerIdx < navIdx, '<header> must precede the <nav> element');

  // Main container must have id="main-content" and tabIndex={-1} for focus routing
  assert.ok(
    shellCode.includes(
      '<main id="main-content" tabIndex={-1} className="panel">',
    ),
    'app/shell.tsx <main> element must have id="main-content" and tabIndex={-1}',
  );
});

test('Skip navigation: app/globals.css styling and focus contracts', () => {
  const css = readFileSync(
    new URL('../app/globals.css', import.meta.url),
    'utf8',
  );

  // Unfocused skip link must be visually hidden using clip-path and absolute positioning
  assert.ok(
    css.includes('.skip-link { position: absolute;'),
    'globals.css must position .skip-link absolutely',
  );
  assert.ok(
    css.includes('clip-path: inset(50%);'),
    'globals.css must hide .skip-link via clip-path',
  );

  // Focused states must reveal link with theme tokens, outlines, and high z-index
  assert.ok(
    css.includes('.skip-link:focus, .skip-link:focus-visible {'),
    'globals.css must define .skip-link:focus and .skip-link:focus-visible',
  );
  assert.ok(
    css.includes('clip-path: none;'),
    'Focused skip link must clear clip-path',
  );
  assert.ok(
    css.includes('z-index: 100;'),
    'Focused skip link must have high z-index above mobile fixed tabs (z-index 10)',
  );
  assert.ok(
    css.includes('outline: 2px solid var(--color-focus);'),
    'Focused skip link must have theme outline focus ring',
  );

  // Main container must suppress programmatic focus outline to prevent unwanted outlines during mouse navigation
  assert.ok(
    css.includes('#main-content:focus { outline: none; }'),
    'globals.css must suppress programmatic focus outline on #main-content',
  );
});
