'use client';
import { useState } from 'react';
import { GAMES } from '@/lib/schedule';
import type { GameCode, Pick } from '@/lib/picks';
import { fmtId, fmtMoney, fmtVN, pickText } from '@/lib/app';

const BURSTS = [
  { x: '18%', y: '38%', delay: '0ms', scale: 1 },
  { x: '78%', y: '32%', delay: '180ms', scale: 1.15 },
  { x: '52%', y: '24%', delay: '360ms', scale: 0.9 },
] as const;

const RAYS = Array.from({ length: 12 }, (_, i) => i * 30);

/** Celebratory fireworks burst rendered inside a winning ticket card; replays when `replayKey` increments. */
export function Fireworks({ replayKey = 0 }: { replayKey?: number }) {
  return (
    <span key={replayKey} className="fw" aria-hidden="true">
      {BURSTS.map((b, bi) => (
        <span key={bi} className="fw__burst" style={{ left: b.x, top: b.y, '--d': b.delay, '--s': b.scale } as React.CSSProperties}>
          {RAYS.map((deg, ri) => (
            <i key={ri} className={`fw__ray c${ri % 4}`} style={{ '--r': `${deg}deg` } as React.CSSProperties} />
          ))}
        </span>
      ))}
    </span>
  );
}

/** Hook for re-triggering fireworks when the user clicks/taps a winning card or badge. */
export function useFireworks() {
  const [key, setKey] = useState(0);
  return { key, replay: () => setKey((k) => k + 1) };
}

export type WinCard = {
  id: string;
  game: GameCode;
  drawId: number | null;
  at: number;
  pick: Pick;
  label: string | null;
  got: number;
};

/** Shareable 1080×1080 PNG card of a winning ticket (no personal account details). */
export async function winPicture(w: WinCard): Promise<Blob | null> {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1080; const x = c.getContext('2d'); if (!x) return null;
  const css = getComputedStyle(document.documentElement), v = (n: string, f: string) => css.getPropertyValue(n).trim() || f;
  const paper = v('--color-paper', '#f7f4ee'), card = v('--color-card', '#ffffff'), ink = v('--color-ink', '#1b1b1f'), muted = v('--color-muted', '#6b6b75'), success = v('--color-success', '#1f7a4c'), warn = v('--color-warn', '#c47600');
  const font = (px: number, wt = 400) => `${wt} ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  x.fillStyle = paper; x.fillRect(0, 0, 1080, 1080);
  x.fillStyle = success; x.fillRect(0, 0, 1080, 18);
  for (const [cx, cy, rad, col] of [[180, 190, 8, warn], [900, 160, 10, success], [840, 260, 6, warn], [240, 280, 6, success]] as const) {
    x.fillStyle = col; x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.fill();
  }
  x.fillStyle = ink; x.font = font(38, 600); x.fillText('Vietlott Fortune', 80, 115);
  x.fillStyle = success; x.font = font(78, 800); x.fillText('🎉 Vé trúng thưởng!', 80, 225);
  x.fillStyle = card; x.beginPath(); x.roundRect(60, 290, 960, 640, 32); x.fill();
  x.fillStyle = ink; x.font = font(54, 800); x.fillText(GAMES[w.game].name, 110, 395);
  x.fillStyle = muted; x.font = font(34, 500); x.fillText(`Kỳ ${fmtId(w.game, w.drawId)}, ${fmtVN(w.at).slice(0, 16)}`, 110, 455);
  x.fillStyle = muted; x.font = font(32, 500); x.fillText('Bộ số đã chọn', 110, 545);
  x.fillStyle = ink; x.font = font(60, 800); x.fillText(pickText(w.pick), 110, 625);
  x.fillStyle = muted; x.font = font(32, 500); x.fillText('Giải thưởng', 110, 725);
  x.fillStyle = success; x.font = font(64, 800); x.fillText(`${w.label ?? 'Trúng thưởng'}${w.got > 0 ? ` (+${fmtMoney(w.got)})` : ''}`, 110, 805);
  x.fillStyle = muted; x.font = font(28, 600); x.fillText('vietlott.cyberskill.world, Chơi Vietlott có kế hoạch', 80, 1015);
  return new Promise((res) => c.toBlob(res, 'image/png'));
}

/** Shares the winning ticket PNG via Web Share API on phones or downloads it on desktop; returns a status message if any. */
export async function shareWinCard(w: WinCard): Promise<string> {
  const blob = await winPicture(w); if (!blob) return 'Máy này không tạo được ảnh.';
  const file = new File([blob], `vietlott-fortune-ve-trung-${w.id}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: `Vé trúng ${GAMES[w.game].name}` }); return ''; }
    catch (e) { if ((e as Error)?.name === 'AbortError') return ''; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return 'Đã tải ảnh vé trúng về máy để gửi qua Zalo hoặc Facebook.';
}
