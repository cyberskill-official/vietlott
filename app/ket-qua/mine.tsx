'use client';
// "Vé của tôi" on Kết quả (was the Sổ vé tab): every ticket bought, its result and what it paid; planned draws not bought.
import { memo, useEffect, useMemo, useState } from 'react';
import { GAMES, dataGameOf } from '@/lib/schedule';
import { Balls, ResultBalls, hitsOf } from '../balls';
import { Fireworks } from '../fireworks';
import { MonthReport } from './month';
import { MyStats } from './stats';
import { YearCard } from './year';
import type { Pick } from '@/lib/picks';
import { fmtId, hasResult, resultOf, fmtMoney, fmtVN, ledger, supabase, type Ctx, type DataGame } from '@/lib/app';

export const MyTickets = memo(function MyTickets({ ctx, reload, now, led }: { ctx: Ctx; reload: () => void; now: number; led?: ReturnType<typeof ledger> }) {
  const L = useMemo(() => led ?? ledger(ctx, now), [led, ctx, now]);
  const [all, setAll] = useState(false); const [drawn, setDrawn] = useState<Record<string, any[]>>({});
  const [fwKey, setFwKey] = useState<Record<string, number>>({});
  const tickets = L.rows.flatMap((r) => (r.kind === 'ticket' ? [r] : [])), skipped = L.rows.flatMap((r) => (r.kind === 'skipped' ? [r] : []));
  const shown = all ? tickets : tickets.slice(0, 5);
  const want = shown.filter((r) => r.status !== 'open').map((r) => ({ g: dataGameOf(r.t.game), id: r.t.draw_id })), wantKey = want.map((w) => `${w.g}_${w.id}`).join();
  useEffect(() => {
    if (!want.length) return; let live = true;
    supabase.from('vietlott_draws').select('game,draw_id,numbers').in('game', [...new Set(want.map((w) => w.g))]).in('draw_id', [...new Set(want.map((w) => w.id))]).neq('status', 'conflict')
      .then(({ data }) => { if (live) setDrawn(Object.fromEntries((data ?? []).map((d) => [`${d.game}_${d.draw_id}`, d.numbers]))); });
    return () => { live = false; };
  }, [wantKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="section" aria-labelledby="mine-h">
      <h2 id="mine-h">Vé của tôi</h2>
      <div className="tally">
        <div className="tally__item"><span className="tally__v num">{fmtMoney(L.cost)}</span><span className="tally__l">đã chi</span></div>
        <div className="tally__item"><span className="tally__v num">{fmtMoney(L.actual)}</span><span className="tally__l">đã nhận</span></div>
        <div className="tally__item"><span className={`tally__v num ${L.net < 0 ? 'neg' : L.net > 0 ? 'pos' : ''}`}>{fmtMoney(L.net)}</span><span className="tally__l">{L.net < 0 ? 'đang lỗ' : L.net > 0 ? 'đang lãi' : 'hòa vốn'}</span></div>
      </div>
      <MonthReport ctx={ctx} rows={L.rows} now={now} />
      <MyStats ctx={ctx} rows={L.rows} now={now} />
      <YearCard ctx={ctx} rows={L.rows} now={now} />
      <details className="more hint"><summary>Tiền chi và tiền nhận được tính thế nào?</summary><p className="meta">Tiền chi là giá vé, cộng phí nếu bạn trả qua MoMo. Tiền nhận là tiền thưởng sau thuế, ứng dụng tự tính theo số tiền Vietlott đã trả cho vé trúng ở kỳ đó (kể cả jackpot và ngày Lotto chia giải). Nếu số bạn thực nhận khác, bấm “Sửa” cạnh số tiền để ghi lại.</p></details>
      <ul className="tks">
        {tickets.length === 0 && <li className="meta">Chưa có vé nào. Vé hiện ở đây sau khi bấm “Tôi đã mua” ở Lịch chơi.</li>}
        {shown.map((r) => {
          const b = badge(r.status, r.label), g = dataGameOf(r.t.game), out = drawn[`${g}_${r.t.draw_id}`], won = b.stage === 'won';
          return (
            <li key={r.t.id} className={`tk${won ? ' is-win' : ''}`} data-game={r.t.game} onClick={won ? () => setFwKey((prev) => ({ ...prev, [r.t.id]: (prev[r.t.id] ?? 0) + 1 })) : undefined}>
              {won && <Fireworks replayKey={fwKey[r.t.id] ?? 0} />}
              <div className="tk__head"><span className="game">{GAMES[r.t.game].name}</span><span className="meta num">{fmtVN(r.at).slice(0, 16)}, kỳ {fmtId(r.t.game, r.t.draw_id)}</span><span className={`tag ${b.cls}`}>{won && <span aria-hidden="true">🎉 </span>}{b.text}</span></div>
              <div className="tk__body">
                <span className="tk__pick"><Balls pick={r.t.pick} mini hit={out && hitsOf(g, out)} />{r.t.method === 'Tự chọn' ? <span className="meta">(tự chọn)</span> : null}</span>
                <span className="tk__money"><span className="meta">Chi</span> <span className="num">{fmtMoney(r.t.stake + (r.t.fee ?? 0))}</span>
                  {hasResult(r.status) && <><span className="meta">, nhận</span> <Received id={r.t.id} got={r.got} actual={r.t.actual_won} unknown={ctx.settlements[r.t.id]?.prize_rule == null} onSaved={reload} /></>}</span>
              </div>
              {out && <Drawn g={g} r={out} pick={r.t.pick} />}
              {r.t.note && <p className="meta tk__note">{r.t.note}</p>}
            </li>
          );
        })}
      </ul>
      {tickets.length > 5 && <button className="linkish more-btn" type="button" onClick={() => setAll(!all)}>{all ? 'Thu gọn' : `Xem tất cả ${tickets.length} vé`}</button>}
      {skipped.length > 0 && <details className="more"><summary>{skipped.length} vé trong kế hoạch bạn không mua (không tốn tiền)</summary>
        <p className="meta">{skipped.map((r) => `${GAMES[r.game].name} ${fmtVN(r.at).slice(0, 5)}`).join(', ')}.</p></details>}
    </section>
  );
});

/** The draw under a ticket: the lotto and Bingo18 balls in one line; Max 3D's 20 prize numbers folded (open when the
 *  ticket's number is among them, lit up in its prize row). */
function Drawn({ g, r, pick }: { g: DataGame; r: any[]; pick: Pick }) {
  if (g !== 'max3d' && g !== 'max3dpro') return <div className="tk__res"><span className="meta">Kỳ này ra</span><ResultBalls game={g} r={r} mini /></div>;
  const mine = 'num' in pick ? [pick.num] : 'a' in pick ? [pick.a, pick.b] : [];
  return <details className="more tk__res" open={mine.some((x) => r.includes(x))}><summary>Xem các số giải kỳ này</summary><ResultBalls game={g} r={r} mini mark={mine} /></details>;
}

/** The result as one coloured badge (resultOf in lib/app.ts): green once won, amber while sources disagree. */
const TONE = { won: 'win', lost: '', conflict: 'wait', waiting: 'open', checking: 'open' } as const;
function badge(status: Parameters<typeof resultOf>[0], label: string | null) {
  const r = resultOf(status, label); return { text: r.text, cls: TONE[r.stage], stage: r.stage };
}

/** Money received for a settled ticket: shown as text; "Sửa" only on a winning ticket (or one already corrected) opens an
 *  input for the amount actually received. unknown: no amount could be computed (a jackpot whose payout is not published). */
function Received({ id, got, actual, unknown, onSaved }: { id: string; got: number; actual: number | null; unknown: boolean; onSaved: () => void }) {
  const [edit, setEdit] = useState(false); const [v, setV] = useState(actual == null ? '' : String(actual)); const [err, setErr] = useState('');
  async function save() {
    const next = v.trim() === '' ? null : Math.round(Number(v.replace(/[.\s]/g, '')));
    if (next != null && (Number.isNaN(next) || next < 0)) return setErr('Số tiền không hợp lệ.');
    const { error } = await supabase.from('vietlott_tickets').update({ actual_won: next }).eq('id', id);
    if (error) setErr(error.message); else { setErr(''); setEdit(false); onSaved(); }
  }
  if (edit) return (
    <span className="received">
      <input className="input num w-s" inputMode="numeric" autoFocus aria-label="Số tiền thực nhận (đ)" value={v} placeholder={unknown ? 'số tiền' : String(got)} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
      <button className="btn ghost sm" type="button" onClick={save}>Lưu</button>
      <button className="linkish" type="button" onClick={() => { setEdit(false); setErr(''); }}>Hủy</button>
      {err && <span className="error">{err}</span>}
    </span>
  );
  if (unknown && actual == null) return <button className="btn ghost sm" type="button" onClick={(e) => { e.stopPropagation(); setEdit(true); }}>Nhập số tiền nhận</button>;
  return <span className="received"><span className={`num nowrap${got > 0 ? ' pos tk__won' : ''}`}>{got > 0 ? `+${fmtMoney(got)}` : fmtMoney(got)}</span>{(got > 0 || actual != null) && <button className="linkish" type="button" onClick={(e) => { e.stopPropagation(); setEdit(true); }}>Sửa</button>}</span>;
}
