'use client';
import { useEffect, useState } from 'react';
import { GAMES, pad } from '@/lib/schedule';
import { DATA_GAMES, fmtId, fmtVN, missingDraws, resText, supabase, type DataGame } from '@/lib/app';
import { MyTickets } from './mine';
import { useCtx, useNow } from '../hooks';
import { Icon } from '../icons';

type Draw = { draw_id: number; draw_date: string; draw_at: string; numbers: any[]; status: string };
/** Sources and verification status are internal (crawler, members' manual entry); a player sees the numbers, or "đang xác minh"
 *  while sources disagree, since the stored numbers of a conflicting draw may be the wrong version. */
const PENDING = 'đang kiểm tra';
const PAGE = 30;

export default function Results() {
  const { ctx, err, reload } = useCtx(); const now = useNow();
  const [game, setGame] = useState<DataGame>('power655');
  /** before: null for the newest page, else load the page older than this draw id and append it ("Xem thêm"). */
  const [before, setBefore] = useState<number | null>(null);
  const [draws, setDraws] = useState<Draw[] | null>(null); const [end, setEnd] = useState(false); const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true; if (before == null) setDraws(null); setBusy(true);
    (async () => {
      let q = supabase.from('vietlott_draws').select('draw_id,draw_date,draw_at,numbers,status').eq('game', game).order('draw_id', { ascending: false }).limit(PAGE);
      if (before != null) q = q.lt('draw_id', before);
      const { data } = await q; if (!live) return;
      const rows = data ?? []; setDraws((d) => (before == null ? rows : [...(d ?? []), ...rows])); setEnd(rows.length < PAGE); setBusy(false);
    })();
    return () => { live = false; };
  }, [game, before]);

  if (err) return <p className="notice is-error" role="alert"><Icon name="alert" /><span>Không tải được dữ liệu: {err}</span></p>;
  const missing = ctx && game !== 'bingo18' ? missingDraws(game, ctx.last[game], now) : [];

  return (
    <div data-game={game}>
      <h1>Kết quả</h1>
      {ctx?.user && <MyTickets ctx={ctx} reload={reload} now={now} />}
      <h2 id="draws-h">Kết quả các kỳ quay</h2>
      <div className="chips" role="group" aria-label="Trò chơi" style={{ marginTop: 'var(--space-sm)' }}>
        {DATA_GAMES.map((g) => <button key={g} type="button" data-game={g} aria-pressed={game === g} onClick={() => { setGame(g); setBefore(null); }}>{GAMES[g].name}{g === 'max3d' ? ' và 3D+' : ''}</button>)}
      </div>
      {draws?.[0] && (
        <section className="next latest" key={`${game}_${draws[0].draw_id}`} aria-label="Kỳ mới nhất">
          <div className="next__info">
            <span className="next__t">Mới nhất: kỳ {fmtId(game, draws[0].draw_id)}, quay {fmtVN(Date.parse(draws[0].draw_at))}</span>
            {draws[0].status === 'conflict' ? <span className="tag wait">{PENDING}</span> : <ResultBalls game={game} r={draws[0].numbers} />}
          </div>
        </section>
      )}
      <ol className="draws" aria-label={`Các kỳ ${GAMES[game].name} trước`}>
        {missing.map((m) => <li key={m.key} className="dim"><span className="draws__id"><strong className="num">{fmtId(game, m.expectedId)}</strong><span className="meta num">{fmtVN(m.drawAt)}</span></span><span className="tag open">chưa có kết quả</span></li>)}
        {draws === null ? <li className="meta">Đang tải…</li> : draws.length === 0 ? <li className="meta">Chưa có kết quả {GAMES[game].name}.</li> : draws.slice(1).map((d) => (
          <li key={d.draw_id}>
            <span className="draws__id"><strong className="num">{fmtId(game, d.draw_id)}</strong><span className="meta num">{fmtVN(Date.parse(d.draw_at))}</span></span>
            {d.status === 'conflict' ? <span className="tag wait">{PENDING}</span> : <ResultBalls game={game} r={d.numbers} mini />}
          </li>
        ))}
      </ol>
      {draws && draws.length > 0 && !end && <button className="btn ghost more-btn" type="button" disabled={busy} onClick={() => setBefore(draws[draws.length - 1].draw_id)}>{busy ? 'Đang tải…' : `Xem thêm ${PAGE} kỳ trước`}</button>}
    </div>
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
