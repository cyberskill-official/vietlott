'use client';
// A "read aloud" button in the phone's Vietnamese voice; hidden where the browser cannot speak.
import { useEffect, useState } from 'react';
import { Icon } from './icons';

export function say(text: string) {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'vi-VN';
  u.rate = 0.85;
  const v = speechSynthesis.getVoices().find((x) => x.lang.startsWith('vi'));
  if (v) u.voice = v;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

/** Icon button by default; with children it is a text link (inside a "Thêm" disclosure). */
export function SpeakButton({
  text,
  label,
  children,
}: {
  text: () => string;
  label: string;
  children?: React.ReactNode;
}) {
  const [can, setCan] = useState(false);
  useEffect(() => setCan('speechSynthesis' in window), []);
  return can ? (
    <button
      className={children ? 'linkish' : 'iconbtn sm'}
      type="button"
      onClick={() => say(text())}
      aria-label={label}
      title={label}
    >
      {children ?? <Icon name="speak" />}
    </button>
  ) : null;
}
