'use client';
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
import { expectedReturn, isFreeMode } from '@/lib/planner';
// "Thống kê của tôi" (Vé của tôi): praise for keeping to the budget, the biggest prize, and each game's real money back
// against its long-run average. Numbers from myStats() in lib/app.ts.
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
  const allFree =
    isFreeMode(ctx.settings) && s.months.every((x) => Boolean(x.freeMode));
  const maxMonthSpent = Math.max(...s.months.map((x) => x.spent), 1);
  return (
    <details className="more stats">
      <summary>Thống kê của tôi</summary>
      <ul className="stats__top">
        <li>
          {allFree ? (
            <>
              <b className="num">{s.months.length} tháng</b>
              <span className="meta">theo dõi ở chế độ Tự do theo trò</span>
            </>
          ) : (
            <>
              <b className="num">{s.streak} tháng</b>
              <span className="meta">liên tiếp chi trong ngân sách</span>
            </>
          )}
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
                <span className="num stats__hit">
                  Trúng{' '}
                  <b>
                    {g.won}/{g.n}
                  </b>{' '}
                  vé
                </span>
                <span className="meta stats__ret">
                  Mỗi 10.000 đ nhận lại{' '}
                  <b
                    className={`num${g.back != null && g.back > Math.round(expectedReturn(g.game, cur) * 1000) * 10 ? ' pos' : ''}`}
                  >
                    {fmtMoney(g.back ?? 0)}
                  </b>{' '}
                  <span className="stats__avg">
                    (trung bình mọi người: {avg})
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {s.months.length > 1 && (
        <div className="stats__months">
          <h3>Chi & nhận lại theo tháng</h3>
          <div className="months__legend" aria-hidden="true">
            <span>
              <i className="months__swatch" /> Đã chi
            </span>
            <span>
              <i className="months__swatch is-got" /> Nhận lại
            </span>
            {!allFree && (
              <span>
                <i className="months__swatch is-marker months__marker" /> Hạn
                mức ngân sách
              </span>
            )}
          </div>
          <ul className="months__list">
            {s.months.map((x) => {
              const isFree = Boolean(x.freeMode);
              const spendScale = isFree
                ? Math.max(maxMonthSpent, x.spent, 1)
                : Math.max(x.budget, x.spent, 1);
              const returnScale = isFree
                ? Math.max(maxMonthSpent, x.got, 1)
                : Math.max(x.budget, x.got, 1);
              const isOver = !isFree && x.spent > x.budget;
              return (
                <li key={x.ym} className="months__row">
                  <div className="months__head">
                    <b className="num">
                      Tháng {x.m}/{x.y}
                    </b>
                    <span className="meta">
                      chi <b className="num">{fmtMoney(x.spent)}</b>{' '}
                      {isFree ? '(Tự do)' : `/ ${fmtMoney(x.budget)}`} · nhận{' '}
                      <b className={`num${x.got > 0 ? ' pos' : ''}`}>
                        {fmtMoney(x.got)}
                      </b>{' '}
                      ({x.tickets} vé)
                    </span>
                  </div>
                  <div
                    className="months__bars"
                    role="img"
                    aria-label={
                      isFree
                        ? `Tháng ${x.m}/${x.y}: chi ${fmtMoney(x.spent)} (chế độ Tự do theo trò), nhận lại ${fmtMoney(x.got)}`
                        : `Tháng ${x.m}/${x.y}: chi ${fmtMoney(x.spent)} trên ngân sách ${fmtMoney(x.budget)} (${isOver ? 'vượt ngân sách' : 'trong ngân sách'}), nhận lại ${fmtMoney(x.got)}`
                    }
                  >
                    <span
                      className={`months__bar${isOver ? ' is-over' : ''}`}
                      title="Đã chi"
                    >
                      <i
                        style={
                          {
                            '--w': Math.min(1, x.spent / spendScale),
                          } as React.CSSProperties
                        }
                      />
                      {isOver && (
                        <span
                          className="months__marker"
                          style={
                            {
                              left: `${(x.budget / spendScale) * 100}%`,
                              '--pos': `${(x.budget / spendScale) * 100}%`,
                            } as React.CSSProperties
                          }
                          title="Hạn mức ngân sách"
                        />
                      )}
                    </span>
                    {x.got > 0 && (
                      <span className="months__bar is-got" title="Nhận lại">
                        <i
                          style={
                            {
                              '--w': Math.min(1, x.got / returnScale),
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
          <h3>Các số xuất hiện nhiều nhất trong vé bạn đã mua</h3>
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
                  {maxP > 1 && (
                    <span className="lucky__bar" aria-hidden="true">
                      <i
                        style={
                          { '--w': x.played / maxP } as React.CSSProperties
                        }
                      />
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="meta">
        “TB” là số tiền trung bình một vé nhận lại nếu chơi rất lâu. Ít vé thì
        con số của bạn còn dao động nhiều, cao hay thấp đều là may rủi.
      </p>
    </details>
  );
});
