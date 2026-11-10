'use client';
// "Thống kê của tôi" (Vé của tôi): praise for keeping to the budget, the biggest prize, and each game's real money back
// against its long-run average. Numbers from myStats() in lib/app.ts.
import { GAMES } from '@/lib/schedule';
import { fmtId, fmtMoney, fmtVN, jackpotsAt, myStats, type Ctx, type LedgerRow } from '@/lib/app';
import { expectedReturn } from '@/lib/planner';
import { per10k } from '../returns';

export function MyStats({ ctx, rows, now }: { ctx: Ctx; rows: LedgerRow[]; now: number }) {
  const s = myStats(ctx, rows, now), cur = jackpotsAt(ctx)(now);
  if (!s.tickets) return null;
  return (
    <details className="more stats">
      <summary>Thống kê của tôi</summary>
      <ul className="stats__top">
        <li><b className="num">{s.streak} tháng</b><span className="meta">liên tiếp chi trong ngân sách</span></li>
        <li>{s.best ? <><b className="num">{fmtMoney(s.best.got)}</b><span className="meta">giải lớn nhất: {s.best.label}, {GAMES[s.best.t.game].name} kỳ {fmtId(s.best.t.game, s.best.t.draw_id)} ({fmtVN(s.best.at).slice(0, 10)})</span></>
          : <><b>Chưa trúng giải nào</b><span className="meta">giải nhỏ đến thường xuyên hơn bạn nghĩ, giải lớn thì hiếm</span></>}</li>
      </ul>
      {s.games.length > 0 && (
        <ul className="stats__games">{s.games.map((g) => {
          const avg = per10k(expectedReturn(g.game, cur));
          return (
            <li key={g.game} data-game={g.game}><span className="game">{GAMES[g.game].name}</span>
              <span className="meta">trúng <b className="num">{g.won}/{g.n}</b> vé, nhận lại <b className={`num${g.back != null && g.back > Math.round(expectedReturn(g.game, cur) * 1000) * 10 ? ' pos' : ''}`}>{fmtMoney(g.back ?? 0)}</b> mỗi 10.000 đ (trung bình của trò: {avg})</span></li>
          );
        })}</ul>
      )}
      {s.lucky.length > 0 && (
        <div className="stats__lucky">
          <h3>Con số may mắn & hay xuất hiện của bạn</h3>
          <ul className="lucky__grid">
            {s.lucky.map((x) => {
              const maxP = Math.max(...s.lucky.map((l) => l.played), 1);
              return (
                <li key={`${x.game}:${x.num}`} data-game={x.game} className="lucky__item">
                  <span className={x.num.length === 3 ? 'stub' : 'ball'}>{x.num}</span>
                  <div className="lucky__info">
                    <span className="meta"><b>{GAMES[x.game].name}</b>, {x.won > 0 ? <>trúng <b className="num pos">{x.won}/{x.played}</b> lần ({fmtMoney(x.got)})</> : <>đã chơi <b className="num">{x.played}</b> lần</>}</span>
                    <span className="lucky__bar" aria-hidden="true"><i style={{ '--w': x.played / maxP } as React.CSSProperties} /></span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <p className="meta">“Trung bình của trò” là số tiền một vé nhận lại nếu chơi rất lâu. Ít vé thì con số của bạn còn dao động nhiều, cao hay thấp đều là may rủi.</p>
    </details>
  );
}
