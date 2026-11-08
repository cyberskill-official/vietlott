'use client';
import { useState } from 'react';
import { GAMES, GAME_ORDER } from '@/lib/schedule';
import { STATUS_WORD, fmtId, fmtMoney, fmtVN, ledger, pickText, supabase } from '@/lib/app';
import { useCtx, useNow } from '../hooks';
import { Icon } from '../icons';

export default function Tickets() {
  const { ctx, err, reload } = useCtx(); const now = useNow();
  const [game, setGame] = useState('all');
  if (err) return <p className="notice is-error" role="alert"><Icon name="alert" /><span>Không tải được dữ liệu: {err}</span></p>;
  if (!ctx) return <p className="meta">Đang tải sổ vé…</p>;

  const L = ledger(ctx, now);
  const rows = L.rows.filter((r) => game === 'all' || (r.kind === 'ticket' ? r.t.game : r.game) === game);
  return (
    <>
      <h1>Sổ vé</h1>
      <p className="meta lede">Chỉ vé đã bấm “Đã mua” mới tính chi phí. Kỳ trong kế hoạch không mua trước giờ khóa là “không chơi”, chi phí 0. Cột Nhận là số tiền sau thuế theo bảng giải; trúng Jackpot hoặc kỳ Lotto chia giải thì nhập số tiền thực nhận.</p>
      <div className="tally">
        <div className="tally__item"><span className="tally__v num">{fmtMoney(L.cost)}</span><span className="tally__l">đã chi</span></div>
        <div className="tally__item"><span className="tally__v num">{fmtMoney(L.actual)}</span><span className="tally__l">thực nhận</span></div>
        <div className="tally__item"><span className={`tally__v num ${L.net < 0 ? 'neg' : L.net > 0 ? 'pos' : ''}`}>{fmtMoney(L.net)}</span><span className="tally__l">lãi/lỗ</span></div>
      </div>
      <div className="chips" role="group" aria-label="Lọc theo trò chơi">
        <button type="button" aria-pressed={game === 'all'} onClick={() => setGame('all')}>Tất cả</button>
        {GAME_ORDER.map((g) => <button key={g} type="button" data-game={g} aria-pressed={game === g} onClick={() => setGame(g)}>{GAMES[g].name}</button>)}
      </div>
      <div className="scroll fold" style={{ marginTop: 'var(--space-md)' }}>
        <table>
          <thead><tr><th>Trò và giờ quay</th><th>Kỳ</th><th>Bộ số</th><th>Trạng thái</th><th>Giải</th><th className="num">Chi</th><th className="num">Nhận</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="meta">{game === 'all' ? 'Chưa có vé nào. Vé xuất hiện ở đây sau khi bấm “Đã mua vé này” ở Hôm nay.' : `Chưa có vé ${GAMES[game as keyof typeof GAMES].name} nào.`}</td></tr>}
            {rows.map((r) => r.kind === 'ticket' ? (
              <tr key={r.t.id} data-game={r.t.game}>
                <td className="full"><span className="game">{GAMES[r.t.game].name}</span> <span className="num">{fmtVN(r.at)}</span></td>
                <td className="num" data-l="Kỳ">{fmtId(r.t.game, r.t.draw_id)}</td>
                <td className="num" data-l="Bộ số">{pickText(r.t.pick)}</td>
                <td data-l="Trạng thái">{STATUS_WORD[r.status]}</td>
                <td data-l="Giải">{r.label ?? '—'}</td>
                <td className="num" data-l="Chi">{fmtMoney(r.t.stake)}</td>
                <td className="num" data-l="Nhận">{r.status === 'settled' || r.status === 'provisional' ? <Actual id={r.t.id} value={r.t.actual_won} fallback={r.got} onSaved={reload} /> : '—'}</td>
              </tr>
            ) : (
              <tr key={`${r.game}_${r.slot.key}`} className="dim" data-game={r.game}>
                <td className="full"><span className="game">{GAMES[r.game].name}</span> <span className="num">{fmtVN(r.at)}</span></td>
                <td className="num" data-l="Kỳ">{fmtId(r.game, r.slot.expectedId)}</td>
                <td data-l="Bộ số">—</td>
                <td data-l="Trạng thái">{STATUS_WORD.skipped}</td>
                <td data-l="Giải">—</td>
                <td className="num" data-l="Chi">{fmtMoney(0)}</td>
                <td className="num" data-l="Nhận">—</td>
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
      <input className="input num w-s" inputMode="numeric" aria-label="Thực nhận (đ)" value={v} placeholder={String(fallback)} onChange={(e) => setV(e.target.value)} onBlur={save} />
      {err && <span className="error">{err}</span>}
    </>
  );
}
