// Pools (Hội): the split rule, pure. The app only records; members pay each other themselves.
// Rule (shown verbatim in Sổ vé): within one draw, all winnings of the tickets contributed to the pool are added up and split
// among the members who contributed a ticket to that draw, in proportion to how many tickets each contributed.
import type { Pick } from './picks.ts';

/** A row of vietlott_pool_tickets(pool): member is a per-pool hash, got = amount the ticket brought in (ledger rule). */
export type PoolTicket = {
  member: string; mine: boolean; nickname: string; game: string; draw_id: number | null; draw_key: string; draw_at: string; numbers: Pick;
  stake: number; status: string; prize_label: string | null; prize_after_tax: number | null; actual_won: number | null; got: number;
};
export type PoolShare = { member: string; nickname: string; mine: boolean; tickets: number; won: number; share: number };
export type PoolDraw = { key: string; game: string; drawId: number | null; at: string; total: number; tickets: number; shares: PoolShare[] };

/** One entry per draw (game + draw time), newest first. share = total × own tickets / all tickets of that draw. */
export function poolDraws(rows: PoolTicket[]): PoolDraw[] {
  const by = new Map<string, PoolTicket[]>();
  for (const r of rows) { const k = `${r.game}|${r.draw_at}`; by.set(k, [...(by.get(k) ?? []), r]); }
  return [...by].map(([key, ts]) => {
    const total = ts.reduce((a, t) => a + t.got, 0); const people = new Map<string, PoolShare>();
    for (const t of ts) {
      const p = people.get(t.member) ?? { member: t.member, nickname: t.nickname, mine: t.mine, tickets: 0, won: 0, share: 0 };
      p.tickets++; p.won += t.got; people.set(t.member, p);
    }
    // ponytail: shares are exact fractions, rounded only when shown; sums can be off by 1 đ on display.
    const shares = [...people.values()].map((p) => ({ ...p, share: (total * p.tickets) / ts.length }));
    return { key, game: ts[0].game, drawId: ts[0].draw_id, at: ts[0].draw_at, total, tickets: ts.length, shares };
  }).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** What I receive from the pool, and what my own contributed tickets won (it went into the pot). */
export function myPoolTotals(draws: PoolDraw[]) {
  let share = 0, won = 0;
  for (const d of draws) for (const s of d.shares) if (s.mine) { share += s.share; won += s.won; }
  return { share, won };
}
