'use client';
// "Thống kê của tôi" (Vé của tôi): praise for keeping to the budget, the biggest prize, and each game's real money back
// against its long-run average. Numbers from myStats() in lib/app.ts.
import { memo, useMemo } from 'react';
import {
  type Ctx,
  fmtId,
  fmtMoney,
  fmtVN,
  jackpotsAt,
  type LedgerRow,
  myStats,
} from '@/lib/app';
import { expectedReturn } from '@/lib/planner';
import { GAMES } from '@/lib/schedule';
import { per10k } from '../returns';

export const MyStats = memo(function MyStats({
  ctx,
  rows,
  now,
}: {
  ctx: Ctx;
  rows: LedgerRow[];
  now: number;
}) {
  const s = useMemo(() => myStats(ctx, rows, now), [ctx, rows, now]);
  const cur = useMemo(() => jackpotsAt(ctx)(now), [ctx, now]);
  if (!s.tickets) return null;
  const maxP = Math.max(...s.lucky.map((l) => l.played), 1);
  return (
    <details className="more stats">
      <summary>Thống kê của tôi</summary>
      <ul className="stats__top">
        <li>
          <b className="num">{s.streak} tháng</b>
          <span className="meta">liên tiếp chi trong ngân sách</span>
        </li>
        <li>
          {s.best ? (
            <>
              <b className="num">{fmtMoney(s.best.got)}</b>
              <span className="meta">
                giải lớn nhất: {s.best.label}, {GAMES[s.best.t.game].name} kỳ{' '}
                {fmtId(s.best.t.game, s.best.t.draw_id)} (
                {fmtVN(s.best.at).slice(0, 10)})
              </span>
            </>
          ) : (
            <>
              <b>Chưa trúng giải nào</b>
              <span className="meta">
                giải nhỏ đến thường xuyên hơn bạn nghĩ, giải lớn thì hiếm
              </span>
            </>
          )}
        </li>
      </ul>
      {s.games.length > 0 && (
        <ul className="stats__games">
          {s.games.map((g) => {
            const avg = per10k(expectedReturn(g.game, cur));
            return (
              <li key={g.game} data-game={g.game}>
                <span className="game">{GAMES[g.game].name}</span>
                <span className="meta">
                  trúng{' '}
                  <b className="num">
                    {g.won}/{g.n}
                  </b>{' '}
                  vé, nhận lại{' '}
                  <b
                    className={`num${g.back != null && g.back > Math.round(expectedReturn(g.game, cur) * 1000) * 10 ? ' pos' : ''}`}
                  >
                    {fmtMoney(g.back ?? 0)}
                  </b>{' '}
                  mỗi 10.000 đ (trung bình của trò: {avg})
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {s.months.length > 0 && (
        <div className="stats__months">
          <h3>Chi & nhận lại theo tháng</h3>
          <ul className="months__list">
            {s.months.map((x) => {
              const scale = Math.max(x.budget, x.spent, x.got, 1);
              return (
                <li key={x.ym} className="months__row">
                  <div className="months__head">
                    <b className="num">
                      Tháng {x.m}/{x.y}
                    </b>
                    <span className="meta">
                      chi <b className="num">{fmtMoney(x.spent)}</b> /{' '}
                      {fmtMoney(x.budget)} · nhận{' '}
                      <b className={`num${x.got > 0 ? ' pos' : ''}`}>
                        {fmtMoney(x.got)}
                      </b>{' '}
                      ({x.tickets} vé)
                    </span>
                  </div>
                  <div
                    className="months__bars"
                    role="img"
                    aria-label={`Tháng ${x.m}/${x.y}: chi ${fmtMoney(x.spent)} trên ngân sách ${fmtMoney(x.budget)}, nhận lại ${fmtMoney(x.got)}`}
                  >
                    <span className="months__bar" title="Đã chi">
                      <i
                        style={
                          {
                            '--w': Math.min(1, x.spent / scale),
                          } as React.CSSProperties
                        }
                      />
                    </span>
                    {x.got > 0 && (
                      <span className="months__bar is-got" title="Nhận lại">
                        <i
                          style={
                            {
                              '--w': Math.min(1, x.got / scale),
                            } as React.CSSProperties
                          }
                        />
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {s.lucky.length > 0 && (
        <div className="stats__lucky">
          <h3>Con số may mắn & hay xuất hiện của bạn</h3>
          <ul className="lucky__grid">
            {s.lucky.map((x) => (
              <li
                key={`${x.game}:${x.num}`}
                data-game={x.game}
                className="lucky__item"
              >
                <span className={x.num.length === 3 ? 'stub' : 'ball'}>
                  {x.num}
                </span>
                <div className="lucky__info">
                  <span className="meta">
                    <b>{GAMES[x.game].name}</b>,{' '}
                    {x.won > 0 ? (
                      <>
                        trúng{' '}
                        <b className="num pos">
                          {x.won}/{x.played}
                        </b>{' '}
                        lần ({fmtMoney(x.got)})
                      </>
                    ) : (
                      <>
                        đã chơi <b className="num">{x.played}</b> lần
                      </>
                    )}
                  </span>
                  <span className="lucky__bar" aria-hidden="true">
                    <i
                      style={{ '--w': x.played / maxP } as React.CSSProperties}
                    />
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="meta">
        “Trung bình của trò” là số tiền một vé nhận lại nếu chơi rất lâu. Ít vé
        thì con số của bạn còn dao động nhiều, cao hay thấp đều là may rủi.
      </p>
    </details>
  );
});
