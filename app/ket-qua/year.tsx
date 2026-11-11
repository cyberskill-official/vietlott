'use client';
// "Năm … của bạn" in Vé của tôi: the year in a few big numbers (tickets, spent, received, biggest prize, best month,
// months within budget, money back against what was expected), and "Chia sẻ ảnh": the same as a 1080×1350 picture for
// Zalo or Facebook, money hidden if the player ticks "Ẩn số tiền". Open on its own in December and January.
import { useState } from 'react';
import { type Ctx, fmtMoney, type LedgerRow, yearStats } from '@/lib/app';
import { GAMES, vnParts } from '@/lib/schedule';
import { canvasFont, getCanvasTheme, shareImage } from '@/lib/share';
import { Icon } from '../icons';

type Y = ReturnType<typeof yearStats>;
const per10k = (v: number, of: number) =>
  fmtMoney(of ? Math.round((v / of) * 1000) * 10 : 0);

/** The year as label/value lines, shared by the card and the picture. */
function lines(s: Y, hide: boolean): [string, string][] {
  const money = (v: number) => (hide ? '•••' : fmtMoney(v));
  const out: [string, string][] = [
    [
      'Số vé đã mua',
      s.pending > 0
        ? `${s.tickets} vé (${s.pending} chờ dò)`
        : `${s.tickets} vé`,
    ],
    ['Vé trúng', `${s.wins} vé`],
  ];
  if (!hide) out.push(['Đã chi', money(s.spent)], ['Đã nhận', money(s.got)]);
  if (s.stake > 0)
    out.push([
      'Mỗi 10.000 đ nhận lại',
      `${per10k(s.got, s.stake)} (kỳ vọng ${per10k(s.expected, s.stake)})`,
    ]);
  if (s.best)
    out.push([
      'Giải lớn nhất',
      `${(s.best.label ?? 'Trúng giải').replace(/^Trúng /, '')}, ${GAMES[s.best.t.game].name}${hide ? '' : `: ${money(s.best.got)}`}`,
    ]);
  if (s.bestMonth && s.months > 1)
    out.push(['Tháng may nhất', `tháng ${s.bestMonth.m}`]);
  out.push(['Giữ đúng ngân sách', `${s.budgetMonths}/${s.months} tháng`]);
  if (s.topGame) out.push(['Trò chơi nhiều nhất', GAMES[s.topGame].name]);
  return out;
}
const verdict = (s: Y) =>
  s.stake === 0
    ? 'Các vé đang chờ kết quả kỳ quay.'
    : s.got >= s.expected
      ? 'Năm nay bạn may hơn mức trung bình. Năm sau may rủi lại bắt đầu từ đầu.'
      : 'Năm nay nhận lại ít hơn mức trung bình: đó là may rủi, không phải cách chọn số.';

export function YearCard({
  ctx,
  rows,
  now,
}: {
  ctx: Ctx;
  rows: LedgerRow[];
  now: number;
}) {
  const p = vnParts(now),
    years = [
      ...new Set(ctx.tickets.map((t) => Number(t.draw_date.slice(0, 4)))),
    ].sort();
  const [y, setY] = useState(
    p.m === 1 && years.includes(p.y - 1) ? p.y - 1 : p.y,
  );
  const [hide, setHide] = useState(false);
  const [msg, setMsg] = useState('');
  const s = yearStats(ctx, rows, y);
  if (!s.tickets) return null;
  async function share() {
    setMsg('');
    const blob = await picture(s, hide);
    const msg = await shareImage(
      blob,
      `vietlott-fortune-nam-${y}.png`,
      `Năm ${y} của tôi`,
      'Đã tải ảnh về máy: gửi ảnh này qua Zalo hoặc Facebook.',
    );
    if (msg) setMsg(msg);
  }
  return (
    <details className="more year" open={p.m === 12 || p.m === 1}>
      <summary>
        Năm {y} của bạn{y === p.y && p.m < 12 ? ' (đến nay)' : ''}
      </summary>
      {years.length > 1 && (
        <div className="chips" role="group" aria-label="Năm">
          {years.map((x) => (
            <button
              key={x}
              type="button"
              aria-pressed={x === y}
              onClick={() => setY(x)}
            >
              {x}
            </button>
          ))}
        </div>
      )}
      <dl className="year__list">
        {lines(s, hide).map(([k, v]) => (
          <div key={k}>
            <dt className="meta">{k}</dt>
            <dd className="num">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="meta">{verdict(s)}</p>
      <div className="year__share">
        <label className="check-line">
          <input
            type="checkbox"
            checked={hide}
            onChange={(e) => setHide(e.target.checked)}
          />{' '}
          Ẩn số tiền
        </label>
        <button className="btn ghost sm" type="button" onClick={share}>
          <Icon name="upload" />
          Chia sẻ ảnh
        </button>
      </div>
      {msg && (
        <p className="meta" role="status">
          {msg}
        </p>
      )}
    </details>
  );
}

/** The card as a 1080×1350 PNG, in the page's colours (light or dark as the page is). */
async function picture(s: Y, hide: boolean): Promise<Blob | null> {
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1350;
  const x = c.getContext('2d');
  if (!x) return null;
  const { paper, card, ink, muted, accent } = getCanvasTheme();
  x.fillStyle = paper;
  x.fillRect(0, 0, 1080, 1350);
  x.fillStyle = accent;
  x.fillRect(0, 0, 1080, 16);
  x.fillStyle = ink;
  x.font = canvasFont(40, 600);
  x.fillText('Vietlott Fortune', 80, 120);
  x.fillStyle = accent;
  x.font = canvasFont(96, 800);
  x.fillText(`Năm ${s.y}`, 80, 250);
  x.fillStyle = ink;
  x.font = canvasFont(56, 700);
  x.fillText('của tôi', 80, 325);
  x.fillStyle = card;
  x.beginPath();
  x.roundRect(60, 380, 960, 760, 32);
  x.fill();
  let top = 460;
  for (const [k, val] of lines(s, hide)) {
    x.fillStyle = muted;
    x.font = canvasFont(32);
    x.fillText(k, 100, top);
    x.fillStyle = ink;
    x.font = canvasFont(40, 700);
    x.textAlign = 'right';
    x.fillText(val.length > 34 ? val.slice(0, 33) + '…' : val, 980, top);
    x.textAlign = 'left';
    top += 82;
  }
  x.fillStyle = muted;
  x.font = canvasFont(30);
  const words = verdict(s).split(' ');
  let line = '',
    ly = 1210;
  for (const w of words) {
    if (x.measureText(line + w).width > 920) {
      x.fillText(line, 80, ly);
      ly += 42;
      line = '';
    }
    line += w + ' ';
  }
  x.fillText(line, 80, ly);
  x.fillStyle = accent;
  x.font = canvasFont(28, 600);
  x.fillText('vietlott.cyberskill.world', 80, 1310);
  return new Promise((r) => c.toBlob(r, 'image/png'));
}
