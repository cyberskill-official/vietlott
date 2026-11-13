'use client';
// Next draws schedule widget (guest dashboard). Reads only public draw schedule & jackpots.
import { type Ctx, fmtId, fmtVN, jackpotsAt, jackpotText } from '@/lib/app';
import {
  addDays,
  expectedIdForSlot,
  GAMES,
  slotsBetween,
  vnDate,
} from '@/lib/schedule';
import { Clock } from './clock';

/** Next draw of each jackpot game, soonest first. */
export function upcoming(ctx: Ctx, now: number) {
  const jk = jackpotsAt(ctx)(now);
  const today = vnDate(now);
  return (['power655', 'mega645', 'lotto535', 'max3d', 'max3dpro'] as const)
    .map((g) => {
      const slot = slotsBetween(g, today, addDays(today, 7)).find(
        (s) => s.drawAt > now,
      );
      if (!slot) return null;
      const l = ctx.last[g];
      const id = expectedIdForSlot(
        g,
        slot.date,
        slot.ti,
        l ? { id: l.draw_id, date: l.draw_date } : null,
      );
      return { g, slot, id, jt: jackpotText(g, jk) };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.slot.drawAt - b.slot.drawAt);
}

export function Upcoming({
  ctx,
  now,
  from = 0,
}: {
  ctx: Ctx;
  now: number;
  from?: number;
}) {
  const rows = upcoming(ctx, now).slice(from);
  return (
    <section aria-labelledby="up-h">
      <h2 id="up-h">Kỳ sắp quay</h2>
      <ul className="sync up">
        {rows.map(({ g, slot, id, jt }) => (
          <li key={g} data-game={g}>
            <span className="game">{GAMES[g].name}</span>
            <span>
              Kỳ {fmtId(g, id)} quay {fmtVN(slot.drawAt)}
              {jt ? `, ${jt.replaceAll('Jackpot', 'jackpot')}` : ''}
            </span>
            <Clock target={slot.drawAt} />
          </li>
        ))}
        <li data-game="bingo18">
          <span className="game">{GAMES.bingo18.name}</span>
          <span>quay mỗi 6 phút từ 06:06 đến 21:54</span>
        </li>
      </ul>
    </section>
  );
}
