'use client';
import { useState } from 'react';
import { GAMES, GAME_ORDER } from '@/lib/schedule';
import { STATUS_WORD, fmtId, fmtMoney, fmtVN, ledger, pickText, supabase } from '@/lib/app';
import { useCtx, useNow } from '../hooks';

export default function Tickets() {
  const { ctx, err, reload } = useCtx(); const now = useNow();
  const [game, setGame] = useState('all');
  if (err) return <p className="error">Không tải được dữ liệu: {err}</p>;
  if (!ctx) return <p className="meta">Đang tải sổ vé…</p>;

  const L = ledger(ctx, now);
  const rows = L.rows.filter((r) => game === 'all' || (r.kind === 'ticket' ? r.t.game : r.game) === game);
  return (
    <>
      <h1>Sổ vé</h1>
      <p className="meta">Chỉ vé đã bấm “Đã mua” mới tính chi phí. Kỳ trong kế hoạch không mua trước giờ khóa là “không chơi”, chi phí 0. Cột Nhận là số tiền sau thuế theo bảng giải; trúng Jackpot hoặc kỳ Lotto chia giải thì nhập số tiền thực nhận.</p>
      <div className="tally">
        <div className="tally__item"><span className="tally__v num">{fmtMoney(L.cost)}</span><span className="tally__l">đã chi</span></div>
        <div className="tally__item"><span className="tally__v num">{fmtMoney(L.actual)}</span><span className="tally__l">thực nhận</span></div>
        <div className="tally__item"><span className={`tally__v num ${L.net < 0 ? 'neg' : L.net > 0 ? 'pos' : ''}`}>{fmtMoney(L.net)}</span><span className="tally__l">lãi/lỗ</span></div>
      </div>
      <label className="field" style={{ maxWidth: 240, marginBottom: 'var(--space-md)' }}>
        <span>Trò chơi</span>
        <select className="input" value={game} onChange={(e) => setGame(e.target.value)}>
          <option value="all">Tất cả</option>
          {GAME_ORDER.map((g) => <option key={g} value={g}>{GAMES[g].name}</option>)}
        </select>
      </label>
      <div className="scroll">
        <table>
          <thead><tr><th>Quay</th><th>Trò</th><th>Kỳ</th><th>Bộ số</th><th>Trạng thái</th><th>Giải</th><th className="num">Chi</th><th className="num">Nhận</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="meta">Chưa có vé nào.</td></tr>}
            {rows.map((r) => r.kind === 'ticket' ? (
              <tr key={r.t.id}>
                <td className="num">{fmtVN(r.at)}</td><td>{GAMES[r.t.game].name}</td><td className="num">{fmtId(r.t.game, r.t.draw_id)}</td>
                <td className="num">{pickText(r.t.pick)}</td><td>{STATUS_WORD[r.status]}</td><td>{r.label ?? '—'}</td>
                <td className="num">{fmtMoney(r.t.stake)}</td><td className="num">{r.status === 'settled' || r.status === 'provisional' ? <Actual id={r.t.id} value={r.t.actual_won} fallback={r.got} onSaved={reload} /> : '—'}</td>
              </tr>
            ) : (
              <tr key={`${r.game}_${r.slot.key}`} className="dim">
                <td className="num">{fmtVN(r.at)}</td><td>{GAMES[r.game].name}</td><td className="num">{fmtId(r.game, r.slot.expectedId)}</td>
                <td>—</td><td>{STATUS_WORD.skipped}</td><td>—</td><td className="num">{fmtMoney(0)}</td><td className="num">—</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** User-entered net amount (jackpots, Lotto split draws). Empty = use the rule-based amount after tax. */
function Actual({ id, value, fallback, onSaved }: { id: string; value: number | null; fallback: number; onSaved: () => void }) {
  const [v, setV] = useState(value == null ? '' : String(value)); const [err, setErr] = useState('');
  async function save() {
    const next = v.trim() === '' ? null : Math.max(0, Math.round(Number(v)));
    if (next === value || (next != null && Number.isNaN(next))) return;
    const { error } = await supabase.from('vietlott_tickets').update({ actual_won: next }).eq('id', id);
    if (error) setErr(error.message); else { setErr(''); onSaved(); }
  }
  return (
    <>
      <input className="input num" style={{ width: 130 }} inputMode="numeric" aria-label="Thực nhận (đ)" value={v} placeholder={String(fallback)} onChange={(e) => setV(e.target.value)} onBlur={save} />
      {err && <span className="error">{err}</span>}
    </>
  );
}
