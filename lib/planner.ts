// Monthly budget plan. Started as a port of the first prototype's ui.js eligibleSlots / pickEven / monthPlan / plannedSlots.
import type { GameCode, Pick as TicketPick } from './picks.ts';
import { afterTax } from './prizes.ts';
import {
  addDays,
  bingoSlotFor,
  GAMES,
  minutesOf,
  msFromVN,
  pad,
  type Slot,
  slotsBetween,
  vnDate,
  vnParts,
} from './schedule.ts';

/** splitTickets: tickets on a Lotto 5/35 split draw (default 10). defaultPick: pinned favorite pick ("Số ruột đang nuôi"). */
export type GamePlan = {
  on: boolean;
  target?: number | null;
  splitTickets?: number | null;
  defaultPick?: TicketPick | null;
};
export type PlanMode = 'budget' | 'free';
export type PlanConfig = Partial<Record<GameCode, GamePlan>> & {
  _mode?: PlanMode;
  _smartFilter?: boolean;
};
/** feePct: optional payment fee percentage (e.g. 3 for MoMo 3%) to reserve required fee margin in plan capacity.
 *  The ledger shows what was actually paid per ticket. */
export type PlanSettings = {
  budget: number;
  buyTime: string;
  plan: PlanConfig;
  feePct?: number;
  mode?: PlanMode;
  smartFilter?: boolean;
};
export const isFreeMode = (
  s: Pick<PlanSettings, 'mode' | 'plan'> | null | undefined,
): boolean => (s?.mode ?? s?.plan?._mode) === 'free';
export const isSmartFilter = (
  s: Pick<PlanSettings, 'smartFilter' | 'plan'> | null | undefined,
): boolean => !!(s?.smartFilter ?? s?.plan?._smartFilter);
/** Fixed-prize games ordered by steady 1-year median retention (bingo18 > max3d > max3dplus > max3dpro);
 *  their mathematical expectedReturn sets the floor a jackpot draw must beat. */
export const FIXED: GameCode[] = ['bingo18', 'max3d', 'max3dplus', 'max3dpro'];
/** Jackpot games, in base-plan order only: whether a draw is actually bought depends on its expected return (see monthPlan). */
export const JACKPOT: GameCode[] = ['power655', 'mega645', 'lotto535'];
export const DEFAULT_PLAN: PlanSettings['plan'] = {
  bingo18: { on: true, target: null },
  max3d: { on: true, target: null },
  max3dpro: { on: true, target: null },
  power655: { on: true, target: null },
  mega645: { on: true, target: null },
  lotto535: { on: true, target: null },
  max3dplus: { on: false, target: null },
};

// ---- Strategies offered by the wizard in Thiết lập: a suggested plan the user can apply as is or adjust first.
export type Strategy = 'return' | 'steady' | 'jackpot';
const PLAN_GAMES: GameCode[] = [
  'bingo18',
  'max3d',
  'max3dplus',
  'max3dpro',
  'lotto535',
  'power655',
  'mega645',
];
/** Split-draw tickets for a budget: ~30 per 1 tr (a split day returns ≈ 100%), at least 5, at most 30. */
export const splitFor = (budget: number) =>
  Math.max(5, Math.min(30, Math.round(budget / 33_000)));
/** return: every game, jackpot draws only when they beat fixed prizes, split days funded.
 *  steady: low-variance fixed prizes (Bingo18, Max 3D) and Lotto 5/35 split days, skipping high-skew 3D+/Pro and Power/Mega.
 *  jackpot: Power, Mega and Lotto every draw (no fixed-prize game, so no return floor). */
export function suggestPlan(
  st: Strategy,
  budget: number,
): PlanSettings['plan'] {
  const games: GameCode[] =
    st === 'jackpot'
      ? ['lotto535', 'power655', 'mega645']
      : st === 'steady'
        ? ['bingo18', 'max3d', 'lotto535']
        : PLAN_GAMES;
  return Object.fromEntries(
    PLAN_GAMES.map((g) => [
      g,
      {
        on: games.includes(g),
        target: null,
        ...(g === 'lotto535' ? { splitTickets: splitFor(budget) } : {}),
      },
    ]),
  );
}
/** The strategy a plan is exactly the suggestion of (for its budget), or null when it was adjusted. */
export function strategyOf(
  plan: PlanSettings['plan'],
  budget: number,
): Strategy | null {
  if (plan?._mode === 'free') return null;
  const key = (p: PlanSettings['plan']) =>
    JSON.stringify(
      PLAN_GAMES.map((g) => [
        !!p[g]?.on,
        p[g]?.target ?? null,
        g === 'lotto535' ? (p[g]?.splitTickets ?? 10) : 0,
      ]),
    );
  return (
    (['return', 'steady', 'jackpot'] as const).find(
      (st) => key(suggestPlan(st, budget)) === key(plan),
    ) ?? null
  );
}

/** Skewness-aware tie-breaker for fixed-prize games when allocating capped custom-plan slots:
 *  ranks Bingo18 > Max 3D > Max 3D+ > Max 3D Pro while keeping jackpot games on exact expectedReturn. */
const allocationPriority = (g: GameCode, cur?: Jackpots | null) =>
  g === 'max3d'
    ? 0.553
    : g === 'max3dplus'
      ? 0.548
      : g === 'max3dpro'
        ? 0.547
        : expectedReturn(g, cur);

/** Re-suggests per-game targets and Lotto splitTickets when a player manually toggles games or changes budget in custom mode:
 *  - Syncs lotto535.splitTickets with splitFor(budget) unless manually pinned (keepSplit).
 *  - When total eligible draws of active games exceed budget capacity, distributes capacity proportionally across enabled
 *    games (preserving at least 1 ticket per enabled game where possible, ties broken by skewness-adjusted return) instead of
 *    letting Bingo18 consume 100% of a small budget and leaving Max 3D / Pro at 0 tickets.
 *  - Clears auto-derived targets back to null once budget covers all eligible draws. */
export function suggestCustomPlan(
  plan: PlanSettings['plan'],
  y: number,
  m: number,
  budget: number,
  buyTime: string,
  feePct = 0,
  cur?: Jackpots | null,
  opts?: {
    keepTargets?: Partial<Record<GameCode, boolean>>;
    keepSplit?: boolean;
  },
): PlanSettings['plan'] {
  const feePerTicket = Math.round((10000 * feePct) / 100);
  const effectiveCost = 10000 + feePerTicket;
  const totalCap = Math.max(0, Math.floor((budget || 0) / effectiveCost));
  const floor = returnFloor({ budget, buyTime, plan, feePct }, cur);

  const elig = Object.fromEntries(
    PLAN_GAMES.map((g) => [g, eligibleSlots(g, y, m, buyTime).length]),
  ) as Record<GameCode, number>;

  const active = PLAN_GAMES.filter((g) => {
    if (!plan[g]?.on || elig[g] === 0) return false;
    if (FIXED.includes(g)) return true;
    return (
      floor === 0 ||
      mainJackpot(g, cur) == null ||
      expectedReturn(g, cur) >= floor
    );
  });

  let remCap = totalCap;
  const pinned = opts?.keepTargets ?? {};
  for (const g of active) {
    const pinnedTarget = pinned[g] ? plan[g]?.target : null;
    if (pinnedTarget != null) {
      remCap = Math.max(0, remCap - Math.min(elig[g], pinnedTarget));
    }
  }

  const autoGames = active.filter(
    (g) => !(pinned[g] && plan[g]?.target != null),
  );
  const totalAutoElig = autoGames.reduce((sum, g) => sum + elig[g], 0);
  const autoTargets: Partial<Record<GameCode, number | null>> = {};

  if (autoGames.length > 1 && totalAutoElig > remCap) {
    if (remCap === 0) {
      for (const g of autoGames) autoTargets[g] = 0;
    } else {
      const alloc = new Map<GameCode, number>();
      const minOne = remCap >= autoGames.length;
      let used = 0;
      const remainders: { g: GameCode; frac: number; rtp: number }[] = [];
      for (const g of autoGames) {
        const exact = (remCap * elig[g]) / totalAutoElig;
        const base = Math.min(
          elig[g],
          minOne ? Math.max(1, Math.floor(exact)) : Math.floor(exact),
        );
        alloc.set(g, base);
        used += base;
        remainders.push({
          g,
          frac: exact - Math.floor(exact),
          rtp: allocationPriority(g, cur),
        });
      }
      // Adjust if minOne pushed used slightly above remCap, or distribute leftover slots
      if (used > remCap) {
        const trimOrder = [...remainders].sort(
          (a, b) => a.frac - b.frac || a.rtp - b.rtp,
        );
        for (const { g } of trimOrder) {
          while (used > remCap && (alloc.get(g) ?? 0) > 1) {
            alloc.set(g, (alloc.get(g) ?? 0) - 1);
            used--;
          }
        }
      } else if (used < remCap) {
        const addOrder = [...remainders].sort(
          (a, b) => b.frac - a.frac || b.rtp - a.rtp,
        );
        while (used < remCap) {
          let progressed = false;
          for (const { g } of addOrder) {
            if (used >= remCap) break;
            const curVal = alloc.get(g) ?? 0;
            if (curVal < elig[g]) {
              alloc.set(g, curVal + 1);
              used++;
              progressed = true;
            }
          }
          if (!progressed) break;
        }
      }
      for (const g of autoGames) autoTargets[g] = alloc.get(g) ?? 0;
    }
  } else {
    for (const g of autoGames) autoTargets[g] = null;
  }

  return Object.fromEntries(
    PLAN_GAMES.map((g) => {
      const prev = plan[g];
      const on = !!prev?.on;
      const keepTarget = pinned[g] ? prev?.target : null;
      const target = !on ? null : (keepTarget ?? autoTargets[g] ?? null);
      const splitPart =
        g === 'lotto535'
          ? {
              splitTickets:
                opts?.keepSplit && prev?.splitTickets != null
                  ? prev.splitTickets
                  : splitFor(budget),
            }
          : {};
      return [
        g,
        {
          on,
          target,
          ...splitPart,
          ...(prev?.defaultPick ? { defaultPick: prev.defaultPick } : {}),
        },
      ];
    }),
  );
}

const lastDay = (y: number, m: number) =>
  new Date(Date.UTC(y, m, 0)).getUTCDate();

// ---- jackpots and market (from vietlott_sync_runs.summary; absent = no jackpot rules)
/** Published by scripts/methods.ts after each crawl (summary.market), fitted on vietlott_draws.prizes.
 *  sales: tickets sold ≈ a·J^b (Duan smearing-corrected) for a draw whose main jackpot is J.
 *  splitReturn: mean realised return after tax of the last 6 Lotto 5/35 split-day draws (all prizes paid ÷ tickets sold). */
export type Market = {
  sales: Partial<Record<'power655' | 'mega645' | 'lotto535', [number, number]>>;
  splitReturn: number;
  splitN?: number;
  splitJackpot?: number;
  dowFactor?: Partial<
    Record<'power655' | 'mega645' | 'lotto535', Record<number, number>>
  >;
};
/** Duan-smeared log-log sales fit across Power 6/55, Mega 6/45, and ordinary Lotto 5/35 draws; used until a crawl publishes its own. */
export const DEFAULT_MARKET: Market = {
  sales: {
    power655: [0.127, 0.655],
    mega645: [2.597, 0.536],
    lotto535: [0.075, 0.71],
  },
  splitReturn: 1.0,
};
export type TelemetryStatus = 'verified' | 'single_source' | 'conflict';

export type JackpotTelemetry = {
  fetched_at?: string | null;
  sources?: string[] | null;
  status?: TelemetryStatus | string | null;
  note?: string | null;
};

export type Power655Jackpot = JackpotTelemetry & {
  jackpot1: number | null;
  jackpot2: number | null;
};
export type Mega645Jackpot = JackpotTelemetry & { jackpot: number | null };
export type Lotto535Jackpot = JackpotTelemetry & {
  jackpot: number | null;
  split_next?: boolean | null;
  split_date?: string | null;
};

export type Jackpots = {
  at?: number; // crawl time (ms); split_next then applies only to the first 21:00 draw after it. Absent: to every 21:00 draw.
  market?: Market | null;
  power655?: Power655Jackpot | null;
  mega645?: Mega645Jackpot | null;
  // split_date: the 21:00 draw that shares the pool out (the day after the jackpot passed 12 tỷ); runs before it had only split_next
  lotto535?: Lotto535Jackpot | null;
};
/** Jackpots in force at a moment (the latest crawl at or before it); a plain object means "the same at every moment". */
export type JackpotSource =
  | Jackpots
  | ((ms: number) => Jackpots | null)
  | null
  | undefined;
const jkAt = (jk: JackpotSource, ms: number): Jackpots | null =>
  (typeof jk === 'function' ? jk(ms) : jk) ?? null;
/** The game's main jackpot (Power: Jackpot 1). undefined when the game has none or it is unknown. */
export const mainJackpot = (g: GameCode, jk: Jackpots | null | undefined) =>
  (g === 'power655'
    ? jk?.power655?.jackpot1
    : g === 'mega645'
      ? jk?.mega645?.jackpot
      : g === 'lotto535'
        ? jk?.lotto535?.jackpot
        : null) ?? undefined;

/** Telemetry entry for a game (power655, mega645, or lotto535). null if game has no jackpot or jk is missing. */
export function gameJackpotEntry(
  g: GameCode,
  jk: Jackpots | null | undefined,
): (Power655Jackpot | Mega645Jackpot | Lotto535Jackpot) | null {
  if (!jk) return null;
  if (g === 'power655') return jk.power655 ?? null;
  if (g === 'mega645') return jk.mega645 ?? null;
  if (g === 'lotto535') return jk.lotto535 ?? null;
  return null;
}

/** Age of telemetry in hours, or null if missing/unparseable. */
export function telemetryAgeHours(
  entry: { fetched_at?: string | null } | null | undefined,
  nowMs = Date.now(),
): number | null {
  if (!entry?.fetched_at) return null;
  const t = Date.parse(entry.fetched_at);
  if (Number.isNaN(t)) return null;
  return Math.max(0, (nowMs - t) / 3600_000);
}

/** True when telemetry exceeds thresholdHours (default 12 hours). */
export function isTelemetryStale(
  entry: { fetched_at?: string | null } | null | undefined,
  thresholdHours = 12,
  nowMs = Date.now(),
): boolean {
  if (!entry) return false;
  const age = telemetryAgeHours(entry, nowMs);
  return age == null || age > thresholdHours;
}

/** Odds (1 in N) of one ticket hitting each jackpot tier.
 *  Power 6/55 Jackpot 1: 1/C(55,6) = 1/28,989,675. Jackpot 2 = 5 of the 6 drawn numbers plus the special number: of the ticket's
 *  6 numbers, 5 must be among the 6 drawn (C(6,5) = 6 ways) and the 6th must be the special number (1 way) → 6/C(55,6) = 1/4,831,612.5.
 *  Mega 6/45: 1/C(45,6) = 1/8,145,060. Lotto 5/35 Độc đắc: 5 of 35 and the special 1–12 → 1/(C(35,5)·12) = 1/3,895,584. */
export const JACKPOT_ODDS = {
  power655: { jackpot1: 28_989_675, jackpot2: 28_989_675 / 6 },
  mega645: { jackpot: 8_145_060 },
  lotto535: { jackpot: 324_632 * 12 },
} as const;

/** Expected after-tax payout of one winning ticket when co-winners K ~ Poisson(λ):
 *  each co-winner receives pot / (1 + K) and pays 10% PIT only on their own share above the tax-free threshold. */
export function sharedAfterTax(
  pot: number,
  lambda: number,
  day?: string | null,
): number {
  if (!(pot > 0)) return 0;
  if (lambda < 1e-9) return afterTax(pot, false, day);
  if (lambda > 80) return afterTax(pot / (1 + lambda), false, day);
  let p = Math.exp(-lambda),
    sum = 0,
    mass = 0;
  const maxK = Math.min(
    120,
    Math.max(25, Math.ceil(lambda + 8 * Math.sqrt(lambda))),
  );
  for (let k = 0; k <= maxK; k++) {
    sum += p * afterTax(pot / (1 + k), false, day);
    mass += p;
    p = (p * lambda) / (k + 1);
  }
  if (mass < 1) sum += (1 - mass) * afterTax(pot / (1 + lambda), false, day);
  return sum;
}

const POWER655_OVERFLOW_CAP = 300_000_000_000;

/** True when a Lotto 5/35 21:00 draw (ti === 1) is an active split-day draw under the telemetry at sale close. */
export function isSplitDraw(
  game: GameCode,
  date: string,
  ti: number,
  closeAt: number,
  j: Jackpots | null | undefined,
): boolean {
  const L = j?.lotto535;
  if (game !== 'lotto535' || ti !== 1 || !L || !j) return false;
  if (L.split_date !== undefined) return L.split_date === date;
  return (
    !!L.split_next &&
    (j.at == null ||
      (j.at > msFromVN(addDays(date, -1), 21) && j.at <= closeAt))
  );
}

/** Expected return of one ticket as a fraction of its price, before the payment fee (the same for every game).
 *  Fixed prizes: theoretical RTP. Jackpot tiers: Poisson co-winner shared after-tax payout
 *  (sales from market.sales at that jackpot × weekday factor; Power 6/55 JP1 > 300 tỷ unwon overflow added to JP2) ÷ odds.
 *  Lotto 5/35 split draw: Empirical-Bayes splitReturn dynamically scaled when current split pool exceeds reference pool. */
export function expectedReturn(
  game: GameCode,
  jk: Jackpots | null | undefined,
  split = false,
  drawDate?: string | null,
): number {
  const mk = jk?.market ?? DEFAULT_MARKET;
  if (split && game === 'lotto535') {
    const base = mk.splitReturn;
    const pool = jk?.lotto535?.jackpot ?? null;
    if (pool != null && pool > 12_000_000_000) {
      const refPool = mk.splitJackpot ?? 14_000_000_000;
      const b = mk.sales.lotto535?.[1] ?? 0.71;
      const baseRtp = GAMES.lotto535.rtp;
      const excess = Math.max(0, base - baseRtp);
      const scale = (pool / refPool) ** Math.max(0.05, 1 - b);
      return baseRtp + excess * scale;
    }
    return base;
  }
  let r = GAMES[game].rtp;
  const tiers = JACKPOT_ODDS[game as keyof typeof JACKPOT_ODDS] as
    | Record<string, number>
    | undefined;
  const j = jk?.[game as 'power655'] as
    | Record<string, number | null | undefined>
    | null
    | undefined;
  if (tiers && j) {
    const fit = mk.sales[game as 'power655'];
    let dowMult = 1;
    if (drawDate && mk.dowFactor?.[game as 'power655']) {
      const ms = Date.parse(`${drawDate}T00:00:00Z`);
      if (!Number.isNaN(ms)) {
        dowMult =
          mk.dowFactor[game as 'power655']?.[new Date(ms).getUTCDay()] ?? 1;
      }
    }
    const sales = fit
      ? fit[0] * (mainJackpot(game, jk) ?? 0) ** fit[1] * dowMult
      : 0;
    if (game === 'power655') {
      const j1 = j.jackpot1 ?? 0,
        j2 = j.jackpot2 ?? 0;
      const lam1 = sales / tiers.jackpot1,
        lam2 = sales / tiers.jackpot2;
      r +=
        sharedAfterTax(j1, lam1, drawDate) /
        tiers.jackpot1 /
        GAMES.power655.stake;
      const pOver = j1 > POWER655_OVERFLOW_CAP ? Math.exp(-lam1) : 0;
      const jp2Pay =
        pOver > 0
          ? (1 - pOver) * sharedAfterTax(j2, lam2, drawDate) +
            pOver *
              sharedAfterTax(j2 + (j1 - POWER655_OVERFLOW_CAP), lam2, drawDate)
          : sharedAfterTax(j2, lam2, drawDate);
      r += jp2Pay / tiers.jackpot2 / GAMES.power655.stake;
    } else {
      for (const t in tiers)
        r +=
          sharedAfterTax(j[t] ?? 0, sales / tiers[t], drawDate) /
          tiers[t] /
          GAMES[game].stake;
    }
  }
  return r;
}
/** The return a jackpot draw must reach to be bought: the best enabled fixed-prize game's (0 when none is enabled). */
export function returnFloor(
  s: PlanSettings,
  jk: Jackpots | null | undefined,
): number {
  return Math.max(
    0,
    ...FIXED.filter((g) => s.plan[g]?.on).map((g) => expectedReturn(g, jk)),
  );
}

/** Smallest main jackpot (đ) at which a ticket of g returns at least `floor`, everything else as now; null if never (≤ 1.000 tỷ). */
export function breakEven(
  g: 'power655' | 'mega645',
  cur: Jackpots | null,
  floor: number,
): number | null {
  const at = (J: number): Jackpots => ({
    ...cur,
    ...(g === 'power655'
      ? { power655: { jackpot1: J, jackpot2: cur?.power655?.jackpot2 ?? null } }
      : { mega645: { jackpot: J } }),
  });
  let lo = 0,
    hi = 1e12;
  if (expectedReturn(g, at(hi)) < floor) return null;
  for (let k = 0; k < 50; k++) {
    const mid = (lo + hi) / 2;
    if (expectedReturn(g, at(mid)) >= floor) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi / 1e9) * 1e9;
}

/** Every slot in the month that the single daily buying session (buyTime) can still buy: sale closes ≥ buyTime + 2 min. */
export function eligibleSlots(
  game: GameCode,
  y: number,
  m: number,
  buyTime: string,
): Slot[] {
  const first = `${y}-${pad(m)}-01`,
    last = `${y}-${pad(m)}-${pad(lastDay(y, m))}`;
  if (game === 'bingo18') {
    const out: Slot[] = [];
    for (let d = first; d <= last; d = addDays(d, 1))
      out.push(bingoSlotFor(d, buyTime));
    return out;
  }
  const buy = minutesOf(buyTime);
  return slotsBetween(game, first, last).filter((s) => {
    const p = vnParts(s.closeAt);
    return p.h * 60 + p.mi >= buy + 2;
  });
}

/** Every draw of the month in Free mode (not filtered by buyTime so 13:00 and 18:00 draws are never missed; Bingo18: 1/day at buyTime). */
export function freeSlots(
  game: GameCode,
  y: number,
  m: number,
  buyTime = '17:30',
): Slot[] {
  const first = `${y}-${pad(m)}-01`,
    last = `${y}-${pad(m)}-${pad(lastDay(y, m))}`;
  if (game === 'bingo18') {
    const out: Slot[] = [];
    for (let d = first; d <= last; d = addDays(d, 1))
      out.push(bingoSlotFor(d, buyTime));
    return out;
  }
  return slotsBetween(game, first, last);
}

/** n items spread evenly over list. */
export function pickEven<T>(list: T[], n: number): T[] {
  if (n >= list.length) return list.slice();
  return Array.from(
    { length: n },
    (_, i) => list[Math.floor(((i + 0.5) * list.length) / n)],
  );
}

/** slots: planned draws incl. released ones (slot.released, not counted in n) and split-draw extras (slot.split, key `${date}T21#n`). */
export type MonthPlan = {
  y: number;
  m: number;
  total: number;
  cost: number;
  loss: number;
  games: Partial<
    Record<
      GameCode,
      { slots: Slot[]; eligible: number; n: number; released: number }
    >
  >;
};

/** The month's tickets, by expected return (rules, not predictions).
 *  Base plan: fixed-prize games first (in steady median retention order: Bingo18 > Max 3D > 3D+ > Pro), then jackpot games;
 *  each spread evenly over its eligible draws within the budget. With jackpot data (jk) every decision uses what was in force
 *  at that draw's sale close, so a past decision never changes and ledger() never calls a released draw "không chơi":
 *  1. a jackpot draw returning less than the best fixed-prize game is released; its budget can buy draws closing later;
 *  2. a Lotto 5/35 split draw that beats that floor gets splitTickets tickets;
 *  3. unplanned draws are then bought in time order: fixed-prize ones with free or released budget; jackpot ones only when
 *     they beat the floor, also by dropping the lowest-return later ticket that returns less (never a past one). */
export function monthPlan(
  y: number,
  m: number,
  s: PlanSettings,
  jk?: JackpotSource,
  feePct?: number,
): MonthPlan {
  const free = isFreeMode(s);
  const fee = feePct ?? s.feePct ?? 0;
  const feePerTicket = Math.round((10000 * fee) / 100);
  const effectiveCost = 10000 + feePerTicket;
  let remaining = free
    ? Number.POSITIVE_INFINITY
    : Math.max(0, Math.floor((s.budget || 0) / effectiveCost));
  const plan: MonthPlan = { y, m, total: 0, cost: 0, loss: 0, games: {} };
  const at = (ms: number) => jkAt(jk, ms);
  const isSplit = (sl: Slot) =>
    isSplitDraw(sl.game, sl.date, sl.ti, sl.closeAt, at(sl.closeAt));
  const ret = (g: GameCode, sl: Slot) =>
    expectedReturn(g, at(sl.closeAt), sl.split || isSplit(sl), sl.date);
  const order = [
    ...FIXED.filter((g) => s.plan[g]?.on),
    ...JACKPOT.filter((g) => s.plan[g]?.on),
  ];
  const E: Partial<Record<GameCode, Slot[]>> = {};

  if (free) {
    const smart = isSmartFilter(s);
    for (const g of order) {
      const e = freeSlots(g, y, m, s.buyTime || '17:30');
      E[g] = e;
      const gTarget = s.plan[g]?.target;
      const n =
        gTarget != null ? Math.max(0, Math.min(gTarget, e.length)) : e.length;
      plan.games[g] = {
        slots: pickEven(e, n),
        eligible: e.length,
        n,
        released: 0,
      };
    }
    if (jk) {
      const lp = s.plan.lotto535,
        L = plan.games.lotto535;
      if (lp?.on && L) {
        for (const sl of E.lotto535 ?? []) {
          if (!isSplit(sl)) continue;
          const base = L.slots.find((x) => x.key === sl.key);
          if (base) base.split = true;
          else L.slots.push({ ...sl, split: true });
          const splitN = lp.splitTickets ?? 10;
          for (let n = 2; n <= splitN; n++)
            L.slots.push({ ...sl, key: `${sl.key}#${n}`, split: true });
        }
      }
      if (smart) {
        for (const g of order)
          if (JACKPOT.includes(g))
            for (const sl of plan.games[g]?.slots ?? []) {
              if (sl.split) continue;
              const j = at(sl.closeAt);
              const floor = Math.max(GAMES.bingo18.rtp, returnFloor(s, j));
              if (mainJackpot(g, j) != null && ret(g, sl) < floor) {
                sl.released = true;
              }
            }
      }
    }
  } else {
    for (const g of order) {
      const e = eligibleSlots(g, y, m, s.buyTime);
      E[g] = e;
      const n = Math.max(
        0,
        Math.min(s.plan[g]?.target ?? e.length, e.length, remaining),
      );
      remaining -= n;
      plan.games[g] = {
        slots: pickEven(e, n),
        eligible: e.length,
        n,
        released: 0,
      };
    }

    if (jk) {
      const live = (g: GameCode) =>
        plan.games[g]?.slots.filter((x) => !x.released).length ?? 0;
      const beats = (g: GameCode, sl: Slot) => {
        const j = at(sl.closeAt);
        return mainJackpot(g, j) == null || ret(g, sl) >= returnFloor(s, j);
      }; // unknown jackpot: play
      const freed: number[] = []; // sale-close times of released tickets: that budget can only buy draws closing later
      for (const g of order)
        if (JACKPOT.includes(g))
          for (const sl of plan.games[g]?.slots ?? [])
            if (!beats(g, sl)) {
              sl.released = true;
              freed.push(sl.closeAt);
            }
      freed.sort((a, b) => a - b);
      const take = (t: number) => {
        // one ticket of budget for a draw closing at t: unallocated budget first, then a released earlier draw
        if (remaining > 0) {
          remaining--;
          return true;
        }
        const i = freed.findIndex((x) => x < t);
        if (i < 0) return false;
        freed.splice(i, 1);
        return true;
      };
      const drop = (t: number, r: number) => {
        // the lowest-return planned ticket closing after t (latest among equals), if it returns less than r
        let w: { g: GameCode; i: number; r: number; at: number } | null = null;
        for (const g of order) {
          const sl = plan.games[g]?.slots ?? [];
          for (let i = 0; i < sl.length; i++) {
            const x = sl[i];
            if (x.released || x.closeAt <= t) continue;
            const rx = ret(g, x);
            if (rx < r && (!w || rx < w.r || (rx === w.r && x.closeAt > w.at)))
              w = { g, i, r: rx, at: x.closeAt };
          }
        }
        return w
          ? (plan.games[w.g]?.slots.splice(w.i, 1).length ?? 0) > 0
          : false;
      };
      const pay = (t: number, r: number) => take(t) || drop(t, r);
      const lp = s.plan.lotto535,
        L = plan.games.lotto535;
      if (lp?.on && L)
        for (const sl of E.lotto535 ?? []) {
          if (!isSplit(sl) || !beats('lotto535', sl)) continue;
          const r = ret('lotto535', sl),
            base = L.slots.find((x) => x.key === sl.key);
          if (base) base.split = true;
          else if (pay(sl.closeAt, r)) L.slots.push({ ...sl, split: true });
          else continue;
          for (
            let n = 2;
            n <= (lp.splitTickets ?? 10) && pay(sl.closeAt, r);
            n++
          )
            L.slots.push({ ...sl, key: `${sl.key}#${n}`, split: true });
        }
      const cands = order
        .flatMap((g) => (E[g] ?? []).map((sl) => ({ g, sl })))
        .sort((a, b) => a.sl.closeAt - b.sl.closeAt);
      for (const { g, sl } of cands) {
        const G = plan.games[g];
        if (!G) continue;
        if (G.slots.some((x) => x.key === sl.key)) continue;
        const gTarget = s.plan[g]?.target;
        if (gTarget != null && live(g) >= gTarget) continue;
        if (!JACKPOT.includes(g)) {
          if (take(sl.closeAt)) G.slots.push({ ...sl });
          continue;
        }
        if (
          mainJackpot(g, at(sl.closeAt)) != null &&
          beats(g, sl) &&
          pay(sl.closeAt, ret(g, sl))
        )
          G.slots.push({ ...sl });
      }
    }
  }

  for (const g of order) {
    const G = plan.games[g];
    if (!G) continue;
    G.slots.sort(
      (a, b) =>
        a.closeAt - b.closeAt ||
        a.key.length - b.key.length ||
        (a.key < b.key ? -1 : 1),
    ); // #2 … #10 in order
    G.released = G.slots.filter((x) => x.released).length;
    G.n = G.slots.length - G.released;
    plan.total += G.n;
    for (const sl of G.slots)
      if (!sl.released) {
        plan.cost += GAMES[g].stake;
        plan.loss += GAMES[g].stake * (1 - ret(g, sl));
      }
  }
  return plan;
}

/** Settings in force per month: the latest history entry dated on or before the month's last day; before any entry, the earliest one. */
export type SettingsHistory = {
  effective_from: string;
  settings: PlanSettings;
}[];
export function settingsFor(
  history: SettingsHistory,
  y: number,
  m: number,
  fallback: PlanSettings,
): PlanSettings {
  if (!history.length) return fallback;
  const end = `${y}-${pad(m)}-${pad(lastDay(y, m))}`;
  const inForce = history
    .filter((h) => h.effective_from <= end)
    .sort((a, b) => (a.effective_from < b.effective_from ? 1 : -1))[0];
  return (
    inForce?.settings ??
    history
      .slice()
      .sort((a, b) => (a.effective_from < b.effective_from ? -1 : 1))[0]
      .settings
  );
}

/** Planned slots of one game between two dates (inclusive), across month boundaries; s may resolve settings per month. */
export function plannedSlots(
  game: GameCode,
  from: string,
  to: string,
  s: PlanSettings | ((y: number, m: number) => PlanSettings),
  jk?: JackpotSource,
  feePct?: number,
): Slot[] {
  const out: Slot[] = [];
  let [y, m] = from.split('-').map(Number);
  const [ey, em] = to.split('-').map(Number);
  while (y < ey || (y === ey && m <= em)) {
    const ps = typeof s === 'function' ? s(y, m) : s;
    for (const sl of monthPlan(y, m, ps, jk, feePct ?? ps.feePct).games[game]
      ?.slots ?? [])
      if (sl.date >= from && sl.date <= to) out.push(sl);
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

/** Next planned slot of a game whose sale has not closed yet (what the Today screen shows). */
export function nextPlanned(
  game: GameCode,
  nowMs: number,
  s: PlanSettings,
  jk?: JackpotSource,
  feePct?: number,
): Slot | null {
  const from = vnDate(nowMs);
  return (
    plannedSlots(game, from, addDays(from, 45), s, jk, feePct ?? s.feePct).find(
      (sl) => sl.closeAt > nowMs,
    ) ?? null
  );
}
