'use client';
import { useEffect, useState } from 'react';
import { Icon } from './icons';

export const THEME_COLOR_LIGHT = '#f8f6f2';
export const THEME_COLOR_DARK = '#121318';

/** Syncs browser chrome <meta name="theme-color"> tags to the explicit light/dark palette. */
export function syncThemeColor(theme: 'light' | 'dark') {
  if (typeof document === 'undefined' || !document.head) return;
  const color = theme === 'dark' ? THEME_COLOR_DARK : THEME_COLOR_LIGHT;
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  if (metas.length === 0) {
    const m = document.createElement('meta');
    m.name = 'theme-color';
    m.content = color;
    document.head.appendChild(m);
    return;
  }
  metas.forEach((m) => {
    m.setAttribute('content', color);
    m.removeAttribute('media');
  });
}

/** Light ↔ dark. Follows the system until pressed; the choice is kept in localStorage and applied before paint by layout.tsx. */
export default function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const saved = root.dataset.theme;
    const isDark = saved
      ? saved === 'dark'
      : typeof matchMedia === 'function' &&
        matchMedia('(prefers-color-scheme: dark)').matches;
    setDark(isDark);
    if (saved === 'light' || saved === 'dark') {
      syncThemeColor(saved);
    }
  }, []);

  function toggle() {
    const root = document.documentElement;
    const isDark = root.dataset.theme
      ? root.dataset.theme === 'dark'
      : typeof matchMedia === 'function' &&
        matchMedia('(prefers-color-scheme: dark)').matches;
    const next = !isDark;
    const theme = next ? 'dark' : 'light';
    root.setAttribute('data-theme', theme);
    syncThemeColor(theme);
    setDark(next);
    try {
      localStorage.setItem('theme', theme);
    } catch {
      /* private mode: theme lasts for this page only */
    }
  }
  return (
    <button
      className="iconbtn"
      type="button"
      onClick={toggle}
      aria-pressed={dark}
      aria-label={
        dark
          ? 'Giao diện tối, chuyển sang giao diện sáng'
          : 'Giao diện sáng, chuyển sang giao diện tối'
      }
      title={
        dark
          ? 'Giao diện tối, chuyển sang giao diện sáng'
          : 'Giao diện sáng, chuyển sang giao diện tối'
      }
    >
      <span className="if-light">
        <Icon name="moon" />
      </span>
      <span className="if-dark">
        <Icon name="sun" />
      </span>
    </button>
  );
}

/** Chữ to ↔ chữ thường for older eyes: html[data-text="lg"] scales every rem by 1/8. Kept in localStorage per device and
 *  applied before paint by layout.tsx, like the theme. aria-pressed says which is on. */
export function TextSize() {
  const [big, setBig] = useState(false);
  useEffect(() => setBig(document.documentElement.dataset.text === 'lg'), []);
  function toggle() {
    const next = !big;
    setBig(next);
    if (next) document.documentElement.setAttribute('data-text', 'lg');
    else document.documentElement.removeAttribute('data-text');
    try {
      localStorage.setItem('text', next ? 'lg' : '');
    } catch {
      /* private mode: lasts for this page only */
    }
  }
  return (
    <button
      className="iconbtn textsize"
      type="button"
      onClick={toggle}
      aria-pressed={big}
      aria-label="AA, chữ to"
      title={big ? 'AA, chữ to đang bật' : 'AA, chữ to'}
    >
      <span className="textsize__lbl">
        A<small>A</small>
      </span>
    </button>
  );
}
