'use client';
import { useEffect, useState } from 'react';
import { GAMES, pad } from '@/lib/schedule';
import { DATA_GAMES, MANUAL_SOURCES, RESULT_HINT, fmtId, fmtVN, missingDraws, parseResult, resText, supabase, type DataGame } from '@/lib/app';
import { useCtx, useNow } from '../hooks';
import { Icon } from '../icons';

type Draw = { draw_id: number; draw_date: string; draw_at: string; numbers: any[]; status: string };
/** Sources and verification status are internal (crawler, members' manual entry); a player sees the numbers, or "đang xác minh"
 *  while sources disagree, since the stored numbers of a conflicting draw may be the wrong version. */
const PENDING = 'đang xác minh';

export default function Results() {
  const { ctx, err } = useCtx(); const now = useNow();
  const [game, setGame] = useState<DataGame>('power655'); const [n, setN] = useState(30);
  const [draws, setDraws] = useState<Draw[] | null>(null); const [v, setV] = useState(0); const [member, setMember] = useState(false);
  useEffect(() => { if (ctx?.user) supabase.rpc('vietlott_is_member').then(({ data }) => setMember(data === true)); }, [ctx?.user]);

  useEffect(() => {
    let live = true; setDraws(null);
    (async () => {
      const { data } = await supabase.from('vietlott_draws').select('draw_id,draw_date,draw_at,numbers,status').eq('game', game).order('draw_id', { ascending: false }).limit(n);
      if (live) setDraws(data ?? []);
    })();
    return () => { live = false; };
  }, [game, n, v]);

  if (err) return <p className="notice is-error" role="alert"><Icon name="alert" /><span>Không tải được dữ liệu: {err}</span></p>;
  const missing = ctx && game !== 'bingo18' ? missingDraws(game, ctx.last[game], now) : [];

  return (
    <div data-game={game}>
      <h1>Kết quả</h1>
      <div className="chips" role="group" aria-label="Trò chơi" style={{ marginTop: 'var(--space-md)' }}>
        {DATA_GAMES.map((g) => <button key={g} type="button" data-game={g} aria-pressed={game === g} onClick={() => setGame(g)}>{GAMES[g].name}{g === 'max3d' ? ' và 3D+' : ''}</button>)}
      </div>
      <div className="page-head" style={{ marginTop: 'var(--space-lg)' }}>
        <h2 style={{ marginTop: 0 }}><span className="game lg">{GAMES[game].name}</span></h2>
        <label className="field" style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 'var(--space-xs)' }}><span>Số kỳ</span>
          <select className="input w-s" value={n} onChange={(e) => setN(Number(e.target.value))}>{[30, 100, 300].map((x) => <option key={x}>{x}</option>)}</select>
        </label>
      </div>
      {draws?.[0] && (
        <section className="next latest" key={`${game}_${draws[0].draw_id}`} aria-label="Kỳ mới nhất">
          <div className="next__info">
            <span className="next__t">Kỳ {fmtId(game, draws[0].draw_id)}, quay {fmtVN(Date.parse(draws[0].draw_at))}</span>
            {draws[0].status === 'conflict' ? <span className="tag wait">{PENDING}</span> : <ResultBalls game={game} r={draws[0].numbers} />}
          </div>
        </section>
      )}
      <div className="scroll fold" style={{ marginTop: 'var(--space-sm)' }}>
        <table>
          <thead><tr><th>Kỳ</th><th>Quay</th><th>Kết quả</th></tr></thead>
          <tbody>
            {missing.map((m) => <tr key={m.key} className="dim"><td className="num nowrap" data-l="Kỳ">{fmtId(game, m.expectedId)} dự kiến</td><td className="num nowrap" data-l="Quay">{fmtVN(m.drawAt)}</td><td data-l="Kết quả"><span className="tag open">chưa có kết quả</span></td></tr>)}
            {draws === null ? <tr><td colSpan={3} className="meta">Đang tải…</td></tr> : draws.length === 0 ? <tr><td colSpan={3} className="meta">Chưa có kết quả {GAMES[game].name}.</td></tr> : draws.map((d) => (
              <tr key={d.draw_id}>
                <td className="num nowrap" data-l="Kỳ"><strong>{fmtId(game, d.draw_id)}</strong></td>
                <td className="num nowrap" data-l="Quay">{fmtVN(Date.parse(d.draw_at))}</td>
                <td className="num" data-l="Kết quả">{d.status === 'conflict' ? <span className="tag wait">{PENDING}</span> : <ResultBalls game={game} r={d.numbers} mini />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {member && <ManualEntry game={game} onSaved={() => setV((x) => x + 1)} />}
    </div>
  );
}

function ManualEntry({ game, onSaved }: { game: DataGame; onSaved: () => void }) {
  const [id, setId] = useState(''); const [date, setDate] = useState(''); const [text, setText] = useState('');
  const [src, setSrc] = useState<string>(MANUAL_SOURCES[0]); const [msg, setMsg] = useState(''); const [bad, setBad] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const numbers = parseResult(game, text);
    if (!numbers || !Number(id) || !date) { setBad(true); setMsg('Cần số kỳ, ngày và kết quả đúng định dạng; chưa lưu.'); return; }
    const { error } = await supabase.from('vietlott_draw_sources').insert({ game, draw_id: Number(id), source: src, numbers, draw_date: date });
    setBad(!!error);
    if (error) setMsg(error.code === '23505' ? `Kỳ #${id} đã có kết quả từ nguồn ${src}.` : error.message);
    else { setMsg(`Đã lưu kỳ #${id} với nguồn ${src}. Lần đồng bộ kế tiếp sẽ đối chiếu và cập nhật trạng thái.`); setText(''); onSaved(); }
  }
  return (
    <form className="section" onSubmit={save}>
      <h2>Nhập kết quả từ nguồn chính thức</h2>
      <p className="meta">Kết quả nhập tay là một nguồn nữa, không ghi đè: nếu khác các bản cào, kỳ đó thành “nguồn mâu thuẫn”. {RESULT_HINT[game]}.</p>
      <div className="form">
        <label className="field"><span>Số kỳ</span><input className="input num" inputMode="numeric" value={id} onChange={(e) => setId(e.target.value)} /></label>
        <label className="field"><span>Ngày quay</span><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="field"><span>Nguồn</span><select className="input" value={src} onChange={(e) => setSrc(e.target.value)}>{MANUAL_SOURCES.map((s) => <option key={s}>{s}</option>)}</select></label>
      </div>
      <label className="field" style={{ marginTop: 'var(--space-sm)' }}><span>Kết quả ({GAMES[game].name})</span><input className="input num" value={text} onChange={(e) => setText(e.target.value)} placeholder={RESULT_HINT[game].split(': ')[1] ?? ''} /></label>
      <div className="done" style={{ marginTop: 'var(--space-md)' }}><button className="btn ghost" type="submit">Lưu kết quả</button></div>
      {msg && <p className={`notice ${bad ? 'is-error' : 'is-ok'}`} role="status"><Icon name={bad ? 'alert' : 'check'} /><span>{msg}</span></p>}
    </form>
  );
}

/** A draw's numbers as the ticket shows them: balls for the lotto games and Bingo18, printed stubs for Max 3D tiers. */
function ResultBalls({ game, r, mini = false }: { game: DataGame; r: any[]; mini?: boolean }) {
  const cls = `balls${mini ? ' mini' : ''}`; const b = (n: number | string, i: number, sp = false) => <span key={i} className={`ball${sp ? ' special' : ''}`} style={{ '--i': i } as React.CSSProperties}>{sp && <small>ĐB</small>}{typeof n === 'number' ? pad(n) : n}</span>;
  if (game === 'power655') return <div className={cls}>{r.slice(0, 6).map((n, i) => b(n, i))}{b(r[6], 6, true)}</div>;
  if (game === 'mega645') return <div className={cls}>{r.map((n, i) => b(n, i))}</div>;
  if (game === 'lotto535') return <div className={cls}>{r.slice(0, 5).map((n, i) => b(n, i))}{b(r[5], 5, true)}</div>;
  if (game === 'bingo18') return <div className={cls}>{r.map((n, i) => b(String(n), i))}<span className="cap">tổng {r[0] + r[1] + r[2]}</span></div>;
  if (mini) return <span className="result">{resText(game, r)}</span>;
  const tier = (l: string, a: number, z: number) => <div className={`tier${a ? ' sm' : ''}`}><span className="cap">{l}</span><div className="balls">{r.slice(a, z).map((n, i) => <span key={i} className="stub">{n}</span>)}</div></div>;
  return <div className="tiers">{tier('Đặc biệt', 0, 2)}{tier('Nhất', 2, 6)}{tier('Nhì', 6, 12)}{tier('Ba', 12, 20)}</div>;
}
