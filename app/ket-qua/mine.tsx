'use client';
// "Vé của tôi" on Kết quả (was the Sổ vé tab): every ticket bought, its result and what it paid; planned draws not bought.
import { useState } from 'react';
import { GAMES } from '@/lib/schedule';
import { STATUS_WORD, fmtId, fmtMoney, fmtVN, ledger, pickText, supabase, type Ctx } from '@/lib/app';

export function MyTickets({ ctx, reload, now }: { ctx: Ctx; reload: () => void; now: number }) {
  const L = ledger(ctx, now);
  const [all, setAll] = useState(false);
  const tickets = L.rows.flatMap((r) => (r.kind === 'ticket' ? [r] : [])), skipped = L.rows.flatMap((r) => (r.kind === 'skipped' ? [r] : []));
  return (
    <section className="section" aria-labelledby="mine-h">
      <h2 id="mine-h">Vé của tôi</h2>
      <div className="tally">
        <div className="tally__item"><span className="tally__v num">{fmtMoney(L.cost)}</span><span className="tally__l">đã chi</span></div>
        <div className="tally__item"><span className="tally__v num">{fmtMoney(L.actual)}</span><span className="tally__l">đã nhận</span></div>
        <div className="tally__item"><span className={`tally__v num ${L.net < 0 ? 'neg' : L.net > 0 ? 'pos' : ''}`}>{fmtMoney(L.net)}</span><span className="tally__l">{L.net < 0 ? 'đang lỗ' : L.net > 0 ? 'đang lãi' : 'hòa vốn'}</span></div>
      </div>
      <details className="more hint"><summary>Tiền chi và tiền nhận được tính thế nào?</summary><p className="meta">Tiền chi là giá vé, cộng phí nếu bạn trả qua MoMo. Tiền nhận là tiền thưởng sau thuế, ứng dụng tự tính theo số tiền Vietlott đã trả cho vé trúng ở kỳ đó (kể cả jackpot và ngày Lotto chia giải). Nếu số bạn thực nhận khác, bấm “Sửa” cạnh số tiền để ghi lại.</p></details>
      <ul className="tks">
        {tickets.length === 0 && <li className="meta">Chưa có vé nào. Vé hiện ở đây sau khi bấm “Tôi đã mua” ở Lịch chơi.</li>}
        {(all ? tickets : tickets.slice(0, 5)).map((r) => {
          const b = badge(r.status, r.label);
          return (
            <li key={r.t.id} className="tk" data-game={r.t.game}>
              <div className="tk__head"><span className="game">{GAMES[r.t.game].name}</span><span className="meta num">{fmtVN(r.at).slice(0, 16)}, kỳ {fmtId(r.t.game, r.t.draw_id)}</span><span className={`tag ${b.cls}`}>{b.text}</span></div>
              <div className="tk__body">
                <span className="num tk__pick">{pickText(r.t.pick)}{r.t.method === 'Tự chọn' ? <span className="meta"> (tự chọn)</span> : null}</span>
                <span className="tk__money"><span className="meta">Chi</span> <span className="num">{fmtMoney(r.t.stake + (r.t.fee ?? 0))}</span>
                  {(r.status === 'settled' || r.status === 'provisional') && <><span className="meta"> · Nhận</span> <Received id={r.t.id} got={r.got} actual={r.t.actual_won} unknown={ctx.settlements[r.t.id]?.prize_rule == null} onSaved={reload} /></>}</span>
              </div>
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
}

/** The result as one coloured badge: the prize (or "Không trúng") once drawn, otherwise where it stands. */
function badge(status: string, label: string | null): { text: string; cls: string } {
  if (status === 'settled' || status === 'provisional') {
    const won = !!label && label !== 'Không trúng';
    return { text: `${label ?? 'Có kết quả'}${status === 'provisional' ? ' (tạm tính)' : ''}`, cls: won ? 'ok' : '' };
  }
  return { text: STATUS_WORD[status] ?? status, cls: status === 'conflict' ? 'wait' : 'open' };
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
  if (unknown && actual == null) return <button className="btn ghost sm" type="button" onClick={() => setEdit(true)}>Nhập số tiền nhận</button>;
  return <span className="received"><span className="num nowrap">{fmtMoney(got)}</span>{(got > 0 || actual != null) && <button className="linkish" type="button" onClick={() => setEdit(true)}>Sửa</button>}</span>;
}
