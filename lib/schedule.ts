// Draw calendar in Asia/Ho_Chi_Minh (+07:00, no DST). Port of the first prototype's engine.js (time + schedule sections).
// Times are epoch ms; dates are 'YYYY-MM-DD' strings in VN time.
import type { GameCode } from './picks.ts';

type DrawGame = {
  days: number[];
  times: [number, number][];
  cutoffMin: number;
  stake: number;
  rtp: number;
  name: string;
  jackpot?: boolean;
};
export const GAMES: Record<Exclude<GameCode, 'bingo18'>, DrawGame> & {
  bingo18: {
    name: string;
    perDay: number;
    firstMin: number;
    stepMin: number;
    cutoffMin: number;
    stake: number;
    rtp: number;
    refDate: string;
    refFirstId: number;
  };
} = {
  power655: {
    name: 'Power 6/55',
    days: [2, 4, 6],
    times: [[18, 0]],
    cutoffMin: 15,
    stake: 10000,
    rtp: 0.1345,
    jackpot: true,
  },
  mega645: {
    name: 'Mega 6/45',
    days: [3, 5, 0],
    times: [[18, 0]],
    cutoffMin: 15,
    stake: 10000,
    rtp: 0.137,
    jackpot: true,
  },
  lotto535: {
    name: 'Lotto 5/35',
    days: [0, 1, 2, 3, 4, 5, 6],
    times: [
      [13, 0],
      [21, 0],
    ],
    cutoffMin: 30,
    stake: 10000,
    rtp: 0.1735,
    jackpot: true,
  },
  max3d: {
    name: 'Max 3D',
    days: [1, 3, 5],
    times: [[18, 0]],
    cutoffMin: 15,
    stake: 10000,
    rtp: 0.546,
  },
  max3dplus: {
    name: 'Max 3D+',
    days: [1, 3, 5],
    times: [[18, 0]],
    cutoffMin: 15,
    stake: 10000,
    rtp: 0.548,
  },
  max3dpro: {
    name: 'Max 3D Pro',
    days: [2, 4, 6],
    times: [[18, 0]],
    cutoffMin: 15,
    stake: 10000,
    rtp: 0.551,
  },
  // Bingo18 ids are estimated from one reference point (id 194944 = first draw, 06:06, on 2026-11-07).
  // First draw 06:06, not 06:00: MoMo sold #195384 until ≈18:17 on 2026-11-09 (draw 18:18 = 06:06 + 122 × 6 min).; holidays can shift them.
  bingo18: {
    name: 'Bingo18',
    perDay: 159,
    firstMin: 6 * 60 + 6,
    stepMin: 6,
    cutoffMin: 1,
    stake: 10000,
    rtp: 0.5694,
    refDate: '2026-11-07',
    refFirstId: 194944,
  },
};
export const GAME_ORDER: GameCode[] = [
  'bingo18',
  'max3d',
  'max3dplus',
  'max3dpro',
  'lotto535',
  'power655',
  'mega645',
];
/** Official 6 Vietlott SMS modes shown in UI selectors (`Max 3D+` is a sub-mode inside `Max 3D`). */
export const UI_GAMES: Exclude<GameCode, 'max3dplus'>[] = [
  'power655',
  'mega645',
  'bingo18',
  'max3d',
  'max3dpro',
  'lotto535',
];
export const GAME_START_DATES: Record<
  Exclude<GameCode, 'max3dplus'>,
  string
> = {
  power655: '2017-08-01',
  mega645: '2016-07-20',
  lotto535: '2025-06-29',
  max3d: '2019-04-22',
  max3dpro: '2021-09-14',
  bingo18: '2022-06-24',
};
export const dataGameOf = (g: GameCode) => (g === 'max3dplus' ? 'max3d' : g);

const VN_OFF = 7 * 3600_000;
export const pad = (n: number) => String(n).padStart(2, '0');
export function vnParts(ms: number) {
  const d = new Date(ms + VN_OFF);
  return {
    y: d.getUTCFullYear(),
    m: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    wd: d.getUTCDay(),
    h: d.getUTCHours(),
    mi: d.getUTCMinutes(),
    s: d.getUTCSeconds(),
  };
}
export const vnDate = (ms: number) => {
  const p = vnParts(ms);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
};
export function msFromVN(date: string, h = 0, mi = 0) {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d, h, mi) - VN_OFF;
}
export function addDays(date: string, n: number) {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
export function weekday(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
export const daysBetween = (a: string, b: string) =>
  Math.round((msFromVN(b) - msFromVN(a)) / 86400_000);

/** One scheduled draw. key is the pick/ticket key; expectedId is the draw id we expect it to get. */
/** released: planned, then dropped by the minJackpot rule (not bought, not "không chơi"); split: ticket on a Lotto 5/35 split draw (extras keyed `${date}T21#n`). */
export type Slot = {
  game: GameCode;
  date: string;
  ti: number;
  drawAt: number;
  closeAt: number;
  key: string;
  expectedId?: number | null;
  estimated?: boolean;
  released?: boolean;
  split?: boolean;
};
type NonBingo = Exclude<GameCode, 'bingo18'>;

export function slotKey(game: NonBingo, date: string, ti: number) {
  const t = GAMES[game].times;
  return t.length > 1 ? `${date}T${pad(t[ti][0])}` : date;
}
export function slotOf(game: NonBingo, date: string, ti: number): Slot {
  const cfg = GAMES[game];
  const [h, mi] = cfg.times[ti] ?? cfg.times[0];
  const drawAt = msFromVN(date, h, mi);
  return {
    game,
    date,
    ti,
    drawAt,
    closeAt: drawAt - cfg.cutoffMin * 60_000,
    key: slotKey(game, date, ti),
  };
}
export function slotsBetween(game: NonBingo, from: string, to: string): Slot[] {
  const out: Slot[] = [];
  for (let d = from; d <= to; d = addDays(d, 1))
    if (GAMES[game].days.includes(weekday(d)))
      for (let ti = 0; ti < GAMES[game].times.length; ti++)
        out.push(slotOf(game, d, ti));
  return out;
}
/** Lotto 5/35: odd ids draw at 13:00, even at 21:00 (observed). */
export const slotIndexOfDraw = (game: GameCode, id: number) =>
  game === 'lotto535' ? (id % 2 === 1 ? 0 : 1) : 0;

/** Estimated id of a slot, counting scheduled slots forward (future) or backward (past, e.g. "không chơi" rows) from the last known draw. Callers check for an actual draw first. */
export function expectedIdForSlot(
  game: NonBingo,
  date: string,
  ti: number,
  last: { id: number; date: string } | null,
): number | null {
  if (!last) return null;
  const g = dataGameOf(game) as NonBingo;
  const lastAt = slotOf(g, last.date, slotIndexOfDraw(g, last.id)).drawAt;
  const target = slotOf(g, date, ti).drawAt;
  if (target <= lastAt)
    return (
      last.id -
      slotsBetween(g, date, last.date).filter(
        (s) => s.drawAt >= target && s.drawAt < lastAt,
      ).length
    );
  return (
    last.id +
    slotsBetween(g, last.date, date).filter(
      (s) => s.drawAt > lastAt && s.drawAt <= target,
    ).length
  );
}

// ---- Bingo18: 159 draws a day, 06:06 to 21:54, every 6 minutes.
const B = GAMES.bingo18;
/** Anchors (first id of a day) proven by crawled data (summary.bingo_ref); ids run on across breaks (Tết) while the days off
 *  have no draws, so each day counts from the latest anchor on or before it and a new anchor never moves an earlier day.
 *  ponytail: module state, set once per loadCtx; thread it through the planner if a second dataset ever needs other anchors. */
let REFS: { date: string; firstId: number }[] = [
  { date: B.refDate, firstId: B.refFirstId },
];
export function setBingoRefs(refs: { date: string; firstId: number }[]) {
  const by = new Map(
    [{ date: B.refDate, firstId: B.refFirstId }, ...refs].map((r) => [
      r.date,
      r,
    ]),
  );
  REFS = [...by.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}
const refOn = (date: string) => REFS.findLast((r) => r.date <= date) ?? REFS[0];
export const bingoFirstId = (date: string) => {
  const r = refOn(date);
  return r.firstId + B.perDay * daysBetween(r.date, date);
};
export function bingoTime(date: string, k: number) {
  const total = B.firstMin + (k - 1) * B.stepMin;
  return msFromVN(date, Math.floor(total / 60), total % 60);
}
export function bingoIdToTime(id: number) {
  const r = REFS.findLast((x) => x.firstId <= id) ?? REFS[0];
  const off = id - r.firstId;
  const days = Math.floor(off / B.perDay);
  return bingoTime(addDays(r.date, days), off - days * B.perDay + 1);
}
export const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
/** The Bingo18 draw bought in the daily session: the first one drawn after buyTime + 3 minutes. */
export function bingoSlotFor(date: string, buyTime: string): Slot {
  const k = Math.min(
    B.perDay,
    Math.max(
      1,
      Math.ceil((minutesOf(buyTime) + 3 - B.firstMin) / B.stepMin) + 1,
    ),
  );
  const drawAt = bingoTime(date, k);
  const expectedId = bingoFirstId(date) + k - 1;
  return {
    game: 'bingo18',
    date,
    ti: 0,
    drawAt,
    closeAt: drawAt - B.cutoffMin * 60_000,
    expectedId,
    key: String(expectedId),
    estimated: true,
  };
}
/** Exact Bingo18 slot for a specific draw id printed on a ticket or SMS. */
export function bingoSlotById(id: number): Slot {
  const drawAt = bingoIdToTime(id);
  const date = vnDate(drawAt);
  return {
    game: 'bingo18',
    date,
    ti: 0,
    drawAt,
    closeAt: drawAt - B.cutoffMin * 60_000,
    expectedId: id,
    key: String(id),
    estimated: true,
  };
}
/** Reverse lookup of a scheduled non-Bingo slot from its official draw id relative to `last`. */
export function slotFromDrawId(
  game: NonBingo,
  targetId: number,
  last: { id: number; date: string } | null,
): Slot | null {
  if (!last || !Number.isInteger(targetId) || targetId <= 0) return null;
  const delta = targetId - last.id;
  if (Math.abs(delta) > 400) return null;
  const g = dataGameOf(game) as NonBingo;
  const lastTi = slotIndexOfDraw(g, last.id);
  if (delta === 0) {
    const s = slotOf(game, last.date, lastTi);
    s.expectedId = targetId;
    return s;
  }
  const lastAt = slotOf(g, last.date, lastTi).drawAt;
  if (delta > 0) {
    const future = slotsBetween(
      g,
      last.date,
      addDays(last.date, delta * 4 + 7),
    ).filter((s) => s.drawAt > lastAt);
    const hit = future[delta - 1];
    if (!hit) return null;
    const s = slotOf(game, hit.date, hit.ti);
    s.expectedId = targetId;
    return s;
  }
  const past = slotsBetween(
    g,
    addDays(last.date, delta * 4 - 7),
    last.date,
  ).filter((s) => s.drawAt < lastAt);
  const hit = past[past.length + delta];
  if (!hit) return null;
  const s = slotOf(game, hit.date, hit.ti);
  s.expectedId = targetId;
  return s;
}

/** Safety lead before Bingo18 1-minute sale cutoff so users opening MoMo/Vietlott SMS do not cross into the next 6-minute draw. */
export const BINGO_SAFE_LEAD_MS = 90_000;

/** Next open Bingo18 draw on the VN date of nowMs (with optional safety lead `minLeadMs` before `closeAt`), or null once the day's 159th draw has closed. */
export function bingoSlotAt(nowMs: number, minLeadMs = 0): Slot | null {
  const date = vnDate(nowMs);
  const p = vnParts(nowMs);
  const nowMin = p.h * 60 + p.mi + (p.s > 0 || nowMs % 1000 !== 0 ? 1 : 0);
  for (
    let k = Math.max(1, Math.floor((nowMin - B.firstMin) / B.stepMin));
    k <= B.perDay;
    k++
  ) {
    const drawAt = bingoTime(date, k);
    const closeAt = drawAt - B.cutoffMin * 60_000;
    if (closeAt - minLeadMs > nowMs) {
      const expectedId = bingoFirstId(date) + k - 1;
      return {
        game: 'bingo18',
        date,
        ti: 0,
        drawAt,
        closeAt,
        expectedId,
        key: String(expectedId),
        estimated: true,
      };
    }
  }
  return null;
}

/** Generate up to `count` (1–6) consecutive draw slots starting from `startSlot`. */
export function consecutiveSlots(
  game: GameCode,
  startSlot: Slot,
  count: number,
): Slot[] {
  const n = Math.max(1, Math.min(6, Math.trunc(count) || 1));
  if (n === 1) return [startSlot];
  if (game === 'bingo18') {
    const baseId = startSlot.expectedId ?? Number(startSlot.key);
    if (!Number.isFinite(baseId) || baseId <= 0) return [startSlot];
    const out: Slot[] = [];
    for (let i = 0; i < n; i++) {
      const s = bingoSlotById(baseId + i);
      if (s.date) out.push(s);
    }
    return out.length > 0 ? out : [startSlot];
  }
  const upcoming = slotsBetween(
    game,
    startSlot.date,
    addDays(startSlot.date, n * 4 + 10),
  )
    .filter((s) => s.drawAt >= startSlot.drawAt)
    .slice(0, n);
  if (upcoming.length === 0) return [startSlot];
  return upcoming.map((s, i) => ({
    ...s,
    expectedId:
      startSlot.expectedId != null ? startSlot.expectedId + i : s.expectedId,
    split: i === 0 ? startSlot.split : false,
  }));
}
