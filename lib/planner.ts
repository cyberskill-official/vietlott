// Monthly budget plan (handoff §4.2). Port of reference/ui.js eligibleSlots / pickEven / monthPlan / plannedSlots.
import type { GameCode } from './picks.ts';
import { GAMES, addDays, bingoSlotFor, minutesOf, pad, slotsBetween, vnDate, vnParts, type Slot } from './schedule.ts';

export type PlanSettings = { budget: number; buyTime: string; plan: Partial<Record<GameCode, { on: boolean; target?: number | null }>> };
export const PRIORITY: GameCode[] = ['bingo18', 'max3d', 'max3dpro', 'power655', 'mega645', 'lotto535', 'max3dplus'];
export const DEFAULT_PLAN: PlanSettings['plan'] = {
  bingo18: { on: true, target: null }, max3d: { on: true, target: null }, max3dpro: { on: true, target: null }, power655: { on: true, target: null },
  mega645: { on: true, target: null }, lotto535: { on: true, target: null }, max3dplus: { on: false, target: null },
};

const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Every slot in the month that the single daily buying session (buyTime) can still buy: sale closes ≥ buyTime + 2 min. */
export function eligibleSlots(game: GameCode, y: number, m: number, buyTime: string): Slot[] {
  const first = `${y}-${pad(m)}-01`, last = `${y}-${pad(m)}-${pad(lastDay(y, m))}`;
  if (game === 'bingo18') { const out: Slot[] = []; for (let d = first; d <= last; d = addDays(d, 1)) out.push(bingoSlotFor(d, buyTime)); return out; }
  const buy = minutesOf(buyTime);
  return slotsBetween(game, first, last).filter((s) => { const p = vnParts(s.closeAt); return p.h * 60 + p.mi >= buy + 2; });
}

/** n items spread evenly over list. */
export function pickEven<T>(list: T[], n: number): T[] {
  if (n >= list.length) return list.slice();
  return Array.from({ length: n }, (_, i) => list[Math.floor(((i + 0.5) * list.length) / n)]);
}

export type MonthPlan = { y: number; m: number; total: number; cost: number; loss: number; games: Partial<Record<GameCode, { slots: Slot[]; eligible: number; n: number }>> };

export function monthPlan(y: number, m: number, s: PlanSettings): MonthPlan {
  let remaining = Math.max(0, Math.floor((s.budget || 0) / 10000));
  const plan: MonthPlan = { y, m, total: 0, cost: 0, loss: 0, games: {} };
  for (const g of PRIORITY) {
    const ps = s.plan[g]; if (!ps?.on) continue;
    const E = eligibleSlots(g, y, m, s.buyTime);
    const n = Math.max(0, Math.min(ps.target ?? E.length, E.length, remaining)); remaining -= n;
    plan.games[g] = { slots: pickEven(E, n), eligible: E.length, n };
    plan.total += n; plan.cost += n * GAMES[g].stake; plan.loss += n * GAMES[g].stake * (1 - GAMES[g].rtp);
  }
  return plan;
}

/** Settings in force per month: the latest history entry dated on or before the month's last day; before any entry, the earliest one. */
export type SettingsHistory = { effective_from: string; settings: PlanSettings }[];
export function settingsFor(history: SettingsHistory, y: number, m: number, fallback: PlanSettings): PlanSettings {
  if (!history.length) return fallback;
  const end = `${y}-${pad(m)}-${pad(lastDay(y, m))}`;
  const inForce = history.filter((h) => h.effective_from <= end).sort((a, b) => (a.effective_from < b.effective_from ? 1 : -1))[0];
  return inForce?.settings ?? history.slice().sort((a, b) => (a.effective_from < b.effective_from ? -1 : 1))[0].settings;
}

/** Planned slots of one game between two dates (inclusive), across month boundaries; s may resolve settings per month. */
export function plannedSlots(game: GameCode, from: string, to: string, s: PlanSettings | ((y: number, m: number) => PlanSettings)): Slot[] {
  const out: Slot[] = []; let [y, m] = from.split('-').map(Number); const [ey, em] = to.split('-').map(Number);
  while (y < ey || (y === ey && m <= em)) {
    for (const sl of monthPlan(y, m, typeof s === 'function' ? s(y, m) : s).games[game]?.slots ?? []) if (sl.date >= from && sl.date <= to) out.push(sl);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

/** Next planned slot of a game whose sale has not closed yet (what the Today screen shows). */
export function nextPlanned(game: GameCode, nowMs: number, s: PlanSettings): Slot | null {
  const from = vnDate(nowMs);
  return plannedSlots(game, from, addDays(from, 45), s).find((sl) => sl.closeAt > nowMs) ?? null;
}
