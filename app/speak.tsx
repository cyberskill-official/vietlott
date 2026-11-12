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

export function SpeakButton({
  text,
  label,
}: {
  text: () => string;
  label: string;
}) {
  const [can, setCan] = useState(false);
  useEffect(() => setCan('speechSynthesis' in window), []);
  return can ? (
    <button
      className="iconbtn sm"
      type="button"
      onClick={() => say(text())}
      aria-label={label}
      title={label}
    >
      <Icon name="speak" />
    </button>
  ) : null;
}
