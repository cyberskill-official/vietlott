'use client';
// Next draws schedule helper (guest dashboard). Reads only public draw schedule & jackpots.
import { type Ctx, jackpotsAt, jackpotText } from '@/lib/app';
import {
  addDays,
  expectedIdForSlot,
  slotsBetween,
  vnDate,
} from '@/lib/schedule';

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
