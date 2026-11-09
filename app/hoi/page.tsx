'use client';
// Hội: pools of tickets shared with people you play with. Moved out of Sổ vé into its own tab.
import { useState } from 'react';
import { GAMES } from '@/lib/schedule';
import { fmtId, fmtMoney, fmtVN, pickText, supabase, type Ctx, type Pool } from '@/lib/app';
import { myPoolTotals, poolDraws } from '@/lib/pool';
import type { GameCode } from '@/lib/picks';
import { NeedsLogin } from '../shell';
import { useCtx } from '../hooks';
import { Icon } from '../icons';

export default function PoolsPage() {
  const { ctx, err, reload } = useCtx();
  if (err) return <p className="notice is-error" role="alert"><Icon name="alert" /><span>Không tải được dữ liệu: {err}</span></p>;
  if (!ctx) return <p className="loading" role="status">Đang tải hội…</p>;
  if (!ctx.user) return <NeedsLogin title="Hội" text="Hội là nhóm góp vé chung với người cùng chơi: tiền trúng của các vé góp được chia theo số vé mỗi người góp. Đăng nhập để tạo hoặc vào hội." />;
  const pt = myPoolTotals(ctx.pools.flatMap((x) => poolDraws(x.tickets)));
  return (
    <>
      <h1>Hội</h1>
      {ctx.pools.length > 0 && <div className="tally">
        <div className="tally__item"><span className="tally__v num">{fmtMoney(pt.share)}</span><span className="tally__l">tôi nhận từ hội</span></div>
        <div className="tally__item"><span className="tally__v num">{fmtMoney(pt.won)}</span><span className="tally__l">vé tôi góp đã trúng</span></div>
      </div>}
      <Pools ctx={ctx} reload={reload} />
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
    <section className="section" aria-label="Hội của tôi">
      <p className="meta">Góp vé chung để chia đều may rủi với người cùng chơi. Góp hoặc bỏ góp một vé ở Hôm nay, trước giờ khóa bán.</p>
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
