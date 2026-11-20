'use client';
// "Tổng kết tháng" in Vé của tôi: one month at a time (‹ ›), tickets bought against the plan, money spent against that
// month's budget, received, net, and the two running totals day by day. The crawler emails the same at the month's start.
import { useState } from 'react';
import { type Ctx, fmtMoney, type LedgerRow, monthRows } from '@/lib/app';
import { isFreeMode, settingsFor } from '@/lib/planner';
import { pad, vnParts } from '@/lib/schedule';
import { Icon } from '../icons';

function fmtKpiMoney(n: number): { text: string; full?: string } {
  if (Math.abs(n) >= 1_000_000_000) {
    const ty = (n / 1_000_000_000).toLocaleString('vi-VN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return { text: `${ty} tỷ đ`, full: fmtMoney(n) };
  }
  return { text: fmtMoney(n) };
}

function KpiMoney({ value, className }: { value: number; className?: string }) {
  const { text, full } = fmtKpiMoney(value);
  return (
    <b className={className ?? 'num'} title={full}>
      {text}
    </b>
  );
}

export function MonthReport({
  ctx,
  rows,
  now,
  total,
}: {
  ctx: Ctx;
  rows: LedgerRow[];
  now: number;
  total?: { tickets: number; cost: number; actual: number; net: number };
}) {
  const p = vnParts(now);
  const [ym, setYm] = useState<[number, number]>([p.y, p.m]);
  const [scope, setScope] = useState<'month' | 'all'>('month');
  const [y, m] = ym;
  const first =
    ctx.tickets.map((t) => t.draw_date).sort()[0] ?? `${p.y}-${pad(p.m)}`;
  const key = `${y}-${pad(m)}`,
    canBack = key > first.slice(0, 7),
    canNext = key < `${p.y}-${pad(p.m)}`;
  const shift = (d: number) => {
    const t = new Date(Date.UTC(y, m - 1 + d, 1));
    setYm([t.getUTCFullYear(), t.getUTCMonth() + 1]);
  };
  const mine = rows.flatMap((r) =>
    r.kind === 'ticket' && r.t.draw_date.startsWith(key) ? [r] : [],
  );
  const start = ctx.settings.startDate ?? first;
  const planned = monthRows(ctx, y, m).filter(
    (r) => (r.ticket || !r.slot.released) && r.slot.date >= start,
  ).length;
  const spent = mine.reduce((a, r) => a + r.t.stake + (r.t.fee ?? 0), 0),
    got = mine.reduce((a, r) => a + r.got, 0),
    net = got - spent;
  const mSettings = settingsFor(ctx.history, y, m, ctx.settings);
  const free = isFreeMode(mSettings);
  const budget = mSettings.budget;
  const distinctDays = new Set(mine.map((r) => r.t.draw_date)).size;
  // running totals by day of the month, for the chart (only useful when >= 2 days have purchases)
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate(),
    upto = key === `${p.y}-${pad(p.m)}` ? p.d : days;
  const cum = (f: (r: (typeof mine)[number]) => number) => {
    let s = 0;
    return Array.from(
      { length: upto },
      (_, i) =>
        (s += mine
          .filter((r) => Number(r.t.draw_date.slice(8)) === i + 1)
          .reduce((a, r) => a + f(r), 0)),
    );
  };
  const S = cum((r) => r.t.stake + (r.t.fee ?? 0)),
    G = cum((r) => r.got),
    top = Math.max(1, ...S, ...G);
  const line = (v: number[]) =>
    v
      .map((x, i) => `${((i + 0.5) / days) * 100},${40 - (x / top) * 36}`)
      .join(' ');
  const allNet = total?.net ?? net;

  return (
    <div className="month">
      <div className="month__head">
        {scope === 'month' ? (
          <div className="month__nav">
            <button
              className="iconbtn sm"
              type="button"
              onClick={() => shift(-1)}
              disabled={!canBack}
              aria-label="Tháng trước"
            >
              <Icon name="left" />
            </button>
            <h3>
              Tháng {m}/{y}
            </h3>
            <button
              className="iconbtn sm"
              type="button"
              onClick={() => shift(1)}
              disabled={!canNext}
              aria-label="Tháng sau"
            >
              <Icon name="right" />
            </button>
          </div>
        ) : (
          <h3>Mọi tháng</h3>
        )}
        {total && (
          <fieldset className="seg month__scope" aria-label="Phạm vi tổng kết">
            <button
              type="button"
              aria-pressed={scope === 'month'}
              onClick={() => setScope('month')}
            >
              Theo tháng
            </button>
            <button
              type="button"
              aria-pressed={scope === 'all'}
              onClick={() => setScope('all')}
            >
              Tất cả
            </button>
          </fieldset>
        )}
      </div>
      {scope === 'month' ? (
        <ul className="month__facts">
          <li>
            <span className="meta">Đã mua</span>
            <b className="num">
              {mine.length}/{planned} vé
            </b>
          </li>
          <li>
            <span className="meta">Đã chi</span>
            <KpiMoney value={spent} />
            {free ? (
              <span className="meta">tự do theo trò</span>
            ) : (
              <span className={`meta${spent > budget ? ' error' : ''}`}>
                trên {fmtMoney(budget)}
                {spent > budget ? ', vượt ngân sách' : ''}
              </span>
            )}
          </li>
          <li>
            <span className="meta">Đã nhận</span>
            <KpiMoney value={got} />
          </li>
          <li>
            <span className="meta">
              {net < 0 ? 'Đang lỗ' : net > 0 ? 'Đang lãi' : 'Hòa vốn'}
            </span>
            <KpiMoney
              value={Math.abs(net)}
              className={`num ${net < 0 ? 'neg' : net > 0 ? 'pos' : ''}`}
            />
          </li>
        </ul>
      ) : (
        total && (
          <ul className="month__facts">
            <li>
              <span className="meta">Tổng số vé</span>
              <b className="num">{total.tickets} vé</b>
            </li>
            <li>
              <span className="meta">Tổng đã chi</span>
              <KpiMoney value={total.cost} />
            </li>
            <li>
              <span className="meta">Tổng đã nhận</span>
              <KpiMoney value={total.actual} />
            </li>
            <li>
              <span className="meta">
                {allNet < 0 ? 'Đang lỗ' : allNet > 0 ? 'Đang lãi' : 'Hòa vốn'}
              </span>
              <KpiMoney
                value={Math.abs(allNet)}
                className={`num ${allNet < 0 ? 'neg' : allNet > 0 ? 'pos' : ''}`}
              />
            </li>
          </ul>
        )
      )}
      {scope === 'month' && distinctDays >= 2 && (
        <details className="more month__fold">
          <summary>Biểu đồ tháng</summary>
          <figure className="month__chart">
            <svg
              viewBox="0 0 100 42"
              preserveAspectRatio="none"
              role="img"
              aria-label={`Cộng dồn trong tháng: chi ${fmtMoney(spent)}, nhận ${fmtMoney(got)}`}
            >
              <polyline
                className="month__spent"
                points={line(S)}
                vectorEffect="non-scaling-stroke"
              />
              <polyline
                className="month__got"
                points={line(G)}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <figcaption className="meta">
              <i className="month__key is-spent" />
              tiền chi cộng dồn <i className="month__key is-got" />
              tiền nhận cộng dồn
            </figcaption>
          </figure>
        </details>
      )}
    </div>
  );
}
