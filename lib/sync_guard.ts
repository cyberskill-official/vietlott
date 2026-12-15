import type { DataGame } from './app.ts';

export type SyncObs = {
  date: string;
  numbers: (number | string)[];
};

/** Order-insensitive form for Max 3D / Max 3D Pro tiers (matching crawler/crawl.py canon). */
export function canonNumbers(
  game: DataGame,
  nums: (number | string)[],
): (number | string)[] {
  if ((game !== 'max3d' && game !== 'max3dpro') || nums.length !== 20) {
    return nums;
  }
  const s = nums.map(String);
  const db = game === 'max3d' ? s.slice(0, 2).sort() : s.slice(0, 2);
  return [
    ...db,
    ...s.slice(2, 6).sort(),
    ...s.slice(6, 12).sort(),
    ...s.slice(12, 20).sort(),
  ];
}

/** Unique (date, time) slot key for non-Bingo18 games so duplicate/shifted draw IDs can be detected. */
export function slotKeyStr(
  game: DataGame,
  drawId: number,
  date: string,
): string | null {
  if (game === 'bingo18') return null;
  if (game === 'lotto535') {
    return `${date}|${drawId % 2 === 1 ? '13:00' : '21:00'}`;
  }
  return `${date}|`;
}

/**
 * Reject corrupt/shifted/duplicated draw_id mappings from a scraped page while keeping
 * legitimate clean pages intact (mirrors crawler/crawl.py filter_corrupt_draw_ids).
 */
export function filterCorruptDrawIds(
  game: DataGame,
  entries: [number, SyncObs][],
): Map<number, SyncObs> {
  if (entries.length === 0) return new Map();

  type UniqEntry = { idx: number; drawId: number; obs: SyncObs };
  const uniq: UniqEntry[] = [];
  const seen = new Set<string>();
  for (const [drawId, obs] of entries) {
    const key = `${drawId}|${obs.date}|${JSON.stringify(canonNumbers(game, obs.numbers))}`;
    if (seen.has(key)) continue;
    seen.add(key);
    uniq.push({ idx: uniq.length, drawId, obs });
  }

  const byDid = new Map<number, UniqEntry[]>();
  for (const u of uniq) {
    const arr = byDid.get(u.drawId);
    if (arr) arr.push(u);
    else byDid.set(u.drawId, [u]);
  }
  const badDids = new Set<number>();
  for (const [did, items] of byDid.entries()) {
    if (items.length > 1) badDids.add(did);
  }

  if (game === 'bingo18') {
    const byDay = new Map<string, number[]>();
    for (const u of uniq) {
      const arr = byDay.get(u.obs.date);
      if (arr) arr.push(u.drawId);
      else byDay.set(u.obs.date, [u.drawId]);
    }
    const sortedDays = [...byDay.keys()].sort((a, b) => a.localeCompare(b));
    let prevMax: number | null = null;
    for (const day of sortedDays) {
      const dids = byDay.get(day) ?? [];
      if (prevMax !== null) {
        for (const did of dids) {
          if (did <= prevMax) badDids.add(did);
        }
      }
      const dayMax = Math.max(...dids);
      prevMax = prevMax === null ? dayMax : Math.max(prevMax, dayMax);
    }
    let nextMin: number | null = null;
    for (let i = sortedDays.length - 1; i >= 0; i--) {
      const dids = byDay.get(sortedDays[i]) ?? [];
      if (nextMin !== null) {
        for (const did of dids) {
          if (did >= nextMin) badDids.add(did);
        }
      }
      const dayMin = Math.min(...dids);
      nextMin = nextMin === null ? dayMin : Math.min(nextMin, dayMin);
    }
    if (badDids.size === 0) {
      return new Map(uniq.map((u) => [u.drawId, u.obs]));
    }
    if (uniq.length < 5) return new Map();
    const kept = new Map<number, SyncObs>();
    for (const u of uniq) {
      if (!badDids.has(u.drawId)) kept.set(u.drawId, u.obs);
    }
    return kept;
  }

  const badSlots = new Set<string>();
  const bySlot = new Map<string, number[]>();
  for (const u of uniq) {
    const slot = slotKeyStr(game, u.drawId, u.obs.date) ?? '';
    const arr = bySlot.get(slot);
    if (arr) arr.push(u.drawId);
    else bySlot.set(slot, [u.drawId]);
  }
  for (const [slot, dids] of bySlot.entries()) {
    if (dids.length > 1) {
      badSlots.add(slot);
      for (const did of dids) badDids.add(did);
    }
  }

  const sortedUniq = [...uniq].sort((a, b) => {
    const slotA = slotKeyStr(game, a.drawId, a.obs.date) ?? '';
    const slotB = slotKeyStr(game, b.drawId, b.obs.date) ?? '';
    return slotA.localeCompare(slotB) || a.drawId - b.drawId || b.idx - a.idx;
  });

  const slotsGrouped: { slot: string; items: UniqEntry[] }[] = [];
  for (const u of sortedUniq) {
    const slot = slotKeyStr(game, u.drawId, u.obs.date) ?? '';
    const last = slotsGrouped[slotsGrouped.length - 1];
    if (!last || last.slot !== slot) {
      slotsGrouped.push({ slot, items: [u] });
    } else {
      last.items.push(u);
    }
  }

  let prevMax: number | null = null;
  for (const grp of slotsGrouped) {
    if (prevMax !== null) {
      for (const u of grp.items) {
        if (u.drawId <= prevMax) {
          badDids.add(u.drawId);
          badSlots.add(grp.slot);
        }
      }
    }
    const slotMax = Math.max(...grp.items.map((u) => u.drawId));
    prevMax = prevMax === null ? slotMax : Math.max(prevMax, slotMax);
  }

  let nextMin: number | null = null;
  for (let i = slotsGrouped.length - 1; i >= 0; i--) {
    const grp = slotsGrouped[i];
    if (nextMin !== null) {
      for (const u of grp.items) {
        if (u.drawId >= nextMin) {
          badDids.add(u.drawId);
          badSlots.add(grp.slot);
        }
      }
    }
    const slotMin = Math.min(...grp.items.map((u) => u.drawId));
    nextMin = nextMin === null ? slotMin : Math.min(nextMin, slotMin);
  }

  if (badDids.size === 0 && badSlots.size === 0) {
    return new Map(uniq.map((u) => [u.drawId, u.obs]));
  }

  if (sortedUniq.length < 5) return new Map();

  /** Day-of-week schedule (0=Sun..6=Sat) matching lib/schedule.ts. */
  const GAME_WEEKDAYS: Record<string, Set<number>> = {
    power655: new Set([2, 4, 6]),
    mega645: new Set([0, 3, 5]),
    max3d: new Set([1, 3, 5]),
    max3dpro: new Set([2, 4, 6]),
  };

  const FIRST_DRAW_MS: Record<string, number> = {
    power655: Date.UTC(2017, 7, 1),
    mega645: Date.UTC(2016, 6, 20),
    lotto535: Date.UTC(2025, 5, 29),
    max3d: Date.UTC(2019, 3, 22),
    max3dpro: Date.UTC(2021, 8, 14),
  };

  /** Deterministic scheduled slot index since FIRST_DRAW, immune to gaps or duplicate rows on a page. */
  function scheduledSlotIndex(
    game: DataGame,
    date: string,
    drawId: number,
  ): number {
    const baseMs = FIRST_DRAW_MS[game];
    if (baseMs === undefined) return 0;
    const [y, m, d] = date.split('-').map(Number);
    const curMs = Date.UTC(y, m - 1, d);
    const deltaDays = Math.round((curMs - baseMs) / 86_400_000);
    if (game === 'lotto535') {
      return deltaDays * 2 + (drawId % 2 === 1 ? 0 : 1);
    }
    const wds = GAME_WEEKDAYS[game];
    if (!wds) return deltaDays;
    if (deltaDays < 0) {
      let count = 0;
      for (let k = 1; k <= -deltaDays; k++) {
        const wd = new Date(curMs + k * 86_400_000).getUTCDay();
        if (wds.has(wd)) count--;
      }
      return count;
    }
    const fullWeeks = Math.floor(deltaDays / 7);
    const rem = deltaDays % 7;
    let extra = 0;
    for (let k = 0; k < rem; k++) {
      const wd = new Date(baseMs + k * 86_400_000).getUTCDay();
      if (wds.has(wd)) extra++;
    }
    return fullWeeks * wds.size + extra;
  }

  const offsetCounts = new Map<number, number>();
  let modeOff = 0;
  let modeCount = 0;
  const computedOffsets: number[] = [];
  for (let rank = 0; rank < sortedUniq.length; rank++) {
    const u = sortedUniq[rank];
    const off = u.drawId - scheduledSlotIndex(game, u.obs.date, u.drawId);
    computedOffsets.push(off);
    const nextCount = (offsetCounts.get(off) ?? 0) + 1;
    offsetCounts.set(off, nextCount);
    if (nextCount > modeCount) {
      modeCount = nextCount;
      modeOff = off;
    }
  }

  if (modeCount * 5 < sortedUniq.length * 3) return new Map();

  const kept = new Map<number, SyncObs>();
  for (let rank = 0; rank < sortedUniq.length; rank++) {
    const u = sortedUniq[rank];
    const slot = slotKeyStr(game, u.drawId, u.obs.date) ?? '';
    if (
      badDids.has(u.drawId) ||
      badSlots.has(slot) ||
      computedOffsets[rank] !== modeOff
    ) {
      continue;
    }
    kept.set(u.drawId, u.obs);
  }
  return kept;
}

/** Whether /api/sync-latest may write a draw with status `next` over `prev` (never overwrites 'conflict' unless 'official'). */
export function mayWriteSyncLatestDraw(
  prev: string | undefined,
  next: 'official' | 'verified' | 'single' | 'conflict',
): boolean {
  if (next === 'conflict') return false;
  if (prev === 'verified' || prev === 'official') return false;
  if (prev === 'conflict') return next === 'official';
  return prev === undefined || prev === 'unverified' || prev === 'single';
}

/**
 * Filter live scraped observations against stored observations and anchored slots so
 * a split-brain replica cannot overwrite an already-verified draw (or mismatch its verified date)
 * or inject a slot-colliding mis-numbered observation, while still preserving genuine same-date conflicts.
 */
export function mergeSafeLiveObs(
  game: DataGame,
  drawId: number,
  storedObs: Record<string, SyncObs>,
  liveObs: Record<string, SyncObs>,
  verifiedSlotToDrawId: ReadonlyMap<string, number>,
): {
  merged: Record<string, SyncObs>;
  acceptedLive: Record<string, SyncObs>;
} {
  const storedEntries = Object.entries(storedObs);
  const storedSources = new Set(Object.keys(storedObs));

  let verifiedDate: string | null = null;
  let verifiedKey: string | null = null;
  const officialEntry = storedEntries.find(([src]) =>
    src.startsWith('official:'),
  );
  if (officialEntry) {
    const [, o] = officialEntry;
    verifiedDate = o.date;
    verifiedKey = `${JSON.stringify(canonNumbers(game, o.numbers))}|${o.date}`;
  } else if (storedEntries.length >= 2) {
    const votes = new Map<string, { date: string; count: number }>();
    for (const [, o] of storedEntries) {
      const k = `${JSON.stringify(canonNumbers(game, o.numbers))}|${o.date}`;
      const prevVote = votes.get(k);
      votes.set(k, {
        date: o.date,
        count: (prevVote?.count ?? 0) + 1,
      });
    }
    let topKey: string | null = null;
    let topDate: string | null = null;
    let topCount = 0;
    for (const [k, info] of votes.entries()) {
      if (info.count > topCount) {
        topCount = info.count;
        topKey = k;
        topDate = info.date;
      }
    }
    if (
      topKey !== null &&
      topDate !== null &&
      topCount >= 2 &&
      votes.size === 1
    ) {
      verifiedDate = topDate;
      verifiedKey = topKey;
    }
  }

  const merged: Record<string, SyncObs> = { ...storedObs };
  const acceptedLive: Record<string, SyncObs> = {};

  for (const [src, obs] of Object.entries(liveObs)) {
    // Reject date mismatches against an already-verified draw even from an unseen source
    if (verifiedDate !== null && obs.date !== verifiedDate) {
      continue;
    }
    const obsKey = `${JSON.stringify(canonNumbers(game, obs.numbers))}|${obs.date}`;
    if (
      verifiedKey !== null &&
      storedSources.has(src) &&
      obsKey !== verifiedKey
    ) {
      continue;
    }
    if (game !== 'bingo18') {
      const slot = slotKeyStr(game, drawId, obs.date);
      if (slot !== null) {
        const ownerId = verifiedSlotToDrawId.get(slot);
        if (ownerId !== undefined && ownerId !== drawId) {
          continue;
        }
      }
    }
    merged[src] = obs;
    acceptedLive[src] = obs;
  }

  return { merged, acceptedLive };
}
