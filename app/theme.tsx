'use client';
import { useEffect, useState } from 'react';
import { Icon } from './icons';

/** Light ↔ dark. Follows the system until pressed; the choice is kept in localStorage and applied before paint by layout.tsx. */
export default function ThemeToggle() {
  function toggle() {
    const root = document.documentElement;
    const dark = root.dataset.theme
      ? root.dataset.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches;
    const next = dark ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try {
      localStorage.setItem('theme', next);
    } catch {
      /* private mode: theme lasts for this page only */
    }
  }
  return (
    <button
      className="iconbtn"
      type="button"
      onClick={toggle}
      aria-label="Đổi giao diện sáng hoặc tối"
      title="Giao diện sáng hoặc tối"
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
      aria-label="AA: Chữ to"
      title={big ? 'AA: Chữ to: đang bật' : 'AA: Chữ to'}
    >
      A<small>A</small>
    </button>
  );
}
