import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { GameCode, Pick as TicketPick } from './picks.ts';
import {
  DEFAULT_PLAN,
  isFreeMode,
  type PlanConfig,
  type Strategy,
  strategyOf,
} from './planner.ts';
import { addDays, GAME_ORDER, pad, vnDate } from './schedule.ts';

/** Default access code for /thong-ke when ADMIN_STATS_PASSWORD env var is unset. */
export const DEFAULT_ADMIN_STATS_PASSWORD = '170971';
export const ADMIN_STATS_COOKIE = 'vf_admin_stats';
export const ADMIN_SESSION_TTL_SEC = 12 * 3600;

export type RawAuthUser = {
  id: string;
  email?: string | null;
  created_at?: string | null;
  last_sign_in_at?: string | null;
  user_metadata?: { full_name?: string | null; name?: string | null } | null;
};

export type RawSettingRow = {
  owner: string;
  budget?: number | null;
  buy_time?: string | null;
  email?: string | null;
  start_date?: string | null;
  reminder_min?: number | null;
  pause_until?: string | null;
  plan?: PlanConfig | null;
  fee_pct?: number | null;
};

export type RawProfileRow = {
  owner: string;
  nickname?: string | null;
  created_at?: string | null;
};

export type RawTicketRow = {
  id: string;
  owner: string;
  game: GameCode;
  draw_key?: string | null;
  draw_date: string;
  draw_id?: number | null;
  draw_at: string;
  pick: TicketPick;
  method?: string | null;
  stake: number;
  fee?: number | null;
  confirmed_at?: string | null;
  actual_won?: number | null;
};

export type RawSettlementRow = {
  ticket_id: string;
  status: 'open' | 'unverified' | 'provisional' | 'settled' | 'conflict';
  prize_label?: string | null;
  prize_rule?: number | null;
  prize_after_tax?: number | null;
};

export type RawFavoriteRow = {
  owner: string;
};

export type RawPushRow = {
  owner: string;
};

export type RawAdminData = {
  authUsers: RawAuthUser[];
  settings: RawSettingRow[];
  profiles: RawProfileRow[];
  tickets: RawTicketRow[];
  settlements: RawSettlementRow[];
  favorites: RawFavoriteRow[];
  pushes: RawPushRow[];
  lastSyncAt?: string | null;
};

export type AdminGameBreakdown = {
  game: GameCode;
  tickets: number;
  settled: number;
  won: number;
  spent: number;
  returned: number;
  net: number;
};

export type AdminRecentTicket = {
  id: string;
  game: GameCode;
  drawId: number | null;
  drawDate: string;
  pickText: string;
  stake: number;
  fee: number;
  got: number;
  status: 'open' | 'unverified' | 'provisional' | 'settled' | 'conflict';
  prizeLabel: string | null;
};

export type AdminAccountStat = {
  owner: string;
  displayName: string;
  email: string | null;
  mode: 'free' | 'budget' | 'default';
  strategy: Strategy | null;
  budget: number;
  buyTime: string;
  pausedUntil: string | null;
  enabledGames: GameCode[];
  hasPush: boolean;
  favoritesCount: number;
  ticketCount: number;
  settledCount: number;
  pendingCount: number;
  wonCount: number;
  totalSpent: number;
  settledSpent: number;
  totalReturned: number;
  net: number;
  monthTickets: number;
  monthSpent: number;
  monthReturned: number;
  withinBudgetThisMonth: boolean | null;
  createdAt: string | null;
  lastActiveAt: string | null;
  byGame: AdminGameBreakdown[];
  recentTickets: AdminRecentTicket[];
};

export type AdminStatsSummary = {
  generatedAt: string;
  lastSyncAt: string | null;
  currentMonth: string;
  totalAccounts: number;
  accountsWithTickets: number;
  activeToday: number;
  active7d: number;
  pushEnabledAccounts: number;
  withinBudgetAccounts: number;
  budgetModeAccounts: number;
  totalTickets: number;
  settledTickets: number;
  pendingTickets: number;
  wonTickets: number;
  totalSpent: number;
  settledSpent: number;
  totalReturned: number;
  net: number;
  monthTickets: number;
  monthSpent: number;
  monthReturned: number;
  byGame: AdminGameBreakdown[];
};

export type AdminStatsPayload = {
  summary: AdminStatsSummary;
  accounts: AdminAccountStat[];
};

/** Resolves the expected password for /thong-ke (defaults to 170971). */
export function getExpectedAdminPassword(
  env: Record<string, string | undefined> = process.env,
): string {
  return (env.ADMIN_STATS_PASSWORD || DEFAULT_ADMIN_STATS_PASSWORD).trim();
}

/** Resolves the HMAC signing secret for the /api/admin-stats session cookie. */
export function getAdminSigningSecret(
  env: Record<string, string | undefined> = process.env,
): string {
  return (
    env.ADMIN_STATS_SECRET ||
    env.SNOOZE_SECRET ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.SUPABASE_SERVICE_KEY ||
    `vf-admin-stats-${getExpectedAdminPassword(env)}`
  );
}

/** Constant-time password comparison hashed via SHA-256 so input lengths never leak timing. */
export function verifyAdminPassword(input: string, expected: string): boolean {
  const cleanIn = input.trim();
  const cleanExp = expected.trim();
  if (!cleanIn || !cleanExp) return false;
  const a = createHash('sha256').update(cleanIn, 'utf8').digest();
  const b = createHash('sha256').update(cleanExp, 'utf8').digest();
  return timingSafeEqual(a, b);
}

/** Signs an HttpOnly session token (`issued.exp.sigHex`) valid for `ttlSec` seconds. */
export function signAdminSession(
  nowSec: number,
  secret: string,
  ttlSec = ADMIN_SESSION_TTL_SEC,
): string {
  const issued = Math.floor(nowSec);
  const exp = issued + Math.max(60, Math.floor(ttlSec));
  const payload = `${issued}.${exp}`;
  const sig = createHmac('sha256', secret).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

/** Verifies an HMAC-SHA256 admin session token against expiry and signature tampering. */
export function verifyAdminSession(
  token: string | null | undefined,
  nowSec: number,
  secret: string,
): boolean {
  if (!token || !secret) return false;
  const parts = token.trim().split('.');
  if (parts.length !== 3) return false;
  const [issuedStr, expStr, sigHex] = parts;
  const issued = Number(issuedStr);
  const exp = Number(expStr);
  if (!Number.isFinite(issued) || !Number.isFinite(exp) || issued > exp) {
    return false;
  }
  if (exp < nowSec) return false;
  if (!/^[0-9a-f]{64}$/i.test(sigHex)) return false;

  const expectedHex = createHmac('sha256', secret)
    .update(`${issued}.${exp}`)
    .digest('hex');
  const a = Buffer.from(sigHex.toLowerCase(), 'utf8');
  const b = Buffer.from(expectedHex.toLowerCase(), 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Safe single-line ticket pick formatter independent of DOM/Supabase client globals. */
export function formatTicketPickSummary(p: unknown): string {
  if (!p || typeof p !== 'object') return '—';
  const obj = p as Record<string, unknown>;
  if (Array.isArray(obj.nums)) {
    const nums = obj.nums.map((n) => pad(Number(n) || 0)).join(' ');
    const specials = Array.isArray(obj.specials)
      ? obj.specials.map((n) => pad(Number(n) || 0))
      : obj.special != null
        ? [pad(Number(obj.special) || 0)]
        : [];
    const spText = specials.length > 0 ? ` ĐB ${specials.join(' ')}` : '';
    const prefix =
      obj.bao === 5 && obj.nums.length === 5
        ? 'Bao 5: '
        : specials.length > 0 && (obj.nums.length > 5 || specials.length > 1)
          ? obj.nums.length === 5
            ? 'Bao ĐB: '
            : specials.length === 1
              ? `Bao ${obj.nums.length}: `
              : `Bao ${obj.nums.length}×${specials.length} ĐB: `
          : specials.length === 0 && obj.nums.length > 6
            ? `Bao ${obj.nums.length}: `
            : '';
    return `${prefix}${nums}${spText}`;
  }
  if (typeof obj.num === 'string') return obj.num;
  if (typeof obj.a === 'string' && typeof obj.b === 'string') {
    return `${obj.a} ${obj.b}`;
  }
  if (obj.bet && typeof obj.bet === 'object') {
    const bet = obj.bet as Record<string, unknown>;
    if (bet.type === 'one' && bet.num != null) return `Một số ${bet.num}`;
    if (bet.type === 'double' && bet.num != null) return `Trùng hai ${bet.num}`;
    if (bet.type === 'triple' && bet.num != null) return `Trùng ba ${bet.num}`;
    if (bet.type === 'triple_any') return 'Trùng ba bất kỳ';
    if (bet.type === 'sum' && bet.sum != null) return `Tổng ${bet.sum}`;
    if (bet.type === 'hilow' && typeof bet.side === 'string') {
      const sideMap: Record<string, string> = {
        low: 'Nhỏ',
        mid: 'Hòa',
        high: 'Lớn',
      };
      return sideMap[bet.side] ?? bet.side;
    }
  }
  return '—';
}

function settledGotOf(
  t: Pick<RawTicketRow, 'actual_won'>,
  s: RawSettlementRow | undefined,
): number {
  if (!s || (s.status !== 'settled' && s.status !== 'provisional')) return 0;
  if (s.prize_rule == null) return Number(t.actual_won ?? 0);
  return Number(t.actual_won ?? s.prize_after_tax ?? 0);
}

function maxIsoDate(
  candidates: Array<string | null | undefined>,
): string | null {
  let bestMs = -1;
  let bestIso: string | null = null;
  for (const c of candidates) {
    if (!c) continue;
    const ms = Date.parse(c);
    if (Number.isFinite(ms) && ms > bestMs) {
      bestMs = ms;
      bestIso = new Date(ms).toISOString();
    }
  }
  return bestIso;
}

function toVnDay(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return vnDate(ms);
}

/** Aggregates per-account and system-wide metrics across Vietlott tables only (shared Supabase safe). */
export function aggregateAdminStats(
  raw: RawAdminData,
  nowMs = Date.now(),
): AdminStatsPayload {
  const todayVn = vnDate(nowMs);
  const weekCutoffVn = addDays(todayVn, -6);
  const currentMonth = todayVn.slice(0, 7);

  const authMap = new Map<string, RawAuthUser>();
  for (const u of raw.authUsers) {
    if (u?.id) authMap.set(u.id, u);
  }

  const settingMap = new Map<string, RawSettingRow>();
  for (const st of raw.settings) {
    if (st?.owner) settingMap.set(st.owner, st);
  }

  const profileMap = new Map<string, RawProfileRow>();
  for (const pf of raw.profiles) {
    if (pf?.owner) profileMap.set(pf.owner, pf);
  }

  const settlementMap = new Map<string, RawSettlementRow>();
  for (const st of raw.settlements) {
    if (st?.ticket_id) settlementMap.set(st.ticket_id, st);
  }

  const favCountMap = new Map<string, number>();
  for (const fv of raw.favorites) {
    if (fv?.owner)
      favCountMap.set(fv.owner, (favCountMap.get(fv.owner) ?? 0) + 1);
  }

  const pushOwnerSet = new Set<string>();
  for (const p of raw.pushes) {
    if (p?.owner) pushOwnerSet.add(p.owner);
  }

  const ticketsByOwner = new Map<string, RawTicketRow[]>();
  for (const t of raw.tickets) {
    if (!t?.owner) continue;
    const list = ticketsByOwner.get(t.owner) ?? [];
    list.push(t);
    ticketsByOwner.set(t.owner, list);
  }

  // Only include accounts that belong to Vietlott Fortune in the shared Supabase project.
  const vietlottOwners = new Set<string>();
  for (const owner of settingMap.keys()) vietlottOwners.add(owner);
  for (const owner of profileMap.keys()) vietlottOwners.add(owner);
  for (const owner of ticketsByOwner.keys()) vietlottOwners.add(owner);
  for (const owner of favCountMap.keys()) vietlottOwners.add(owner);
  for (const owner of pushOwnerSet) vietlottOwners.add(owner);

  const globalByGame = new Map<
    GameCode,
    {
      tickets: number;
      settled: number;
      won: number;
      spent: number;
      returned: number;
    }
  >();

  let accountsWithTickets = 0;
  let activeToday = 0;
  let active7d = 0;
  let pushEnabledAccounts = 0;
  let withinBudgetAccounts = 0;
  let budgetModeAccounts = 0;
  let totalTickets = 0;
  let settledTickets = 0;
  let pendingTickets = 0;
  let wonTickets = 0;
  let totalSpent = 0;
  let settledSpent = 0;
  let totalReturned = 0;
  let monthTickets = 0;
  let monthSpent = 0;
  let monthReturned = 0;

  const accounts: AdminAccountStat[] = [];

  for (const owner of vietlottOwners) {
    const auth = authMap.get(owner);
    const setting = settingMap.get(owner);
    const profile = profileMap.get(owner);
    const ownerTickets = [...(ticketsByOwner.get(owner) ?? [])].sort((a, b) =>
      b.draw_at.localeCompare(a.draw_at),
    );
    const email = auth?.email ?? setting?.email ?? null;
    const displayName =
      profile?.nickname?.trim() ||
      auth?.user_metadata?.full_name?.trim() ||
      auth?.user_metadata?.name?.trim() ||
      (email ? email.split('@')[0] : '') ||
      `Tài khoản #${owner.slice(0, 6)}`;

    const plan = setting?.plan ?? DEFAULT_PLAN;
    const mode: AdminAccountStat['mode'] = !setting
      ? 'default'
      : isFreeMode({ plan })
        ? 'free'
        : 'budget';
    const budget = Number(setting?.budget ?? 1_000_000);
    const strategy = mode === 'budget' ? strategyOf(plan, budget) : null;
    const enabledGames = GAME_ORDER.filter((g) => Boolean(plan?.[g]?.on));
    const hasPush = pushOwnerSet.has(owner);
    if (hasPush) pushEnabledAccounts++;

    const acctGameMap = new Map<
      GameCode,
      {
        tickets: number;
        settled: number;
        won: number;
        spent: number;
        returned: number;
      }
    >();

    let acctSettled = 0;
    let acctPending = 0;
    let acctWon = 0;
    let acctSpent = 0;
    let acctSettledSpent = 0;
    let acctReturned = 0;
    let acctMonthTickets = 0;
    let acctMonthSpent = 0;
    let acctMonthReturned = 0;
    let acctActiveToday = false;
    let acctActive7d = false;

    const checkDay = (day: string | null) => {
      if (!day) return;
      if (day === todayVn) acctActiveToday = true;
      if (day >= weekCutoffVn) acctActive7d = true;
    };
    checkDay(toVnDay(auth?.last_sign_in_at));

    const recentTickets: AdminRecentTicket[] = [];

    for (let i = 0; i < ownerTickets.length; i++) {
      const t = ownerTickets[i];
      const s = settlementMap.get(t.id);
      const stake = Number(t.stake ?? 0);
      const fee = Number(t.fee ?? 0);
      const cost = stake + fee;
      const isSettled = s?.status === 'settled' || s?.status === 'provisional';
      const isPending = !s || s.status === 'open' || s.status === 'unverified';
      const got = settledGotOf(t, s);
      const isWon =
        isSettled &&
        (got > 0 ||
          Number(s?.prize_after_tax ?? 0) > 0 ||
          Number(t.actual_won ?? 0) > 0);

      acctSpent += cost;
      if (isSettled) {
        acctSettled++;
        acctSettledSpent += cost;
        acctReturned += got;
      }
      if (isPending) acctPending++;
      if (isWon) acctWon++;

      if (t.draw_date.startsWith(currentMonth)) {
        acctMonthTickets++;
        acctMonthSpent += cost;
        if (isSettled) acctMonthReturned += got;
      }

      checkDay(toVnDay(t.confirmed_at));

      const gAcct = acctGameMap.get(t.game) ?? {
        tickets: 0,
        settled: 0,
        won: 0,
        spent: 0,
        returned: 0,
      };
      gAcct.tickets++;
      gAcct.spent += cost;
      if (isSettled) {
        gAcct.settled++;
        gAcct.returned += got;
      }
      if (isWon) gAcct.won++;
      acctGameMap.set(t.game, gAcct);

      const gTot = globalByGame.get(t.game) ?? {
        tickets: 0,
        settled: 0,
        won: 0,
        spent: 0,
        returned: 0,
      };
      gTot.tickets++;
      gTot.spent += cost;
      if (isSettled) {
        gTot.settled++;
        gTot.returned += got;
      }
      if (isWon) gTot.won++;
      globalByGame.set(t.game, gTot);

      if (i < 5) {
        recentTickets.push({
          id: t.id,
          game: t.game,
          drawId: t.draw_id ?? null,
          drawDate: t.draw_date,
          pickText: formatTicketPickSummary(t.pick),
          stake,
          fee,
          got,
          status: s?.status ?? 'open',
          prizeLabel: s?.prize_label ?? null,
        });
      }
    }

    if (ownerTickets.length > 0) accountsWithTickets++;
    if (acctActiveToday) activeToday++;
    if (acctActive7d) active7d++;

    let withinBudgetThisMonth: boolean | null = null;
    if (mode === 'budget') {
      budgetModeAccounts++;
      withinBudgetThisMonth = acctMonthSpent <= budget;
      if (withinBudgetThisMonth) withinBudgetAccounts++;
    }

    totalTickets += ownerTickets.length;
    settledTickets += acctSettled;
    pendingTickets += acctPending;
    wonTickets += acctWon;
    totalSpent += acctSpent;
    settledSpent += acctSettledSpent;
    totalReturned += acctReturned;
    monthTickets += acctMonthTickets;
    monthSpent += acctMonthSpent;
    monthReturned += acctMonthReturned;

    const byGame: AdminGameBreakdown[] = GAME_ORDER.flatMap((g) => {
      const entry = acctGameMap.get(g);
      if (!entry) return [];
      return [{ game: g, ...entry, net: entry.returned - entry.spent }];
    });

    const lastActiveAt = maxIsoDate([
      ownerTickets[0]?.confirmed_at,
      ownerTickets[0]?.draw_at,
      auth?.last_sign_in_at,
      profile?.created_at,
      auth?.created_at,
    ]);

    accounts.push({
      owner,
      displayName,
      email,
      mode,
      strategy,
      budget,
      buyTime: (setting?.buy_time ?? '17:30').slice(0, 5),
      pausedUntil: setting?.pause_until ?? null,
      enabledGames,
      hasPush,
      favoritesCount: favCountMap.get(owner) ?? 0,
      ticketCount: ownerTickets.length,
      settledCount: acctSettled,
      pendingCount: acctPending,
      wonCount: acctWon,
      totalSpent: acctSpent,
      settledSpent: acctSettledSpent,
      totalReturned: acctReturned,
      net: acctReturned - acctSpent,
      monthTickets: acctMonthTickets,
      monthSpent: acctMonthSpent,
      monthReturned: acctMonthReturned,
      withinBudgetThisMonth,
      createdAt: auth?.created_at ?? profile?.created_at ?? null,
      lastActiveAt,
      byGame,
      recentTickets,
    });
  }

  accounts.sort(
    (a, b) =>
      b.totalSpent - a.totalSpent ||
      b.ticketCount - a.ticketCount ||
      (b.lastActiveAt ?? '').localeCompare(a.lastActiveAt ?? '') ||
      a.displayName.localeCompare(b.displayName, 'vi'),
  );

  const byGame: AdminGameBreakdown[] = GAME_ORDER.flatMap((g) => {
    const entry = globalByGame.get(g);
    if (!entry) return [];
    return [{ game: g, ...entry, net: entry.returned - entry.spent }];
  });

  return {
    summary: {
      generatedAt: new Date(nowMs).toISOString(),
      lastSyncAt: raw.lastSyncAt ?? null,
      currentMonth,
      totalAccounts: accounts.length,
      accountsWithTickets,
      activeToday,
      active7d,
      pushEnabledAccounts,
      withinBudgetAccounts,
      budgetModeAccounts,
      totalTickets,
      settledTickets,
      pendingTickets,
      wonTickets,
      totalSpent,
      settledSpent,
      totalReturned,
      net: totalReturned - totalSpent,
      monthTickets,
      monthSpent,
      monthReturned,
      byGame,
    },
    accounts,
  };
}
