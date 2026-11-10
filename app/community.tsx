'use client';
// Shared wins (Kết quả, "Cả nhà trúng thưởng") and the next draws (guest dashboard). Data from vietlott_feed and the schedule.
import { useState } from 'react';
import { GAMES, addDays, expectedIdForSlot, slotsBetween, vnDate } from '@/lib/schedule';
import { cheer, fmtId, fmtMoney, fmtVN, jackpotText, jackpotsAt, type Ctx } from '@/lib/app';
import { openAuth } from './hooks';
import { Icon } from './icons';
import { Clock } from './clock';

/** The newest wins people chose to share ("Chia sẻ khi trúng" in Thiết lập), with 🎉: one per signed-in person; guests get
 *  the sign-in modal. Nothing at all until someone has shared a win. */
export function Wins({ ctx, reload }: { ctx: Ctx; reload: () => void }) {
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const wins = ctx.feed.filter((f) => f.kind === 'win').slice(0, 5);
  if (!wins.length) return null;
  async function toggle(key: string, on: boolean) {
    if (!ctx.user) return openAuth();
    setBusy(key); setErr('');
    try { await cheer(key, on); await reload(); } catch (e) { setErr((e as Error).message); }
    setBusy('');
  }
  return (
    <section className="section" aria-labelledby="wins-h">
      <h2 id="wins-h">Cả nhà trúng thưởng</h2>
      <ul className="feed">
        {wins.map((f) => (
          <li key={f.key} data-game={f.game}>
            <div className="feed__body">
              <span className="game">{GAMES[f.game].name}</span>
              <span><strong>{f.nickname}</strong> trúng {(f.prize_label ?? 'giải').replace(/^Trúng\s+/i, '')} kỳ {fmtId(f.game, f.draw_id)}: <span className="num">{fmtMoney(f.amount)}</span></span>
            </div>
            <button className="btn ghost sm cheer" type="button" aria-pressed={f.mine} disabled={busy === f.key} aria-label={`Chúc mừng, ${f.cheers} lượt`} onClick={() => toggle(f.key, !f.mine)}>
              <span aria-hidden="true">🎉</span><span className="num">{f.cheers}</span>
            </button>
          </li>
        ))}
      </ul>
      {err && <p className="notice is-error" role="alert"><Icon name="alert" /><span>{err}</span></p>}
    </section>
  );
}

/** Next draw of each jackpot game, soonest first. */
export function upcoming(ctx: Ctx, now: number) {
  const jk = jackpotsAt(ctx)(now); const today = vnDate(now);
  return (['power655', 'mega645', 'lotto535', 'max3d', 'max3dpro'] as const).map((g) => {
    const slot = slotsBetween(g, today, addDays(today, 7)).find((s) => s.drawAt > now)!;
    const l = ctx.last[g]; const id = expectedIdForSlot(g, slot.date, slot.ti, l ? { id: l.draw_id, date: l.draw_date } : null);
    return { g, slot, id, jt: jackpotText(g, jk) };
  }).sort((a, b) => a.slot.drawAt - b.slot.drawAt);
}

export function Upcoming({ ctx, now, from = 0 }: { ctx: Ctx; now: number; from?: number }) {
  const rows = upcoming(ctx, now).slice(from);
  return (
    <section aria-labelledby="up-h">
      <h2 id="up-h">Kỳ sắp quay</h2>
      <ul className="sync up">
        {rows.map(({ g, slot, id, jt }) => (
          <li key={g} data-game={g}><span className="game">{GAMES[g].name}</span><span>Kỳ {fmtId(g, id)} quay {fmtVN(slot.drawAt)}{jt ? `, ${jt.replaceAll('Jackpot', 'jackpot')}` : ''}</span><Clock ms={slot.drawAt - now} /></li>
        ))}
        <li data-game="bingo18"><span className="game">{GAMES.bingo18.name}</span><span>quay mỗi 6 phút từ 06:06 đến 21:54</span></li>
      </ul>
    </section>
  );
}
