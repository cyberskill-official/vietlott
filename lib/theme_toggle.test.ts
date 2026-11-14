import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('ThemeToggle: contracts and accessibility compliance (WCAG 4.1.2)', () => {
  const themeCode = readFileSync(
    new URL('../app/theme.tsx', import.meta.url),
    'utf8',
  );

  // Must use client component directive
  assert.ok(
    themeCode.includes("'use client'"),
    'app/theme.tsx must be a client component',
  );

  // Must track client state with useState and useEffect
  assert.ok(
    themeCode.includes('useState') && themeCode.includes('useEffect'),
    'ThemeToggle must use useState and useEffect for client state',
  );

  // Must expose aria-pressed state on toggle button
  assert.ok(
    themeCode.includes('aria-pressed={dark}'),
    'ThemeToggle button must expose aria-pressed={dark}',
  );

  // Must provide dynamic Vietnamese aria-label announcing active theme and next toggle action
  assert.ok(
    themeCode.includes('Giao diện tối, chuyển sang giao diện sáng') &&
      themeCode.includes('Giao diện sáng, chuyển sang giao diện tối'),
    'ThemeToggle must provide dynamic aria-label announcing active mode and next action',
  );

  // Must provide dynamic Vietnamese title announcing active theme and next toggle action
  assert.ok(
    themeCode.split('Giao diện tối, chuyển sang giao diện sáng').length > 2 &&
      themeCode.split('Giao diện sáng, chuyển sang giao diện tối').length > 2,
    'ThemeToggle must provide dynamic title announcing active mode and next action',
  );

  // Must update document data-theme attribute
  assert.ok(
    themeCode.includes("root.setAttribute('data-theme', theme)") ||
      themeCode.includes('root.setAttribute("data-theme"'),
    'ThemeToggle must update document data-theme attribute',
  );

  // Must safely catch localStorage errors for private browsing modes
  assert.ok(
    themeCode.includes("localStorage.setItem('theme'") &&
      themeCode.includes('catch'),
    'ThemeToggle must handle private mode storage exceptions',
  );
});
