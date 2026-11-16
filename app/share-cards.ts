'use client';
// Lazy-loaded HTML5 Canvas PNG share card builders for wins, family result checks, today's picks, and group slips.
import { fmtId, fmtMoney, fmtVN, pickText } from '@/lib/app';
import { type GroupPool, splitGroupMoney } from '@/lib/group';
import type { GameCode, Pick } from '@/lib/picks';
import { GAMES } from '@/lib/schedule';
import { canvasFont, getCanvasTheme, shareImage } from '@/lib/share';

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width <= maxWidth) {
      line = next;
    } else {
      if (line) out.push(line);
      line = w;
      if (out.length >= maxLines - 1) break;
    }
  }
  if (line && out.length < maxLines) out.push(line);
  return out;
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
  x.fillText('Bộ số đã chọn', 110, 540);
  x.fillStyle = ink;
  const numStr = pickText(w.pick);
  x.font = canvasFont(numStr.length > 26 ? 42 : 58, 800);
  const numLines = wrapLines(x, numStr, 860, 2);
  numLines.forEach((ln, idx) => {
    x.fillText(ln, 110, 610 + idx * 54);
  });
  x.fillStyle = muted;
  x.font = canvasFont(32, 500);
  x.fillText('Giải thưởng', 110, 735);
  x.fillStyle = success;
  x.font = canvasFont(58, 800);
  const prizeLines = wrapLines(
    x,
    `${w.label ?? 'Trúng thưởng'}${w.got > 0 ? ` (+${fmtMoney(w.got)})` : ''}`,
    860,
    2,
  );
  prizeLines.forEach((ln, idx) => {
    x.fillText(ln, 110, 805 + idx * 62);
  });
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

export type CheckCardInput = {
  id: string;
  game: GameCode;
  drawLabel: string;
  drawDateLabel: string;
  ticketLines: string[];
  drawnText?: string;
  verdict: string;
  subVerdict?: string;
  won: boolean;
};

/** Large-print, high-contrast 1080px PNG card for sharing Quick Check results privately with family (Zalo/iMessage). */
export async function checkResultPicture(
  input: CheckCardInput,
): Promise<Blob | null> {
  const lineList = input.ticketLines.slice(0, 6);
  const height = Math.max(980, 760 + lineList.length * 64);
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = height;
  const x = c.getContext('2d');
  if (!x) return null;
  const { paper, card, ink, muted, success, accent } = getCanvasTheme();

  x.fillStyle = paper;
  x.fillRect(0, 0, 1080, height);
  x.fillStyle = input.won ? success : accent;
  x.fillRect(0, 0, 1080, 22);

  x.fillStyle = muted;
  x.font = canvasFont(30, 700);
  x.fillText('KẾT QUẢ DÒ VÉ GIA ĐÌNH · VIETLOTT FORTUNE', 72, 92);

  x.fillStyle = ink;
  x.font = canvasFont(56, 800);
  x.fillText(GAMES[input.game].name, 72, 168);

  x.fillStyle = muted;
  x.font = canvasFont(34, 600);
  x.fillText(`${input.drawLabel} · ${input.drawDateLabel}`, 72, 224);

  // Ticket card
  const boxTop = 268;
  const boxHeight = height - 380;
  x.fillStyle = card;
  x.beginPath();
  x.roundRect(60, boxTop, 960, boxHeight, 30);
  x.fill();

  x.fillStyle = muted;
  x.font = canvasFont(30, 600);
  x.fillText('BỘ SỐ TRÊN VÉ', 104, boxTop + 62);

  let y = boxTop + 124;
  for (const ln of lineList) {
    x.fillStyle = ink;
    x.font = canvasFont(ln.length > 28 ? 34 : 44, 800);
    const wrapped = wrapLines(x, ln, 860, 2);
    for (const part of wrapped) {
      x.fillText(part, 104, y);
      y += 52;
    }
    y += 10;
  }
  if (input.ticketLines.length > 6) {
    x.fillStyle = muted;
    x.font = canvasFont(28, 600);
    x.fillText(`+ ${input.ticketLines.length - 6} dãy khác`, 104, y);
    y += 46;
  }

  if (input.drawnText) {
    y += 16;
    x.fillStyle = muted;
    x.font = canvasFont(28, 600);
    x.fillText('KẾT QUẢ QUAY SỐ', 104, y);
    y += 48;
    x.fillStyle = ink;
    x.font = canvasFont(34, 700);
    for (const part of wrapLines(x, input.drawnText, 860, 2)) {
      x.fillText(part, 104, y);
      y += 44;
    }
  }

  // Big clear verdict for older readers
  const verdictY = Math.max(y + 42, boxTop + boxHeight - 135);
  x.fillStyle = input.won ? success : ink;
  x.font = canvasFont(42, 800);
  const verdictLines = wrapLines(x, input.verdict, 860, 2);
  verdictLines.forEach((part, idx) => {
    x.fillText(part, 104, verdictY + idx * 50);
  });
  if (input.subVerdict) {
    x.fillStyle = muted;
    x.font = canvasFont(30, 600);
    x.fillText(input.subVerdict, 104, verdictY + verdictLines.length * 50 + 6);
  }

  x.fillStyle = muted;
  x.font = canvasFont(26, 600);
  x.fillText(
    'vietlott.cyberskill.world · Chia sẻ riêng cho người thân',
    72,
    height - 52,
  );

  return new Promise((res) => c.toBlob(res, 'image/png'));
}

/** Shares or downloads the large-print family Quick Check PNG card. */
export async function shareCheckCard(input: CheckCardInput): Promise<string> {
  const blob = await checkResultPicture(input);
  return shareImage(
    blob,
    `vietlott-do-ve-${input.id}.png`,
    `Kết quả dò vé ${GAMES[input.game].name}`,
    'Đã tải ảnh kết quả cỡ chữ lớn để gửi Zalo hoặc iMessage cho người thân.',
  );
}

export type TodayPickCardItem = {
  game: GameCode;
  drawInfo: string;
  numbers: string;
  status: string;
};

export type TodayPicksCardInput = {
  dateLabel: string;
  items: TodayPickCardItem[];
};

/** Large-print 1080px PNG card of Today's planned/bought numbers (privacy-safe: omits budget/email). */
export async function todayPicksPicture(
  input: TodayPicksCardInput,
): Promise<Blob | null> {
  const rows = input.items.slice(0, 8);
  const rowHeight = 148;
  const height = Math.max(820, 340 + rows.length * rowHeight);
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = height;
  const x = c.getContext('2d');
  if (!x) return null;
  const { paper, card, ink, muted, success, accent } = getCanvasTheme();

  x.fillStyle = paper;
  x.fillRect(0, 0, 1080, height);
  x.fillStyle = accent;
  x.fillRect(0, 0, 1080, 20);

  x.fillStyle = muted;
  x.font = canvasFont(30, 700);
  x.fillText('VIETLOTT FORTUNE · BỘ SỐ GIA ĐÌNH', 72, 88);

  x.fillStyle = ink;
  x.font = canvasFont(54, 800);
  x.fillText(`Bộ số ngày ${input.dateLabel}`, 72, 160);

  x.fillStyle = muted;
  x.font = canvasFont(30, 500);
  x.fillText(`${rows.length} vé dự kiến / đã ghi trong ngày`, 72, 210);

  rows.forEach((item, idx) => {
    const top = 248 + idx * rowHeight;
    x.fillStyle = card;
    x.beginPath();
    x.roundRect(60, top, 960, rowHeight - 18, 22);
    x.fill();

    x.fillStyle = ink;
    x.font = canvasFont(32, 800);
    x.fillText(GAMES[item.game].name, 96, top + 48);

    x.fillStyle = muted;
    x.font = canvasFont(26, 600);
    x.fillText(item.drawInfo, 340, top + 48);

    x.fillStyle = item.status === 'Đã mua' ? success : accent;
    x.font = canvasFont(26, 700);
    x.fillText(item.status, 845, top + 48);

    x.fillStyle = ink;
    x.font = canvasFont(item.numbers.length > 32 ? 32 : 40, 800);
    x.fillText(item.numbers, 96, top + 104);
  });

  if (input.items.length > 8) {
    x.fillStyle = muted;
    x.font = canvasFont(28, 600);
    x.fillText(`... và ${input.items.length - 8} vé khác`, 72, height - 96);
  }

  x.fillStyle = muted;
  x.font = canvasFont(26, 600);
  x.fillText(
    'vietlott.cyberskill.world · Chia sẻ riêng cho người thân',
    72,
    height - 46,
  );

  return new Promise((res) => c.toBlob(res, 'image/png'));
}

/** Shares or downloads the large-print Today's picks PNG card for family chat. */
export async function shareTodayPicksCard(
  input: TodayPicksCardInput,
): Promise<string> {
  const blob = await todayPicksPicture(input);
  return shareImage(
    blob,
    `vietlott-bo-so-${input.dateLabel.replace(/\//g, '-')}.png`,
    `Bộ số Vietlott ${input.dateLabel}`,
    'Đã tải ảnh bộ số cỡ chữ lớn để gửi Zalo hoặc iMessage cho người thân.',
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
    x.fillText(pickText(g.picks[i]), 225, y);
  }
  if (g.picks.length > 6) {
    x.fillStyle = muted;
    x.font = canvasFont(26, 600);
    x.fillText(`... và ${g.picks.length - 6} dãy khác`, 104, 922);
  }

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
  x.font = canvasFont(25, 600);
  x.fillText(
    'Người gửi giữ vé gốc để lĩnh thưởng và chia theo tỷ lệ trên',
    72,
    1284,
  );
  x.font = canvasFont(24, 500);
  x.fillText(
    'vietlott.cyberskill.world · Chia tiền mua chung minh bạch',
    72,
    1320,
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
