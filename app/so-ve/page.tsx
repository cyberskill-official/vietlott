'use client';
import { useState } from 'react';
import { GAMES, GAME_ORDER } from '@/lib/schedule';
import { STATUS_WORD, fmtId, fmtMoney, fmtVN, ledger, pickText, supabase, type Ctx, type Pool } from '@/lib/app';
import { myPoolTotals, poolDraws } from '@/lib/pool';
import type { GameCode } from '@/lib/picks';
import { NeedsLogin } from '../shell';
import { useCtx, useNow } from '../hooks';
import { Icon } from '../icons';

export default function Tickets() {
  const { ctx, err, reload } = useCtx(); const now = useNow();
  const [game, setGame] = useState('all');
  if (err) return <p className="notice is-error" role="alert"><Icon name="alert" /><span>Không tải được dữ liệu: {err}</span></p>;
  if (!ctx) return <p className="loading" role="status">Đang tải sổ vé…</p>;
  if (!ctx.user) return <NeedsLogin title="Sổ vé" text="Sổ vé ghi mọi vé bạn đã bấm “Đã mua”, kết quả, số tiền nhận và các hội bạn góp vé. Đăng nhập để xem sổ của bạn." />;

  const L = ledger(ctx, now); const pt = myPoolTotals(ctx.pools.flatMap((x) => poolDraws(x.tickets)));
  const poolName = (id: string | null) => ctx.pools.find((x) => x.id === id)?.name ?? (id ? 'hội đã rời' : '—');
  const rows = L.rows.filter((r) => game === 'all' || (r.kind === 'ticket' ? r.t.game : r.game) === game);
  return (
    <>
      <h1>Sổ vé</h1>
      <details className="more hint"><summary>Cách tính chi phí và tiền nhận</summary><p className="meta">Chỉ vé đã bấm “Đã mua” mới tính chi phí; chi phí gồm mệnh giá vé và phí thanh toán (nếu có). Kỳ trong kế hoạch không mua trước giờ khóa là “không chơi”, chi phí 0. Cột Nhận là số tiền sau thuế theo bảng giải; trúng Jackpot hoặc kỳ Lotto chia giải thì nhập số tiền thực nhận.</p></details>
      <div className="tally">
        <div className="tally__item"><span className="tally__v num">{fmtMoney(L.cost)}</span><span className="tally__l">đã chi</span></div>
        <div className="tally__item"><span className="tally__v num">{fmtMoney(L.actual)}</span><span className="tally__l">thực nhận</span></div>
        <div className="tally__item"><span className={`tally__v num ${L.net < 0 ? 'neg' : L.net > 0 ? 'pos' : ''}`}>{fmtMoney(L.net)}</span><span className="tally__l">lãi/lỗ</span></div>
        {ctx.pools.length > 0 && <div className="tally__item"><span className="tally__v num">{fmtMoney(pt.share)}</span><span className="tally__l">nhận từ hội{pt.won > 0 && `, vé góp của tôi trúng ${fmtMoney(pt.won)}`}</span></div>}
      </div>
      <Pools ctx={ctx} reload={reload} />
      <div className="chips" role="group" aria-label="Lọc theo trò chơi">
        <button type="button" aria-pressed={game === 'all'} onClick={() => setGame('all')}>Tất cả</button>
        {GAME_ORDER.map((g) => <button key={g} type="button" data-game={g} aria-pressed={game === g} onClick={() => setGame(g)}>{GAMES[g].name}</button>)}
      </div>
      <div className="scroll fold" style={{ marginTop: 'var(--space-md)' }}>
        <table>
          <thead><tr><th>Trò và giờ quay</th><th>Kỳ</th><th>Bộ số</th><th>Trạng thái</th><th>Giải</th><th className="num">Chi</th><th className="num">Nhận</th><th>Hội</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="meta">{game === 'all' ? 'Chưa có vé nào. Vé xuất hiện ở đây sau khi bấm “Đã mua vé này” ở Hôm nay.' : `Chưa có vé ${GAMES[game as keyof typeof GAMES].name} nào.`}</td></tr>}
            {rows.map((r) => r.kind === 'ticket' ? (
              <tr key={r.t.id} data-game={r.t.game}>
                <td className="full"><span className="game">{GAMES[r.t.game].name}</span> <span className="num nowrap">{fmtVN(r.at)}</span></td>
                <td className="num" data-l="Kỳ">{fmtId(r.t.game, r.t.draw_id)}</td>
                <td className="num" data-l="Bộ số">{pickText(r.t.pick)}</td>
                <td data-l="Trạng thái">{STATUS_WORD[r.status]}</td>
                <td data-l="Giải">{r.label ?? '—'}</td>
                <td className="num nowrap" data-l="Chi">{fmtMoney(r.t.stake + (r.t.fee ?? 0))}</td>
                <td className="num" data-l="Nhận">{r.status === 'settled' || r.status === 'provisional' ? <Actual id={r.t.id} value={r.t.actual_won} fallback={r.got} onSaved={reload} /> : '—'}</td>
                <td data-l="Hội">{poolName(r.t.pool_id)}</td>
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
                <td data-l="Hội">—</td>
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

/** Hội: create / join by code / invite code / members / leave, and per draw who contributed what and each share. */
function Pools({ ctx, reload }: { ctx: Ctx; reload: () => void }) {
  const [name, setName] = useState(''); const [code, setCode] = useState(''); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function run(f: () => PromiseLike<{ error: { message: string } | null }>, ok: string) {
    setMsg(null); const { error } = await f();
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: ok }); setName(''); setCode(''); reload();
  }
  return (
    <section className="section" aria-labelledby="pool-h">
      <h2 id="pool-h">Hội</h2>
      <p className="meta">Góp vé chung để chia đều may rủi với người cùng chơi.</p>
      <details className="more"><summary>Quy tắc chia tiền trúng</summary><p className="meta">Góp vé vào hội không đổi kỳ vọng hoàn trả: nhóm có nhiều dòng số khác nhau nên hay trúng giải nhỏ hơn, nhưng mỗi lần trúng chia nhỏ hơn. Trong một kỳ, toàn bộ tiền trúng của các vé đã góp vào hội được gộp lại và chia cho các thành viên có vé góp trong kỳ đó, theo số vé mỗi người góp. Ứng dụng chỉ ghi sổ: tiền do các bạn tự chuyển cho nhau. Góp hoặc bỏ góp một vé ở Hôm nay, trước giờ khóa bán.</p></details>
      {ctx.pools.map((p) => <PoolCard key={p.id} p={p} onLeave={() => run(() => supabase.from('vietlott_pool_members').delete().eq('pool_id', p.id).eq('owner', ctx.user!.id), `Đã rời hội ${p.name}.`)} />)}
      <div className="form">
        <form className="field" onSubmit={(e) => { e.preventDefault(); run(() => supabase.rpc('vietlott_create_pool', { p_name: name }), `Đã tạo hội ${name}. Gửi mã mời cho người cùng chơi.`); }}>
          <span>Tạo hội mới</span>
          <div className="done"><input className="input grow" required maxLength={40} placeholder="Tên hội" aria-label="Tên hội" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn ghost sm" type="submit">Tạo hội</button></div>
        </form>
        <form className="field" onSubmit={(e) => { e.preventDefault(); run(() => supabase.rpc('vietlott_join_pool', { code }), 'Đã vào hội.'); }}>
          <span>Vào hội bằng mã mời</span>
          <div className="done"><input className="input grow num" required maxLength={8} placeholder="Mã 8 ký tự" aria-label="Mã mời" value={code} onChange={(e) => setCode(e.target.value)} /><button className="btn ghost sm" type="submit">Vào hội</button></div>
        </form>
      </div>
      {msg && <p className={`notice ${msg.ok ? 'is-ok' : 'is-error'}`} role="status"><Icon name={msg.ok ? 'check' : 'alert'} /><span>{msg.text}</span></p>}
    </section>
  );
}

function PoolCard({ p, onLeave }: { p: Pool; onLeave: () => void }) {
  const draws = poolDraws(p.tickets);
  return (
    <div className="pool">
      <div className="pool__head">
        <h3>{p.name}</h3>
        <span className="meta">Mã mời <code className="code num">{p.invite_code}</code></span>
        <button className="btn ghost sm" type="button" onClick={() => confirm(`Rời hội ${p.name}? Vé đã góp vẫn nằm trong sổ của hội.`) && onLeave()}>Rời hội</button>
      </div>
      <p className="meta">{p.roster.length} thành viên: {p.roster.map((m) => m.nickname + (m.mine ? ' (bạn)' : '')).join(', ')}.</p>
      {draws.length === 0 ? <p className="meta">Chưa có vé nào được góp.</p> : (
        <div className="scroll fold">
          <table>
            <thead><tr><th>Trò và giờ quay</th><th>Vé góp</th><th className="num">Tổng trúng</th><th>Phần mỗi người</th></tr></thead>
            <tbody>
              {draws.map((d) => (
                <tr key={d.key} data-game={d.game}>
                  <td className="full"><span className="game">{GAMES[d.game as GameCode].name}</span> <span className="num">{fmtId(d.game as GameCode, d.drawId)}, {fmtVN(Date.parse(d.at))}</span></td>
                  <td data-l="Vé góp"><span className="stack-sm">{p.tickets.filter((t) => `${t.game}|${t.draw_at}` === d.key).map((t, i) => <span key={i} className="num">{t.nickname}{t.mine ? ' (bạn)' : ''}: {pickText(t.numbers)}</span>)}</span></td>
                  <td className="num" data-l="Tổng trúng">{fmtMoney(d.total)}</td>
                  <td data-l="Phần mỗi người"><span className="stack-sm">{d.shares.map((x) => <span key={x.member} className="num">{x.nickname}{x.mine ? ' (bạn)' : ''} {x.tickets} vé: <strong>{fmtMoney(x.share)}</strong></span>)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
