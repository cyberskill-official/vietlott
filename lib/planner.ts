// Monthly budget plan (handoff §4.2). Port of reference/ui.js eligibleSlots / pickEven / monthPlan / plannedSlots.
import type { GameCode } from './picks.ts';
import { GAMES, addDays, bingoSlotFor, minutesOf, msFromVN, pad, slotsBetween, vnDate, vnParts, type Slot } from './schedule.ts';

/** minJackpot (đ): play the game only while its main jackpot is at least this (null = always); splitTickets: tickets on a Lotto 5/35 split draw (default 10). */
export type GamePlan = { on: boolean; target?: number | null; minJackpot?: number | null; splitTickets?: number | null };
/** feePct: payment fee in % of the ticket price (MoMo 3%), counted in cost and budget. */
export type PlanSettings = { budget: number; buyTime: string; feePct?: number; plan: Partial<Record<GameCode, GamePlan>> };
export const PRIORITY: GameCode[] = ['bingo18', 'max3d', 'max3dpro', 'power655', 'mega645', 'lotto535', 'max3dplus'];
export const DEFAULT_PLAN: PlanSettings['plan'] = {
  bingo18: { on: true, target: null }, max3d: { on: true, target: null }, max3dpro: { on: true, target: null }, power655: { on: true, target: null },
  mega645: { on: true, target: null }, lotto535: { on: true, target: null }, max3dplus: { on: false, target: null },
};

const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

// ---- jackpots (from vietlott_sync_runs.summary.jackpots; absent = today's behaviour)
export type Jackpots = {
  at?: number; // crawl time (ms); split_next then applies only to the first 21:00 draw after it. Absent: to every 21:00 draw.
  power655?: { jackpot1: number | null; jackpot2: number | null } | null;
  mega645?: { jackpot: number | null } | null;
  lotto535?: { jackpot: number | null; split_next?: boolean | null } | null;
};
/** Jackpots in force at a moment (the latest crawl at or before it); a plain object means "the same at every moment". */
export type JackpotSource = Jackpots | ((ms: number) => Jackpots | null) | null | undefined;
const jkAt = (jk: JackpotSource, ms: number): Jackpots | null => (typeof jk === 'function' ? jk(ms) : jk) ?? null;
/** The jackpot the minJackpot rule compares against (Power: Jackpot 1). undefined when the game has none or it is unknown. */
export const mainJackpot = (g: GameCode, jk: Jackpots | null | undefined) =>
  (g === 'power655' ? jk?.power655?.jackpot1 : g === 'mega645' ? jk?.mega645?.jackpot : g === 'lotto535' ? jk?.lotto535?.jackpot : null) ?? undefined;

/** Odds (1 in N) of one ticket hitting each jackpot tier.
 *  Power 6/55 Jackpot 1: 1/C(55,6) = 1/28,989,675. Jackpot 2 = 5 of the 6 drawn numbers plus the special number: of the ticket's
 *  6 numbers, 5 must be among the 6 drawn (C(6,5) = 6 ways) and the 6th must be the special number (1 way) → 6/C(55,6) = 1/4,831,612.5.
 *  Mega 6/45: 1/C(45,6) = 1/8,145,060. Lotto 5/35 Độc đắc: 5 of 35 and the special 1–12 → 1/(C(35,5)·12) = 1/3,895,584. */
export const JACKPOT_ODDS = { power655: { jackpot1: 28_989_675, jackpot2: 28_989_675 / 6 }, mega645: { jackpot: 8_145_060 }, lotto535: { jackpot: 324_632 * 12 } } as const;

/** Expected return of one ticket as a fraction of its price: fixed-prize RTP + Σ jackpot / odds / stake.
 *  Gross (before the 10% tax on the part above 10 tr) and ignores sharing a jackpot with other winners; an unknown jackpot adds 0. */
export function expectedReturn(game: GameCode, jk: Jackpots | null | undefined): number {
  let r = GAMES[game].rtp;
  const tiers = JACKPOT_ODDS[game as keyof typeof JACKPOT_ODDS] as Record<string, number> | undefined;
  const j = jk?.[game as keyof Jackpots] as Record<string, number | null | undefined> | null | undefined;
  if (tiers && j) for (const t in tiers) r += (j[t] ?? 0) / tiers[t] / GAMES[game].stake;
  return r;
}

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

/** slots: planned draws incl. released ones (slot.released, not counted in n) and split-draw extras (slot.split, key `${date}T21#n`). */
export type MonthPlan = { y: number; m: number; total: number; cost: number; loss: number; games: Partial<Record<GameCode, { slots: Slot[]; eligible: number; n: number; released: number }>> };

export function monthPlan(y: number, m: number, s: PlanSettings, jk?: JackpotSource): MonthPlan {
  const f = (s.feePct ?? 0) / 100;
  let remaining = Math.max(0, Math.floor((s.budget || 0) / Math.round(10000 * (1 + f))));
  const plan: MonthPlan = { y, m, total: 0, cost: 0, loss: 0, games: {} };
  const E: Partial<Record<GameCode, Slot[]>> = {};
  for (const g of PRIORITY) {
    const ps = s.plan[g]; if (!ps?.on) continue;
    E[g] = eligibleSlots(g, y, m, s.buyTime);
    const n = Math.max(0, Math.min(ps.target ?? E[g]!.length, E[g]!.length, remaining)); remaining -= n;
    plan.games[g] = { slots: pickEven(E[g]!, n), eligible: E[g]!.length, n, released: 0 };
  }

  if (jk) {
    // Jackpot rules (rules, not predictions). Each decision uses the jackpots in force at that draw's sale close, so a draw
    // released yesterday stays released whatever today's jackpot is, and ledger() never calls it "không chơi".
    const releasedAt = (g: GameCode, ms: number) => { const min = s.plan[g]?.minJackpot; const j = mainJackpot(g, jkAt(jk, ms)); return min != null && j != null && j < min; };
    const freed: number[] = []; // sale-close times of released tickets: that budget can only buy draws closing later
    for (const g of PRIORITY) for (const sl of plan.games[g]?.slots ?? []) if (releasedAt(g, sl.closeAt)) { sl.released = true; freed.push(sl.closeAt); }
    freed.sort((a, b) => a - b);
    const take = (t: number) => { // one ticket of budget for a draw closing at t: unallocated budget first, then a released earlier draw
      if (remaining > 0) { remaining--; return true; }
      const i = freed.findIndex((f) => f < t); if (i < 0) return false; freed.splice(i, 1); return true;
    };
    const planned = (g: GameCode, key: string) => plan.games[g]!.slots.some((x) => x.key === key);
    // Split draw: Lotto 5/35 jackpot > 12 tỷ unclaimed → the next 21:00 draw shares the whole pool out. Buy splitTickets on it,
    // paid from free budget first, then from Lotto's own later planned draws (dropped from the end of the month; never past ones).
    const lp = s.plan.lotto535, L = plan.games.lotto535;
    if (lp?.on && L) for (const sl of E.lotto535 ?? []) {
      const j = jkAt(jk, sl.closeAt);
      if (sl.ti !== 1 || !j?.lotto535?.split_next || (j.at != null && !(j.at > msFromVN(addDays(sl.date, -1), 21) && j.at <= sl.closeAt))) continue;
      const pay = () => { if (take(sl.closeAt)) return true; const i = L.slots.findLastIndex((x) => x.closeAt > sl.closeAt && !x.split && !x.released); return i >= 0 && L.slots.splice(i, 1).length > 0; };
      const base = L.slots.find((x) => x.key === sl.key);
      if (base) base.split = true; else if (pay()) L.slots.push({ ...sl, split: true }); else continue;
      for (let n = 2; n <= (lp.splitTickets ?? 10) && pay(); n++) L.slots.push({ ...sl, key: `${sl.key}#${n}`, split: true });
    }
    // Released budget flows to the next games in priority: the earliest unplanned draw after the release, first game that has one.
    for (const t of freed.slice()) for (const g of PRIORITY) {
      const ps = s.plan[g], G = plan.games[g]; if (!ps?.on || !G) continue;
      if (ps.target != null && G.slots.filter((x) => !x.released).length >= ps.target) continue;
      const sl = E[g]!.find((x) => x.closeAt > t && !planned(g, x.key) && !releasedAt(g, x.closeAt));
      if (sl) { G.slots.push({ ...sl }); freed.splice(freed.indexOf(t), 1); break; }
    }
  }

  for (const g of PRIORITY) {
    const G = plan.games[g]; if (!G) continue;
    G.slots.sort((a, b) => a.closeAt - b.closeAt || a.key.length - b.key.length || (a.key < b.key ? -1 : 1)); // #2 … #10 in order
    G.released = G.slots.filter((x) => x.released).length; G.n = G.slots.length - G.released;
    plan.total += G.n; plan.cost += G.n * GAMES[g].stake * (1 + f); plan.loss += G.n * GAMES[g].stake * (1 - GAMES[g].rtp + f);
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
export function plannedSlots(game: GameCode, from: string, to: string, s: PlanSettings | ((y: number, m: number) => PlanSettings), jk?: JackpotSource): Slot[] {
  const out: Slot[] = []; let [y, m] = from.split('-').map(Number); const [ey, em] = to.split('-').map(Number);
  while (y < ey || (y === ey && m <= em)) {
    for (const sl of monthPlan(y, m, typeof s === 'function' ? s(y, m) : s, jk).games[game]?.slots ?? []) if (sl.date >= from && sl.date <= to) out.push(sl);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

/** Next planned slot of a game whose sale has not closed yet (what the Today screen shows). */
export function nextPlanned(game: GameCode, nowMs: number, s: PlanSettings, jk?: JackpotSource): Slot | null {
  const from = vnDate(nowMs);
  return plannedSlots(game, from, addDays(from, 45), s, jk).find((sl) => sl.closeAt > nowMs) ?? null;
}
