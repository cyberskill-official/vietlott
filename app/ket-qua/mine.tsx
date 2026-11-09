'use client';
// "Vé của tôi" on Kết quả (was the Sổ vé tab): every ticket bought, its result and what it paid; planned draws not bought.
import { useState } from 'react';
import { GAMES } from '@/lib/schedule';
import { STATUS_WORD, fmtId, fmtMoney, fmtVN, ledger, pickText, supabase, type Ctx } from '@/lib/app';

export function MyTickets({ ctx, reload, now }: { ctx: Ctx; reload: () => void; now: number }) {
  const L = ledger(ctx, now); const pooled = ctx.pools.length > 0 || ctx.tickets.some((t) => t.pool_id);
  const poolName = (id: string | null) => ctx.pools.find((x) => x.id === id)?.name ?? (id ? 'hội đã rời' : '—');
  return (
    <section className="section" aria-labelledby="mine-h">
      <h2 id="mine-h">Vé của tôi</h2>
      <div className="tally">
        <div className="tally__item"><span className="tally__v num">{fmtMoney(L.cost)}</span><span className="tally__l">đã chi</span></div>
        <div className="tally__item"><span className="tally__v num">{fmtMoney(L.actual)}</span><span className="tally__l">đã nhận</span></div>
        <div className="tally__item"><span className={`tally__v num ${L.net < 0 ? 'neg' : L.net > 0 ? 'pos' : ''}`}>{fmtMoney(L.net)}</span><span className="tally__l">lãi/lỗ</span></div>
      </div>
      <details className="more hint"><summary>Cách tính tiền chi và tiền nhận</summary><p className="meta">Chi là giá vé cộng phí MoMo nếu trả qua MoMo; kỳ có trong kế hoạch mà không mua trước giờ khóa ghi là “không chơi”, chi 0 đ. Nhận là tiền thưởng sau thuế, tính tự động theo số tiền Vietlott đã trả cho mỗi vé trúng ở kỳ đó (kể cả jackpot và ngày Lotto chia giải). Nếu số bạn thực nhận khác, bấm “Sửa” để ghi số đúng.</p></details>
      <div className="scroll fold">
        <table>
          <thead><tr><th>Trò và giờ quay</th><th>Kỳ</th><th>Bộ số</th><th>Trạng thái</th><th>Giải</th><th className="num">Chi</th><th className="num">Nhận</th>{pooled && <th>Hội</th>}</tr></thead>
          <tbody>
            {L.rows.length === 0 && <tr><td colSpan={8} className="meta">Chưa có vé nào. Vé hiện ở đây sau khi bấm “Đã mua vé này” ở Hôm nay.</td></tr>}
            {L.rows.map((r) => r.kind === 'ticket' ? (
              <tr key={r.t.id} data-game={r.t.game}>
                <td className="full"><span className="game">{GAMES[r.t.game].name}</span> <span className="num nowrap">{fmtVN(r.at)}</span></td>
                <td className="num" data-l="Kỳ">{fmtId(r.t.game, r.t.draw_id)}</td>
                <td className="num" data-l="Bộ số">{pickText(r.t.pick)}</td>
                <td data-l="Trạng thái">{STATUS_WORD[r.status]}</td>
                <td data-l="Giải">{r.label ?? '—'}</td>
                <td className="num nowrap" data-l="Chi">{fmtMoney(r.t.stake + (r.t.fee ?? 0))}</td>
                <td className="num" data-l="Nhận">{r.status === 'settled' || r.status === 'provisional'
                  ? <Received id={r.t.id} got={r.got} actual={r.t.actual_won} unknown={ctx.settlements[r.t.id]?.prize_rule == null} onSaved={reload} /> : '—'}</td>
                {pooled && <td data-l="Hội">{poolName(r.t.pool_id)}</td>}
              </tr>
            ) : (
              <tr key={`${r.game}_${r.slot.key}`} className="dim" data-game={r.game}>
                <td className="full"><span className="game">{GAMES[r.game].name}</span> <span className="num nowrap">{fmtVN(r.at)}</span></td>
                <td className="num" data-l="Kỳ">{fmtId(r.game, r.slot.expectedId)}</td>
                <td data-l="Bộ số">—</td>
                <td data-l="Trạng thái">{STATUS_WORD.skipped}</td>
                <td data-l="Giải">—</td>
                <td className="num nowrap" data-l="Chi">{fmtMoney(0)}</td>
                <td className="num" data-l="Nhận">—</td>
                {pooled && <td data-l="Hội">—</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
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
