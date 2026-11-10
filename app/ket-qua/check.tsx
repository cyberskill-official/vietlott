'use client';
// "Dò vé": any ticket (paper, bought for someone, not in the plan) against one of the last 30 draws of its game.
// For everyone, guests too; nothing is saved. Prize rules: lib/prizes.ts (same as the crawler's settlement).
// "Dò với mọi kỳ" (bộ số ruột): the same numbers on every draw ever stored (Bingo18: the newest 5.000), against 20
// random picks on the same draws (historyCheck in lib/backtest.ts).
import { useEffect, useState } from 'react';
import { GAMES, GAME_ORDER, dataGameOf } from '@/lib/schedule';
import type { GameCode, Pick } from '@/lib/picks';
import { settle, type Prize } from '@/lib/prizes';
import { PICK_HINT, fmtId, fmtMoney, fmtVN, parsePicks, parseSmsDrawId, parseSmsGame, supabase } from '@/lib/app';
import { historyCheck, type BtDraw } from '@/lib/backtest';
import { Balls, ResultBalls, hitsOf } from '../balls';
import { Fireworks, shareWinCard } from '../fireworks';
import { Icon } from '../icons';

type Draw = { draw_id: number; draw_at: string; numbers: any[] };
const afterTax = (v: number) => (v <= 20_000_000 ? v : Math.round(v - 0.1 * (v - 20_000_000)));

export function Check() {
  const [game, setGame] = useState<GameCode>('power655'); const [draws, setDraws] = useState<Draw[]>([]); const [id, setId] = useState<number | null>(null);
  const [text, setText] = useState(''); const [err, setErr] = useState(''); const [res, setRes] = useState<{ picks: { pick: Pick; prize: Prize }[]; d: Draw } | null>(null);
  const [hist, setHist] = useState<(ReturnType<typeof historyCheck> & { first: string; last: string }) | null>(null); const [busy, setBusy] = useState(false);
  const [fwKey, setFwKey] = useState(0); const [shareMsg, setShareMsg] = useState('');
  async function checkAll() {
    const gTarget = parseSmsGame(text) ?? game;
    if (gTarget !== game) setGame(gTarget);
    const picks = parsePicks(gTarget, text), pick = picks?.[0] ?? null; if (!pick) return setErr(`Số chưa đúng: cần ${PICK_HINT[gTarget]}.`);
    setErr(''); setRes(null); setHist(null); setShareMsg(''); setBusy(true);
    try {
      const g = dataGameOf(gTarget), all: BtDraw[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('vietlott_draws').select('draw_id,draw_date,draw_at,numbers,prizes').eq('game', g).neq('status', 'conflict').order('draw_id', { ascending: false }).range(from, from + 999);
        if (error) throw new Error(error.message);
        all.push(...(data ?? []).map((d) => ({ ...d, draw_at: Date.parse(d.draw_at) })));
        if ((data?.length ?? 0) < 1000 || (g === 'bingo18' && all.length >= 5000)) break;
      }
      setHist({ ...historyCheck(gTarget, pick, all), first: all[all.length - 1]?.draw_date ?? '', last: all[0]?.draw_date ?? '' });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  useEffect(() => {
    let live = true; setRes(null); setErr(''); setHist(null); setShareMsg('');
    supabase.from('vietlott_draws').select('draw_id,draw_at,numbers').eq('game', dataGameOf(game)).neq('status', 'conflict').order('draw_id', { ascending: false }).limit(30)
      .then(({ data }) => {
        if (!live) return;
        const rows = data ?? [];
        setDraws(rows);
        const smsDid = parseSmsDrawId(text);
        setId((smsDid != null && rows.some((x) => x.draw_id === smsDid) ? smsDid : rows[0]?.draw_id) ?? null);
      });
    return () => { live = false; };
  }, [game]); // eslint-disable-line react-hooks/exhaustive-deps
  function updateText(next: string) {
    setText(next); setRes(null); setHist(null); setShareMsg('');
    const gSms = parseSmsGame(next);
    if (gSms && gSms !== game) { setDraws([]); setId(null); setGame(gSms); return; }
    const smsDid = parseSmsDrawId(next);
    if (smsDid != null && draws.some((x) => x.draw_id === smsDid)) setId(smsDid);
  }
  function check() {
    const picks = parsePicks(game, text);
    if (!picks) return setErr(`Số chưa đúng: cần ${PICK_HINT[game]} (nhiều dãy cách nhau bằng dấu ; hoặc dán từ SMS).`);
    const smsDid = parseSmsDrawId(text);
    const d = (smsDid != null ? draws.find((x) => x.draw_id === smsDid) : undefined) ?? draws.find((x) => x.draw_id === id);
    if (!d) return;
    if (smsDid != null && d.draw_id === smsDid && id !== smsDid) setId(smsDid);
    setErr(''); setShareMsg(''); setFwKey((k) => k + 1);
    setRes({ d, picks: picks.map((pick) => ({ pick, prize: settle(game, pick, d.numbers) })) });
  }
  const g = dataGameOf(game), wonPicks = res?.picks.filter((p) => p.prize.amount !== 0) ?? [], won = wonPicks.length > 0;
  const totalRule = wonPicks.reduce((a, p) => a + (p.prize.amount ?? 0), 0);
  const got = wonPicks.reduce((a, p) => a + (p.prize.amount != null && p.prize.amount > 0 ? afterTax(p.prize.amount) : 0), 0);
  const hasJackpotSplit = wonPicks.some((p) => p.prize.amount == null);
  const bestWon = wonPicks.reduce<(typeof wonPicks)[number] | null>((b, p) => (!b || (p.prize.amount ?? Infinity) > (b.prize.amount ?? Infinity) ? p : b), null);
  return (
    <section className="section check" aria-labelledby="check-h">
      <h2 id="check-h">Dò vé</h2>
      <p className="meta">Dò bất kỳ vé nào (1 dãy, nhiều dãy A–F cách nhau bằng dấu ; hoặc dán tin nhắn SMS Vietlott). Không lưu lại gì.</p>
      <form className="check__form" onSubmit={(e) => { e.preventDefault(); check(); }}>
        <label className="field"><span>Trò chơi</span>
          <select className="input" value={game} onChange={(e) => { setGame(e.target.value as GameCode); setText(''); }}>
            {[...GAME_ORDER].reverse().map((x) => <option key={x} value={x}>{GAMES[x].name}</option>)}
          </select></label>
        <label className="field"><span>Kỳ quay</span>
          <select className="input" value={id ?? ''} onChange={(e) => { setId(Number(e.target.value)); setRes(null); setShareMsg(''); }}>
            {draws.map((d, i) => <option key={d.draw_id} value={d.draw_id}>{fmtId(g, d.draw_id)}, {fmtVN(Date.parse(d.draw_at)).slice(0, 16)}{i === 0 ? ' (mới nhất)' : ''}</option>)}
          </select></label>
        <label className="field check__nums"><span>Số trên vé</span>
          <input className="input num" inputMode="numeric" value={text} placeholder={PICK_HINT[game]}
            onPaste={(e) => {
              const clip = e.clipboardData?.getData('text');
              if (clip && /[\r\n]/.test(clip)) {
                e.preventDefault();
                updateText(clip.trim().replace(/\s*[\r\n]+\s*/g, ' ; '));
              }
            }}
            onChange={(e) => updateText(e.target.value)} /></label>
        <div className="check__btns">
          <button className="btn" type="submit" disabled={!draws.length || !text.trim()}>Dò</button>
          <button className="btn ghost" type="button" disabled={busy || !text.trim()} onClick={checkAll}>{busy ? 'Đang dò…' : 'Dò với mọi kỳ'}</button>
        </div>
      </form>
      {err && <p className="notice is-error" role="alert"><Icon name="alert" /><span>{err}</span></p>}
      {hist && <History h={hist} game={game} />}
      {res && (
        <div className={`check__res${won ? ' is-win' : ''}`} data-game={game} onClick={won ? () => setFwKey((k) => k + 1) : undefined}>
          {won && <Fireworks replayKey={fwKey} />}
          {res.picks.length === 1 ? (
            <div className="check__row"><span className="meta">Vé của bạn</span><Balls pick={res.picks[0].pick} mini hit={hitsOf(g, res.d.numbers)} /></div>
          ) : (
            res.picks.map((p, i) => (
              <div key={i} className="check__row">
                <span className="meta">Dãy {'ABCDEF'[i] ?? i + 1}</span>
                <Balls pick={p.pick} mini hit={hitsOf(g, res.d.numbers)} />
                {p.prize.amount !== 0 && <span className="tag win">{p.prize.label.replace(/^Trúng /, '')}{p.prize.amount ? ` · ${fmtMoney(p.prize.amount)}` : ''}</span>}
              </div>
            ))
          )}
          <div className="check__row"><span className="meta">Kỳ {fmtId(g, res.d.draw_id)} ra</span><ResultBalls game={g} r={res.d.numbers} mini /></div>
          <div className="check__foot" role="status" aria-live="polite">
            <p className={`check__verdict ${won ? 'is-win' : ''}`}>
              {won && <span aria-hidden="true">🎉 </span>}
              {res.picks.length === 1 ? (
                res.picks[0].prize.amount === 0 ? 'Không trúng.'
                : res.picks[0].prize.amount == null ? `${res.picks[0].prize.label}! Tiền thưởng chia đều cho những người cùng trúng; xem số tiền ở bảng giải của kỳ này.`
                : `Trúng ${res.picks[0].prize.label.replace(/^Trúng /, '')}: ${fmtMoney(res.picks[0].prize.amount)}${res.picks[0].prize.amount > 20_000_000 ? ` (sau thuế còn khoảng ${fmtMoney(afterTax(res.picks[0].prize.amount))})` : ''}.`
              ) : (
                !won ? `Cả ${res.picks.length} dãy đều không trúng.`
                : hasJackpotSplit ? `Trúng ${wonPicks.length}/${res.picks.length} dãy (${wonPicks.map((p) => p.prize.label.replace(/^Trúng /, '')).join(', ')})! Tiền thưởng chia đều cho những người cùng trúng.`
                : `Trúng ${wonPicks.length}/${res.picks.length} dãy (${wonPicks.map((p) => p.prize.label.replace(/^Trúng /, '')).join(', ')}): tổng ${fmtMoney(totalRule)}${got < totalRule ? ` (sau thuế còn khoảng ${fmtMoney(got)})` : ''}.`
              )}
            </p>
            {won && bestWon && (
              <button className="linkish tk__share" type="button" onClick={async (e) => {
                e.stopPropagation(); setShareMsg('');
                const msg = await shareWinCard({ id: `${game}-${res.d.draw_id}`, game, drawId: res.d.draw_id, at: Date.parse(res.d.draw_at), pick: bestWon.pick, label: wonPicks.length > 1 ? `${wonPicks.length} dãy trúng (${bestWon.prize.label.replace(/^Trúng /, '')})` : bestWon.prize.label, got });
                if (msg) setShareMsg(msg);
              }}><Icon name="upload" />Khoe vé trúng</button>
            )}
          </div>
          {shareMsg && <p className="meta tk__note" role="status">{shareMsg}</p>}
        </div>
      )}
    </section>
  );
}

/** The result of "Dò với mọi kỳ": what the numbers would have won on every draw, set against random numbers. */
function History({ h, game }: { h: ReturnType<typeof historyCheck> & { first: string; last: string }; game: GameCode }) {
  const d = (x: string) => x.split('-').reverse().join('/'), per = (v: number) => fmtMoney(Math.round((v / h.spent) * 1000) * 10);
  const where = h.got > h.others.max ? 'cao hơn cả 20 bộ số ngẫu nhiên. Đó là may mắn trong quá khứ: kỳ sau mọi bộ số vẫn có cơ hội như nhau.'
    : h.got < h.others.min ? 'thấp hơn cả 20 bộ số ngẫu nhiên, nhưng kỳ sau nó vẫn có cơ hội như mọi bộ số khác.'
    : 'nằm trong khoảng của các bộ số ngẫu nhiên: bộ số ruột không trúng nhiều hơn số bất kỳ.';
  const won = Object.entries(h.won).sort((a, b) => a[1] - b[1]);
  return (
    <div className="check__res check__hist" data-game={game}>
      <p>Nếu mua bộ số này ở cả <b className="num">{h.n.toLocaleString('vi-VN')}</b> kỳ {GAMES[game].name} (từ {d(h.first)} đến {d(h.last)}): chi <b className="num">{fmtMoney(h.spent)}</b>, nhận <b className="num">{fmtMoney(h.got)}</b> ({per(h.got)} mỗi 10.000 đ).</p>
      <p className="meta">{won.length ? `Trúng: ${won.map(([l, n]) => `${l.replace(/^Trúng /, '')} ${n} lần`).join(', ')}.` : 'Chưa trúng lần nào.'}{h.best ? ` Lớn nhất: ${h.best.label.replace(/^Trúng /, '')} ${fmtMoney(h.best.amount)}, ngày ${d(h.best.draw.draw_date)}.` : ''}</p>
      <p className="meta">20 bộ số ngẫu nhiên trên cùng các kỳ nhận từ {fmtMoney(h.others.min)} đến {fmtMoney(h.others.max)} (trung bình {per(h.others.mean)} mỗi 10.000 đ). Bộ số của bạn {where}</p>
    </div>
  );
}
