'use client';
import { Icon } from './icons';

/** Light ↔ dark. Follows the system until pressed; the choice is kept in localStorage and applied before paint by layout.tsx. */
export default function ThemeToggle() {
  function toggle() {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    const next = dark ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch { /* private mode: theme lasts for this page only */ }
  }
  return (
    <button className="iconbtn" type="button" onClick={toggle} aria-label="Đổi giao diện sáng hoặc tối" title="Giao diện sáng hoặc tối">
      <span className="if-light"><Icon name="moon" /></span>
      <span className="if-dark"><Icon name="sun" /></span>
    </button>
  );
}
