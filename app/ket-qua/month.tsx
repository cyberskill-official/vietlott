'use client';
// "Tổng kết tháng" in Vé của tôi: one month at a time (‹ ›), tickets bought against the plan, money spent against that
// month's budget, received, net, and the two running totals day by day. The crawler emails the same at the month's start.
import { useState } from 'react';
import { pad, vnParts } from '@/lib/schedule';
import { settingsFor } from '@/lib/planner';
import { fmtMoney, monthRows, type Ctx, type LedgerRow } from '@/lib/app';
import { Icon } from '../icons';

export function MonthReport({ ctx, rows, now }: { ctx: Ctx; rows: LedgerRow[]; now: number }) {
  const p = vnParts(now); const [ym, setYm] = useState<[number, number]>([p.y, p.m]); const [y, m] = ym;
  const first = ctx.tickets.map((t) => t.draw_date).sort()[0] ?? `${p.y}-${pad(p.m)}`;
  const key = `${y}-${pad(m)}`, canBack = key > first.slice(0, 7), canNext = key < `${p.y}-${pad(p.m)}`;
  const shift = (d: number) => { const t = new Date(Date.UTC(y, m - 1 + d, 1)); setYm([t.getUTCFullYear(), t.getUTCMonth() + 1]); };
  const mine = rows.flatMap((r) => (r.kind === 'ticket' && r.t.draw_date.startsWith(key) ? [r] : []));
  const start = ctx.settings.startDate ?? first;
  const planned = monthRows(ctx, y, m).filter((r) => (r.ticket || !r.slot.released) && r.slot.date >= start).length;
  const spent = mine.reduce((a, r) => a + r.t.stake + (r.t.fee ?? 0), 0), got = mine.reduce((a, r) => a + r.got, 0), net = got - spent;
  const budget = settingsFor(ctx.history, y, m, ctx.settings).budget;
  // running totals by day of the month, for the chart
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate(), upto = key === `${p.y}-${pad(p.m)}` ? p.d : days;
  const cum = (f: (r: (typeof mine)[number]) => number) => { let s = 0; return Array.from({ length: upto }, (_, i) => (s += mine.filter((r) => Number(r.t.draw_date.slice(8)) === i + 1).reduce((a, r) => a + f(r), 0))); };
  const S = cum((r) => r.t.stake + (r.t.fee ?? 0)), G = cum((r) => r.got), top = Math.max(1, ...S, ...G);
  const line = (v: number[]) => v.map((x, i) => `${((i + 0.5) / days) * 100},${40 - (x / top) * 36}`).join(' ');
  return (
    <div className="month">
      <div className="month__head">
        <button className="iconbtn" type="button" onClick={() => shift(-1)} disabled={!canBack} aria-label="Tháng trước"><Icon name="left" /></button>
        <h3>Tháng {m}/{y}</h3>
        <button className="iconbtn" type="button" onClick={() => shift(1)} disabled={!canNext} aria-label="Tháng sau"><Icon name="right" /></button>
      </div>
      <ul className="month__facts">
        <li><span className="meta">Đã mua</span><b className="num">{mine.length}/{planned} vé</b></li>
        <li><span className="meta">Đã chi</span><b className="num">{fmtMoney(spent)}</b><span className={`meta${spent > budget ? ' error' : ''}`}>/ {fmtMoney(budget)}{spent > budget ? ', vượt ngân sách' : ''}</span></li>
        <li><span className="meta">Đã nhận</span><b className="num">{fmtMoney(got)}</b></li>
        <li><span className="meta">{net < 0 ? 'Lỗ' : net > 0 ? 'Lãi' : 'Hòa vốn'}</span><b className={`num ${net < 0 ? 'neg' : net > 0 ? 'pos' : ''}`}>{fmtMoney(Math.abs(net))}</b></li>
      </ul>
      {mine.length > 0 && (
        <figure className="month__chart">
          <svg viewBox="0 0 100 42" preserveAspectRatio="none" role="img" aria-label={`Cộng dồn trong tháng: chi ${fmtMoney(spent)}, nhận ${fmtMoney(got)}`}>
            <polyline className="month__spent" points={line(S)} vectorEffect="non-scaling-stroke" />
            <polyline className="month__got" points={line(G)} vectorEffect="non-scaling-stroke" />
          </svg>
          <figcaption className="meta"><i className="month__key is-spent" />tiền chi cộng dồn <i className="month__key is-got" />tiền nhận cộng dồn</figcaption>
        </figure>
      )}
    </div>
  );
}
