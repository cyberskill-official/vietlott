'use client';
// "Năm … của bạn" in Vé của tôi: the year in a few summary numbers (tickets, spent, received,
// biggest prize, best month, months within budget, money back against what was expected).
// Open on its own in December and January.
import { useState } from 'react';
import { type Ctx, fmtMoney, type LedgerRow, yearStats } from '@/lib/app';
import { GAMES, vnParts } from '@/lib/schedule';

type Y = ReturnType<typeof yearStats>;
const per10k = (v: number, of: number) =>
  fmtMoney(of ? Math.round((v / of) * 1000) * 10 : 0);

/** The year as label/value lines for the summary card. */
function lines(s: Y): [string, string][] {
  const out: [string, string][] = [
    [
      'Số vé đã mua',
      s.pending > 0
        ? `${s.tickets} vé, ${s.pending} chờ quay`
        : `${s.tickets} vé`,
    ],
    ['Vé trúng', `${s.wins} vé`],
    ['Đã chi', fmtMoney(s.spent)],
    ['Đã nhận', fmtMoney(s.got)],
  ];
  if (s.stake > 0)
    out.push(
      ['Mỗi 10.000 đ nhận lại', per10k(s.got, s.stake)],
      ['Mức thường gặp', per10k(s.expected, s.stake)],
    );
  if (s.best)
    out.push([
      'Giải lớn nhất',
      `${(s.best.label ?? 'Trúng giải').replace(/^Trúng /, '')}, ${GAMES[s.best.t.game].name}: ${fmtMoney(s.best.got)}`,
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
  embedded = false,
}: {
  ctx: Ctx;
  rows: LedgerRow[];
  now: number;
  embedded?: boolean;
}) {
  const p = vnParts(now),
    years = [
      ...new Set(ctx.tickets.map((t) => Number(t.draw_date.slice(0, 4)))),
    ].sort((a, b) => b - a);
  const [y, setY] = useState(
    p.m === 1 && years.includes(p.y - 1) ? p.y - 1 : (years[0] ?? p.y),
  );
  const displayYear = years.includes(y) ? y : (years[0] ?? y);
  const s = yearStats(ctx, rows, displayYear);
  if (!s.tickets) return null;
  const content = (
    <>
      {years.length > 1 && (
        <fieldset className="chips" aria-label="Năm">
          {years.map((x) => (
            <button
              key={x}
              type="button"
              aria-pressed={x === displayYear}
              onClick={() => setY(x)}
            >
              {x}
            </button>
          ))}
        </fieldset>
      )}
      <dl className="year__list">
        {lines(s).map(([k, v]) => (
          <div key={k}>
            <dt className="meta">{k}</dt>
            <dd className="num">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="meta">{verdict(s)}</p>
    </>
  );
  if (embedded) {
    return (
      <div className="year year--embedded">
        <h3 className="year__h">Năm {displayYear} của bạn</h3>
        {content}
      </div>
    );
  }
  return (
    <details className="more year" open={p.m === 12 || p.m === 1}>
      <summary>Năm {displayYear} của bạn</summary>
      {content}
    </details>
  );
}
