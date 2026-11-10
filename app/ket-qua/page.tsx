'use client';
import { useEffect, useMemo, useState } from 'react';
import { GAMES } from '@/lib/schedule';
import { DATA_GAMES, spokenResult, fmtId, fmtVN, missingDraws, supabase, ledger, type DataGame } from '@/lib/app';
import { MyTickets } from './mine';
import { Check } from './check';
import { Wins } from '../community';
import { useCtx, useNow } from '../hooks';
import { Icon } from '../icons';
import { ResultBalls } from '../balls';
import { SpeakButton } from '../speak';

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
  const led = useMemo(() => (ctx?.user ? ledger(ctx, now) : null), [ctx, now]);

  useEffect(() => {
    let live = true; setBusy(true);
    (async () => {
      let q = supabase.from('vietlott_draws').select('draw_id,draw_date,draw_at,numbers,status').eq('game', game).order('draw_id', { ascending: false }).limit(PAGE);
      if (before != null) q = q.lt('draw_id', before);
      const { data } = await q; if (!live) return;
      const rows = data ?? []; setDraws((d) => (before == null ? rows : [...(d ?? []), ...rows])); setEnd(rows.length < PAGE); setBusy(false);
    })();
    return () => { live = false; };
  }, [game, before, ctx?.lastSync]);

  // opened from the "Dò vé" shortcut (manifest): scroll there once Vé của tôi above it has loaded and stopped moving it
  useEffect(() => { if (ctx && location.hash === '#check-h') requestAnimationFrame(() => document.getElementById('check-h')?.scrollIntoView({ block: 'start' })); }, [!!ctx]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <p className="notice is-error" role="alert"><Icon name="alert" /><span>Không tải được dữ liệu: {err}</span></p>;
  const missing = ctx && game !== 'bingo18' ? missingDraws(game, ctx.last[game], now) : [];

  return (
    <div data-game={game}>
      {ctx?.user && <MyTickets ctx={ctx} reload={reload} now={now} led={led ?? undefined} />}
      {ctx && <Wins ctx={ctx} reload={reload} />}
      <Check />
      <h2 id="draws-h">Kết quả các kỳ quay</h2>
      <p className="meta">Hệ thống tự lấy kết quả mới mỗi 30 phút sau giờ quay{ctx?.lastSync ? `, lần gần nhất: ${fmtVN(Date.parse(ctx.lastSync))}` : ''}.</p>
      <div className="chips" role="group" aria-label="Trò chơi" style={{ marginTop: 'var(--space-sm)' }}>
        {DATA_GAMES.map((g) => <button key={g} type="button" data-game={g} aria-pressed={game === g} onClick={() => { if (g !== game) setDraws(null); setGame(g); setBefore(null); }}>{GAMES[g].name}{g === 'max3d' ? ', 3D+' : ''}</button>)}
      </div>
      {draws?.[0] && (
        <section className="next latest" key={`${game}_${draws[0].draw_id}`} aria-label="Kỳ mới nhất">
          <div className="next__info">
            <span className="next__t latest__head">Mới nhất: kỳ {fmtId(game, draws[0].draw_id)}, quay {fmtVN(Date.parse(draws[0].draw_at))} <SpeakButton text={() => spokenResult(game, draws[0].draw_id, draws[0].numbers)} label="Đọc to kết quả" /></span>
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
