'use client';
// "Dò vé": any ticket (paper, bought for someone, not in the plan) against one of the last 30 draws of its game.
// For everyone, guests too; nothing is saved. Prize rules: lib/prizes.ts (same as the crawler's settlement).
import { useEffect, useState } from 'react';
import { GAMES, GAME_ORDER, dataGameOf } from '@/lib/schedule';
import type { GameCode, Pick } from '@/lib/picks';
import { settle, type Prize } from '@/lib/prizes';
import { PICK_HINT, fmtId, fmtMoney, fmtVN, parsePick, supabase } from '@/lib/app';
import { Balls, ResultBalls, hitsOf } from '../balls';
import { Icon } from '../icons';

type Draw = { draw_id: number; draw_at: string; numbers: any[] };
const afterTax = (v: number) => (v <= 20_000_000 ? v : Math.round(v - 0.1 * (v - 20_000_000)));

export function Check() {
  const [game, setGame] = useState<GameCode>('power655'); const [draws, setDraws] = useState<Draw[]>([]); const [id, setId] = useState<number | null>(null);
  const [text, setText] = useState(''); const [err, setErr] = useState(''); const [res, setRes] = useState<{ pick: Pick; d: Draw; prize: Prize } | null>(null);
  useEffect(() => {
    let live = true; setRes(null); setErr('');
    supabase.from('vietlott_draws').select('draw_id,draw_at,numbers').eq('game', dataGameOf(game)).neq('status', 'conflict').order('draw_id', { ascending: false }).limit(30)
      .then(({ data }) => { if (live) { setDraws(data ?? []); setId(data?.[0]?.draw_id ?? null); } });
    return () => { live = false; };
  }, [game]);
  function check() {
    const pick = parsePick(game, text), d = draws.find((x) => x.draw_id === id);
    if (!pick) return setErr(`Số chưa đúng: cần ${PICK_HINT[game]}.`);
    if (!d) return;
    setErr(''); setRes({ pick, d, prize: settle(game, pick, d.numbers) });
  }
  const g = dataGameOf(game);
  return (
    <section className="section check" aria-labelledby="check-h">
      <h2 id="check-h">Dò vé</h2>
      <p className="meta">Dò bất kỳ vé nào, kể cả vé giấy. Không lưu lại gì.</p>
      <form className="check__form" onSubmit={(e) => { e.preventDefault(); check(); }}>
        <label className="field"><span>Trò chơi</span>
          <select className="input" value={game} onChange={(e) => { setGame(e.target.value as GameCode); setText(''); }}>
            {[...GAME_ORDER].reverse().map((x) => <option key={x} value={x}>{GAMES[x].name}</option>)}
          </select></label>
        <label className="field"><span>Kỳ quay</span>
          <select className="input" value={id ?? ''} onChange={(e) => { setId(Number(e.target.value)); setRes(null); }}>
            {draws.map((d, i) => <option key={d.draw_id} value={d.draw_id}>{fmtId(g, d.draw_id)}, {fmtVN(Date.parse(d.draw_at)).slice(0, 16)}{i === 0 ? ' (mới nhất)' : ''}</option>)}
          </select></label>
        <label className="field check__nums"><span>Số trên vé</span>
          <input className="input num" inputMode="numeric" value={text} placeholder={PICK_HINT[game]} onChange={(e) => { setText(e.target.value); setRes(null); }} /></label>
        <button className="btn" type="submit" disabled={!draws.length || !text.trim()}>Dò</button>
      </form>
      {err && <p className="notice is-error" role="alert"><Icon name="alert" /><span>{err}</span></p>}
      {res && (
        <div className="check__res" data-game={game}>
          <div className="check__row"><span className="meta">Vé của bạn</span><Balls pick={res.pick} mini hit={hitsOf(g, res.d.numbers)} /></div>
          <div className="check__row"><span className="meta">Kỳ {fmtId(g, res.d.draw_id)} ra</span><ResultBalls game={g} r={res.d.numbers} mini /></div>
          <p className={`check__verdict ${res.prize.amount === 0 ? '' : 'is-win'}`}>
            {res.prize.amount === 0 ? 'Không trúng.'
              : res.prize.amount == null ? `${res.prize.label}! Tiền thưởng chia đều cho những người cùng trúng; xem số tiền ở bảng giải của kỳ này.`
              : `Trúng ${res.prize.label.replace(/^Trúng /, '')}: ${fmtMoney(res.prize.amount)}${res.prize.amount > 20_000_000 ? ` (sau thuế còn khoảng ${fmtMoney(afterTax(res.prize.amount))})` : ''}.`}
          </p>
        </div>
      )}
    </section>
  );
}
