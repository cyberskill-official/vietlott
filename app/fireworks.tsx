'use client';
import { fmtId, fmtMoney, fmtVN, pickText } from '@/lib/app';
import { type GroupPool, splitGroupMoney } from '@/lib/group';
import type { GameCode, Pick } from '@/lib/picks';
import { GAMES } from '@/lib/schedule';
import { canvasFont, getCanvasTheme, shareImage } from '@/lib/share';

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
      {BURSTS.map((b) => (
        <span
          key={b.delay}
          className="fw__burst"
          style={
            {
              left: b.x,
              top: b.y,
              '--d': b.delay,
              '--s': b.scale,
            } as React.CSSProperties
          }
        >
          {RAYS.map((deg) => (
            <i
              key={deg}
              className={`fw__ray c${(deg / 30) % 4}`}
              style={{ '--r': `${deg}deg` } as React.CSSProperties}
            />
          ))}
        </span>
      ))}
    </span>
  );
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
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1080;
  const x = c.getContext('2d');
  if (!x) return null;
  const { paper, card, ink, muted, success, warn } = getCanvasTheme();
  x.fillStyle = paper;
  x.fillRect(0, 0, 1080, 1080);
  x.fillStyle = success;
  x.fillRect(0, 0, 1080, 18);
  for (const [cx, cy, rad, col] of [
    [180, 190, 8, warn],
    [900, 160, 10, success],
    [840, 260, 6, warn],
    [240, 280, 6, success],
  ] as const) {
    x.fillStyle = col;
    x.beginPath();
    x.arc(cx, cy, rad, 0, Math.PI * 2);
    x.fill();
  }
  x.fillStyle = ink;
  x.font = canvasFont(38, 600);
  x.fillText('Vietlott Fortune', 80, 115);
  x.fillStyle = success;
  x.font = canvasFont(78, 800);
  x.fillText('🎉 Vé trúng thưởng!', 80, 225);
  x.fillStyle = card;
  x.beginPath();
  x.roundRect(60, 290, 960, 640, 32);
  x.fill();
  x.fillStyle = ink;
  x.font = canvasFont(54, 800);
  x.fillText(GAMES[w.game].name, 110, 395);
  x.fillStyle = muted;
  x.font = canvasFont(34, 500);
  x.fillText(
    `Kỳ ${fmtId(w.game, w.drawId)}, ${fmtVN(w.at).slice(0, 16)}`,
    110,
    455,
  );
  x.fillStyle = muted;
  x.font = canvasFont(32, 500);
  x.fillText('Bộ số đã chọn', 110, 545);
  x.fillStyle = ink;
  x.font = canvasFont(60, 800);
  x.fillText(pickText(w.pick), 110, 625);
  x.fillStyle = muted;
  x.font = canvasFont(32, 500);
  x.fillText('Giải thưởng', 110, 725);
  x.fillStyle = success;
  x.font = canvasFont(64, 800);
  x.fillText(
    `${w.label ?? 'Trúng thưởng'}${w.got > 0 ? ` (+${fmtMoney(w.got)})` : ''}`,
    110,
    805,
  );
  x.fillStyle = muted;
  x.font = canvasFont(28, 600);
  x.fillText('vietlott.cyberskill.world, Chơi Vietlott có kế hoạch', 80, 1015);
  return new Promise((res) => c.toBlob(res, 'image/png'));
}

/** Shares the winning ticket PNG via Web Share API on phones or downloads it on desktop; returns a status message if any. */
export async function shareWinCard(w: WinCard): Promise<string> {
  const blob = await winPicture(w);
  return shareImage(
    blob,
    `vietlott-fortune-ve-trung-${w.id}.png`,
    `Vé trúng ${GAMES[w.game].name}`,
    'Đã tải ảnh vé trúng về máy để gửi qua Zalo hoặc Facebook.',
  );
}

export type GroupCard = {
  id: string;
  game: GameCode;
  drawId: number | null;
  at: number;
  picks: Pick[];
  totalCost: number;
  statusText: string;
  got?: number;
  won?: boolean;
  group: GroupPool;
  cleanNote?: string;
};

/** Shareable 1080×1350 PNG card summarizing a Group Pool ticket (lines, split cost, and payout per member). */
export async function groupPicture(g: GroupCard): Promise<Blob | null> {
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1350;
  const x = c.getContext('2d');
  if (!x) return null;
  const { paper, card, ink, muted, success, accent, warn } = getCanvasTheme();
  const split = splitGroupMoney(g.totalCost, g.got ?? 0, g.group.members);

  x.fillStyle = paper;
  x.fillRect(0, 0, 1080, 1350);
  x.fillStyle = g.won ? success : accent;
  x.fillRect(0, 0, 1080, 20);

  x.fillStyle = muted;
  x.font = canvasFont(30, 700);
  x.fillText('VIETLOTT FORTUNE · PHIẾU MUA CHUNG', 72, 92);

  x.fillStyle = ink;
  x.font = canvasFont(56, 800);
  x.fillText(
    `Nhóm ${g.group.members} người${g.group.name ? ` · ${g.group.name}` : ''}`,
    72,
    172,
  );

  x.fillStyle = g.won ? success : accent;
  x.font = canvasFont(34, 700);
  x.fillText(g.statusText, 72, 232);

  // Ticket card container
  x.fillStyle = card;
  x.beginPath();
  x.roundRect(60, 275, 960, 680, 28);
  x.fill();

  x.fillStyle = ink;
  x.font = canvasFont(46, 800);
  x.fillText(GAMES[g.game].name, 104, 355);

  x.fillStyle = muted;
  x.font = canvasFont(30, 500);
  x.fillText(
    `Kỳ ${fmtId(g.game, g.drawId)} · Quay ${fmtVN(g.at).slice(0, 16)}`,
    104,
    405,
  );

  const maxLines = Math.min(6, g.picks.length);
  const startY = 475;
  const stepY = maxLines > 3 ? 74 : 96;
  for (let i = 0; i < maxLines; i++) {
    const y = startY + i * stepY;
    x.fillStyle = muted;
    x.font = canvasFont(28, 700);
    x.fillText(
      g.picks.length > 1 ? `Dãy ${'ABCDEF'[i] ?? i + 1}` : 'Bộ số',
      104,
      y,
    );
    x.fillStyle = ink;
    x.font = canvasFont(maxLines > 3 ? 38 : 48, 800);
    x.fillText(pickText(g.picks[i]), g.picks.length > 1 ? 225 : 225, y);
  }
  if (g.picks.length > 6) {
    x.fillStyle = muted;
    x.font = canvasFont(26, 600);
    x.fillText(`... và ${g.picks.length - 6} dãy khác`, 104, 922);
  }

  // Split summary card
  x.fillStyle = card;
  x.beginPath();
  x.roundRect(60, 985, 960, 260, 28);
  x.fill();

  x.fillStyle = muted;
  x.font = canvasFont(28, 600);
  x.fillText(`Tổng tiền (${g.picks.length} vé)`, 104, 1052);
  x.fillText(`Mỗi người góp (÷${g.group.members})`, 560, 1052);

  x.fillStyle = ink;
  x.font = canvasFont(44, 800);
  x.fillText(fmtMoney(g.totalCost), 104, 1110);
  x.fillStyle = accent;
  x.fillText(fmtMoney(split.costEach), 560, 1110);

  if ((g.got ?? 0) > 0) {
    x.fillStyle = muted;
    x.font = canvasFont(28, 600);
    x.fillText('Tổng nhận sau thuế', 104, 1175);
    x.fillText('Mỗi người nhận', 560, 1175);

    x.fillStyle = success;
    x.font = canvasFont(42, 800);
    x.fillText(fmtMoney(g.got ?? 0), 104, 1225);
    x.fillText(fmtMoney(split.gotEach), 560, 1225);
  } else if (g.cleanNote) {
    x.fillStyle = warn;
    x.font = canvasFont(26, 600);
    x.fillText(`Ghi chú: ${g.cleanNote.slice(0, 56)}`, 104, 1200);
  }

  x.fillStyle = muted;
  x.font = canvasFont(26, 600);
  x.fillText(
    'vietlott.cyberskill.world · Chia tiền mua chung minh bạch',
    72,
    1300,
  );

  return new Promise((res) => c.toBlob(res, 'image/png'));
}

/** Shares the Group Pool PNG card via Web Share API or downloads it on desktop. */
export async function shareGroupTicketCard(g: GroupCard): Promise<string> {
  const blob = await groupPicture(g);
  return shareImage(
    blob,
    `vietlott-fortune-nhom-${g.id}.png`,
    `Phiếu nhóm ${g.group.members} người · ${GAMES[g.game].name}`,
    'Đã tải ảnh phiếu nhóm về máy để gửi qua Zalo hoặc nhóm chat.',
  );
}
