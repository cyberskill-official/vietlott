// Browser-side data access (anon key + RLS) and the ticket ledger shared by the Today and Sổ vé pages.
import { createClient } from '@supabase/supabase-js';
import type { BtDraw } from './backtest.ts';
import {
  clearSoveCache,
  getOutboxTickets,
  loadOfflineCache,
  saveSoveCache,
} from './outbox.ts';
import {
  type BingoBet,
  type CandidatePick,
  type CrowdWeights,
  derivePick,
  derivePickCandidates,
  type GameCode,
  type Pick,
} from './picks.ts';
import {
  expectedReturn,
  freeSlots,
  gameJackpotEntry,
  isFreeMode,
  isSmartFilter,
  isSplitDraw,
  isTelemetryStale,
  type Jackpots,
  type JackpotTelemetry,
  type Lotto535Jackpot,
  type Market,
  type Mega645Jackpot,
  monthPlan,
  type PlanMode,
  type PlanSettings,
  type Power655Jackpot,
  plannedSlots,
  type SettingsHistory,
  settingsFor,
  suggestPlan,
  type TelemetryStatus,
  telemetryAgeHours,
} from './planner.ts';
import {
  afterTax,
  LOTTO535_MAIN_MAX,
  nCr,
  type Prize,
  SYSTEM_SIZES_6,
  type SystemGame,
  type SystemPick,
  type SystemSettlement,
  type SystemTierHit,
  settle,
  settleSystemBet,
  systemBetMeta,
  systemPickToPick,
  toSystemPick,
} from './prizes.ts';
import {
  addDays,
  BINGO_SAFE_LEAD_MS,
  bingoSlotAt,
  bingoSlotById,
  bingoSlotFor,
  consecutiveSlots,
  dataGameOf,
  expectedIdForSlot,
  GAME_ORDER,
  GAME_START_DATES,
  GAMES,
  msFromVN,
  pad,
  type Slot,
  setBingoRefs,
  slotFromDrawId,
  slotIndexOfDraw,
  slotKey,
  slotOf,
  slotsBetween,
  vnDate,
  vnParts,
} from './schedule.ts';

export const PLAN_DRAFT_STORAGE_KEY = 'vf_plan_draft_v1';
export const CHECK_DRAFT_STORAGE_KEY = 'vf_check_draft_v1';

export {
  BINGO_SAFE_LEAD_MS,
  type BingoBet,
  type CandidatePick,
  consecutiveSlots,
  derivePickCandidates,
  freeSlots,
  GAME_START_DATES,
  gameJackpotEntry,
  isFreeMode,
  isSmartFilter,
  isTelemetryStale,
  type JackpotTelemetry,
  type Lotto535Jackpot,
  type Mega645Jackpot,
  type PlanMode,
  type Power655Jackpot,
  SYSTEM_SIZES_6,
  type SystemGame,
  type SystemPick,
  type SystemSettlement,
  type SystemTierHit,
  settleSystemBet,
  slotFromDrawId,
  systemBetMeta,
  systemPickToPick,
  type TelemetryStatus,
  telemetryAgeHours,
  toSystemPick,
};

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
  { db: { retry: false } },
);

export type Settings = PlanSettings & {
  salt: string;
  avoidPopular: boolean;
  startDate: string | null;
  email: string | null;
  reminderMin: number;
  pauseUntil: string | null;
};
export type Ticket = {
  id: string;
  game: GameCode;
  draw_key: string;
  draw_date: string;
  draw_ti: number;
  draw_id: number | null;
  draw_at: string;
  pick: Pick;
  method: string;
  stake: number;
  fee: number;
  confirmed_at: string;
  actual_won: number | null;
  note?: string | null;
};
export type Settlement = {
  ticket_id: string;
  status: 'open' | 'unverified' | 'provisional' | 'settled' | 'conflict';
  prize_label: string | null;
  prize_rule: number | null;
  prize_after_tax: number | null;
};
export type LastDraw = { draw_id: number; draw_date: string };
export type DataGame =
  | 'power655'
  | 'mega645'
  | 'lotto535'
  | 'max3d'
  | 'max3dpro'
  | 'bingo18';
export const DATA_GAMES: DataGame[] = [
  'power655',
  'mega645',
  'lotto535',
  'max3d',
  'max3dpro',
  'bingo18',
];

/** Signed-in, registered account; null for a guest (public dashboard only). */
export type User = { id: string; email: string; name?: string | null };
export type Profile = { nickname: string | null; share_wins: boolean };
export type FavoritePick = {
  id: string;
  game: GameCode;
  label: string | null;
  pick: Pick;
  created_at: string;
};
export type Ctx = {
  user: User | null;
  profile: Profile;
  settings: Settings;
  history: SettingsHistory;
  tickets: Ticket[];
  settlements: Record<string, Settlement>;
  favorites: FavoritePick[];
  last: Partial<Record<DataGame, LastDraw>>;
  lastSync: string | null;
  signal: Signal;
  jackpotRuns: JackpotRun[];
  isOffline?: boolean;
  sessionExpired?: boolean;
  sessionEmail?: string | null;
};
/** summary.jackpots of a crawl (see planner.ts Jackpots), ascending by time; empty until the crawler publishes them. */
export type JackpotRun = {
  at: number;
  jackpots: Jackpots;
  signal?: Signal | null;
  market?: Market | null;
  bingo?: { date: string; first_id: number } | null;
};
/** Published by scripts/methods.ts after each crawl. Max 3D+ follows Max 3D. null = no strategy passed, picks stay random. */
export type Signal = Record<
  'max3d' | 'max3dpro',
  {
    unit: number;
    weak: boolean;
    z: number;
    pooledZ: number | null;
    mean?: number;
  } | null
> & {
  lotto535?: {
    special: number;
    ratio: number;
    n?: number;
    specials?: { special: number; ratio: number; n?: number }[];
  } | null;
  lotto535Specials?: { special: number; ratio: number }[] | null;
  crowdWeights?: Partial<CrowdWeights> | null;
}; // least-picked Lotto 5/35 special numbers & empirically calibrated anti-crowding multipliers

type RawApiError = {
  message?: unknown;
  status?: unknown;
  code?: unknown;
  details?: unknown;
  hint?: unknown;
};

function apiErrorParts(raw: unknown): {
  msg: string;
  status: number | null;
  code: string;
} {
  if (raw instanceof Error) {
    const extra = raw as Error & RawApiError;
    return {
      msg: raw.message || '',
      status: typeof extra.status === 'number' ? extra.status : null,
      code: typeof extra.code === 'string' ? extra.code : '',
    };
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as RawApiError;
    const msg = [obj.message, obj.details, obj.hint]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join(' ');
    return {
      msg,
      status: typeof obj.status === 'number' ? obj.status : null,
      code: typeof obj.code === 'string' ? obj.code : '',
    };
  }
  return {
    msg: typeof raw === 'string' ? raw : raw == null ? '' : String(raw),
    status: null,
    code: '',
  };
}

/** True when an error or HTTP/Supabase response indicates an expired or invalid 401 session. */
export function isAuthExpiredError(raw: unknown): boolean {
  const { msg, status, code } = apiErrorParts(raw);
  return (
    status === 401 ||
    code === 'PGRST301' ||
    /\b401\b|jwt\s*expired|invalid\s*jwt|invalid.*token|unauthorized|session[_\s]*(not[_\s]*found|expired)|refresh_token_not_found|user\s+from\s+sub\s+claim.*does\s+not\s+exist/i.test(
      msg,
    )
  );
}

/** True when an error indicates network / transport / timeout failure eligible for offline outbox fallback. */
export function isNetworkError(raw: unknown): boolean {
  if (!raw) return false;
  if (typeof raw === 'object') {
    const e = raw as { isNetwork?: unknown; name?: unknown };
    if (e.isNetwork === true) return true;
    const name = String(e.name ?? '');
    if (name === 'AbortError' || name === 'TimeoutError') return true;
  }
  const { msg, status } = apiErrorParts(raw);
  if (status === 408) return true;
  return /failed to fetch|fetch failed|networkerror|load failed|network request failed|timed?\s*out|không kết nối được máy chủ/i.test(
    msg,
  );
}

/** Maps Supabase/PostgREST/HTTP technical error codes (401, 422, 500, 42501, network) to plain Vietnamese user guidance. */
export function translateApiError(
  raw: unknown,
  fallback = 'Không thực hiện được lúc này. Vui lòng thử lại.',
): string {
  const { msg, status, code } = apiErrorParts(raw);
  if (isAuthExpiredError(raw)) {
    return 'Phiên đăng nhập đã hết hạn. Bấm Đăng nhập lại để lưu và đồng bộ tiếp mà không mất dữ liệu.';
  }
  if (
    status === 422 ||
    code === '23514' ||
    code === '23505' ||
    code === '22P02' ||
    code === '23502' ||
    /\b422\b|check constraint|violates.*constraint|new row violates|unprocessable/i.test(
      msg,
    )
  ) {
    return 'Dữ liệu vé chưa khớp kỳ quay hoặc mệnh giá. Hãy kiểm tra lại rồi bấm Thử lại.';
  }
  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    /\b50[0234]\b|internal server error|bad gateway|service unavailable/i.test(
      msg,
    )
  ) {
    return 'Máy chủ kết quả đang bận. Dữ liệu của bạn vẫn được giữ — vui lòng thử lại sau vài giây.';
  }
  if (code === '42501' || /row-level security|permission denied/i.test(msg)) {
    return 'Không lưu được vé (quá hạn 30 ngày hoặc phiên không đủ quyền thao tác).';
  }
  if (isNetworkError(raw)) {
    return 'Không kết nối được máy chủ lúc này. Dữ liệu đã nhập vẫn được giữ trên máy.';
  }
  return msg.trim() || fallback;
}

export class ApiError extends Error {
  status?: number;
  code?: string;
  isNetwork?: boolean;
  constructor(
    message: string,
    meta?: { status?: number | null; code?: string; isNetwork?: boolean },
  ) {
    super(message);
    if (meta?.status != null) this.status = meta.status;
    if (meta?.code) this.code = meta.code;
    if (meta?.isNetwork) this.isNetwork = true;
  }
}

function throwApiError(raw: unknown, fallback: string): never {
  const { status, code } = apiErrorParts(raw);
  throw new ApiError(translateApiError(raw, fallback), {
    status,
    code,
    isNetwork: isNetworkError(raw),
  });
}

async function q<T>(
  p: PromiseLike<{
    data: T | null;
    error: { message: string; status?: number; code?: string } | null;
  }>,
): Promise<T> {
  const { data, error } = await p;
  if (error) {
    throw new ApiError(error.message, {
      status: error.status ?? null,
      code: error.code,
    });
  }
  return data as T;
}

/** Auth is shared with other apps in the Supabase project, so "signed in" is not "registered here": registration = this tag in user_metadata. */
export const APP = 'vietlott';
export const LEGACY_SHARED_SALT = 'VF-2026';

/** True when an account still uses the pre-migration shared default salt (`VF-2026`). */
export function isLegacySharedSalt(salt?: string | null): boolean {
  return !salt || salt.trim() === '' || salt.trim() === LEGACY_SHARED_SALT;
}

/** Unsubscribes active Web Push + deletes its server row, clears offline ticket cache, then signs out locally. */
export async function signOutSafely(): Promise<void> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      navigator.onLine !== false
    ) {
      const cleanupPush = async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager?.getSubscription();
        if (sub?.endpoint) {
          await supabase
            .from('vietlott_push')
            .delete()
            .eq('endpoint', sub.endpoint);
          await sub.unsubscribe().catch(() => false);
        }
      };
      await Promise.race([
        cleanupPush(),
        new Promise<void>((r) => setTimeout(r, 1_500)),
      ]).catch(() => {});
    }
  } catch {}
  await clearSoveCache().catch(() => {});
  try {
    await supabase.auth.signOut({ scope: 'local' });
  } catch {}
}

/** Generates an independent per-account deterministic seed (`VF-XXXXXXXX`, 32-bit random hex). */
export function generateUserSalt(): string {
  const bytes = new Uint8Array(4);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 4; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `VF-${hex}`;
}

const DEFAULT_SETTINGS: Settings = {
  salt: LEGACY_SHARED_SALT,
  budget: 1_000_000,
  buyTime: '17:30',
  avoidPopular: true,
  startDate: null,
  email: null,
  reminderMin: 15,
  pauseUntil: null,
  plan: suggestPlan('return', 1_000_000),
};

/** Offline-cached tickets the signed-in player may see: only their own (rows from `select('*')` carry `owner`); none for a guest. */
export function cachedTicketsFor(
  tickets: Ticket[] | null | undefined,
  meId: string | null | undefined,
): Ticket[] {
  if (!meId) return [];
  return (tickets ?? []).filter((t) => {
    const owner = (t as Ticket & { owner?: string | null }).owner;
    return !owner || owner === meId;
  });
}

/** Races a promise against a clear timeout so slow or hung network responses fail cleanly with a retry option. */
export function withTimeout<T>(
  promise: PromiseLike<T>,
  ms = 6_000,
  label = 'Hết thời gian kết nối máy chủ.',
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error(label)), ms);
    Promise.resolve(promise).then(
      (v) => {
        clearTimeout(id);
        resolve(v);
      },
      (e) => {
        clearTimeout(id);
        reject(e);
      },
    );
  });
}

let inflightLoadCtx: Promise<Ctx> | null = null;

/** Everything a page needs, in one round of parallel requests. Guests (or accounts not registered here) get only the public part.
 *  Concurrent callers (Shell + useCtx on mount) share the one in-flight Promise; it is cleared once settled so later calls fetch fresh. */
export function loadCtx(): Promise<Ctx> {
  if (inflightLoadCtx) return inflightLoadCtx;
  const p = (async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    let sessionExpired = false;
    let sessionEmail: string | null = null;
    let user = null as null | {
      id: string;
      email?: string;
      user_metadata?: Record<string, unknown>;
    };
    if (session) {
      let authErr: unknown = null;
      try {
        const userRes = await supabase.auth.getUser();
        user = userRes.data?.user ?? null;
        if (userRes.error) authErr = userRes.error;
      } catch (e) {
        user = null;
        authErr = e;
      }
      if (!user) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          // In offline mode: retain session.user without destroying authentication
          user = session.user as unknown as {
            id: string;
            email?: string;
            user_metadata?: Record<string, unknown>;
          };
        } else {
          // Session existed locally for this app, but server rejected/expired it (401/JWT expired): surface explicit recovery rather than silently dropping to Guest
          const hadRegisteredSession = session.user?.user_metadata?.app === APP;
          if (hadRegisteredSession || isAuthExpiredError(authErr)) {
            sessionExpired = true;
            sessionEmail = session.user?.email ?? null;
          } else {
            await supabase.auth.signOut({ scope: 'local' });
          }
        }
      }
    }
    const me = user?.user_metadata?.app === APP ? user : null;
    const today = vnDate(Date.now());
    const pub = Promise.all([
      q(
        supabase
          .from('vietlott_sync_runs')
          .select('ran_at')
          .order('id', { ascending: false })
          .limit(1),
      ),
      q(
        supabase
          .from('vietlott_sync_runs')
          .select('signal:summary->signal')
          .not('summary->signal', 'is', null)
          .order('id', { ascending: false })
          .limit(1),
      ),
      // ponytail: last 1000 crawls with jackpots (≈ 11 months at 3/day); older released draws would show as "không chơi" again.
      q(
        supabase
          .from('vietlott_sync_runs')
          .select(
            'ran_at,jackpots:summary->jackpots,signal:summary->signal,market:summary->market,bingo:summary->bingo_ref',
          )
          .not('summary->jackpots', 'is', null)
          .order('id', { ascending: false })
          .limit(1000),
      ),
      Promise.all(
        DATA_GAMES.map((g) =>
          q(
            supabase
              .from('vietlott_draws')
              .select('draw_id,draw_date')
              .eq('game', g)
              .neq('status', 'conflict')
              .order('draw_id', { ascending: false })
              .limit(1),
          ),
        ),
      ),
    ]);
    const settingsPromise = me
      ? (async () => {
          let row: Record<string, unknown> | null = (await q(
            supabase.from('vietlott_settings').select('*').maybeSingle(),
          )) as Record<string, unknown> | null;
          if (!row) {
            // two pages (or React strict mode) can race here: DO NOTHING on conflict, then read whichever row won
            await q(
              supabase.from('vietlott_settings').upsert(
                {
                  owner: me.id,
                  email: me.email,
                  salt: generateUserSalt(),
                  start_date: today,
                  plan: suggestPlan('return', DEFAULT_SETTINGS.budget),
                },
                { onConflict: 'owner', ignoreDuplicates: true },
              ),
            );
            row = (await q(
              supabase.from('vietlott_settings').select('*').single(),
            )) as Record<string, unknown> | null;
          }
          return row;
        })()
      : Promise.resolve(null);
    const fetchAllPages = async <T>(baseQuery: {
      range?: (
        from: number,
        to: number,
      ) => PromiseLike<{
        data: T[] | null;
        error: { message: string; status?: number; code?: string } | null;
      }>;
    }): Promise<T[]> => {
      if (typeof baseQuery.range !== 'function') {
        return ((await q(
          baseQuery as unknown as PromiseLike<{
            data: T[] | null;
            error: { message: string; status?: number; code?: string } | null;
          }>,
        )) ?? []) as T[];
      }
      const pageSize = 1000;
      const all: T[] = [];
      for (let from = 0; ; from += pageSize) {
        const batch =
          (await q(baseQuery.range(from, from + pageSize - 1))) ?? [];
        all.push(...batch);
        if (batch.length < pageSize) break;
      }
      return all;
    };

    const mine = me
      ? Promise.all([
          fetchAllPages<Ticket>(
            supabase
              .from('vietlott_tickets')
              .select('*')
              .order('draw_at', { ascending: false })
              .order('id', { ascending: true }) as unknown as {
              range?: (
                from: number,
                to: number,
              ) => PromiseLike<{
                data: Ticket[] | null;
                error: {
                  message: string;
                  status?: number;
                  code?: string;
                } | null;
              }>;
            },
          ),
          fetchAllPages<Settlement>(
            supabase
              .from('vietlott_settlements')
              .select('*')
              .order('ticket_id', { ascending: true }) as unknown as {
              range?: (
                from: number,
                to: number,
              ) => PromiseLike<{
                data: Settlement[] | null;
                error: {
                  message: string;
                  status?: number;
                  code?: string;
                } | null;
              }>;
            },
          ),
          q(
            supabase
              .from('vietlott_settings_history')
              .select('effective_from,settings')
              .order('effective_from'),
          ),
          q(
            supabase.from('vietlott_profiles').select('nickname').maybeSingle(),
          ),
          supabase
            .from('vietlott_favorite_picks')
            .select('id,game,label,pick,created_at')
            .order('created_at', { ascending: true })
            .then(({ data, error }) => {
              if (error) {
                console.warn(
                  'vietlott_favorite_picks load error:',
                  error.message,
                );
                return [] as FavoritePick[];
              }
              return (data ?? []) as FavoritePick[];
            }),
        ])
      : Promise.resolve([[], [], [], null, []] as const);
    let isOffline = false;
    let pubData: [unknown, unknown, unknown, unknown];
    let mineData: [unknown, unknown, unknown, unknown, unknown];
    let srowData: unknown;
    try {
      [pubData, mineData, srowData] = (await withTimeout(
        Promise.all([pub, mine, settingsPromise]),
        6_000,
      )) as [
        [unknown, unknown, unknown, unknown],
        [unknown, unknown, unknown, unknown, unknown],
        unknown,
      ];
    } catch (e: unknown) {
      const isOfflineError =
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        isNetworkError(e);
      if (
        isOfflineError &&
        (me != null ||
          (typeof navigator !== 'undefined' && navigator.onLine === false))
      ) {
        isOffline = true;
        const cached = loadOfflineCache();
        const cachedTickets = cachedTicketsFor(cached?.tickets, me?.id);
        const cachedSettlements = cached?.settlements ?? {};
        pubData = [[], null, [], DATA_GAMES.map(() => [])];
        mineData = [
          cachedTickets,
          Object.values(cachedSettlements),
          [],
          null,
          [],
        ];
        srowData = null;
      } else if (isAuthExpiredError(e)) {
        sessionExpired = true;
        sessionEmail = me?.email ?? session?.user?.email ?? null;
        const cached = loadOfflineCache();
        const cachedTickets = cachedTicketsFor(cached?.tickets, me?.id);
        const cachedSettlements = cached?.settlements ?? {};
        pubData = (await withTimeout(pub, 6_000)) as [
          unknown,
          unknown,
          unknown,
          unknown,
        ];
        mineData = [
          cachedTickets,
          Object.values(cachedSettlements),
          [],
          null,
          [],
        ];
        srowData = null;
      } else {
        throw e;
      }
    }
    const [runs, sig, jruns, lasts] = pubData;
    const [tickets, settlements, history, profile, favorites] = mineData;
    const srow = srowData;
    type JackpotRunRow = {
      ran_at: string;
      jackpots: Jackpots;
      signal?: JackpotRun['signal'];
      market?: Market | null;
      bingo?: { date: string; first_id: number } | null;
    };
    type SyncRunRow = { ran_at?: string | null };
    type SignalRow = { signal?: Ctx['signal'] };
    type RawSettingsRow = {
      salt: string;
      budget: number;
      buy_time: string;
      avoid_popular: boolean;
      start_date: string | null;
      email: string | null;
      reminder_min: number;
      pause_until?: string | null;
      fee_pct?: number | null;
      plan?: PlanSettings['plan'];
    };
    if (!isOffline) {
      setBingoRefs(
        (jruns as JackpotRunRow[]).flatMap((r) =>
          r.bingo ? [{ date: r.bingo.date, firstId: r.bingo.first_id }] : [],
        ),
      );
    }
    const s = srow as RawSettingsRow | null;
    let hist = history as SettingsHistory;
    const lastFeePct = hist[hist.length - 1]?.settings.feePct;
    const fee = s?.fee_pct ?? lastFeePct;
    const settings: Settings = s
      ? {
          salt: s.salt,
          budget: s.budget,
          buyTime: String(s.buy_time).slice(0, 5),
          avoidPopular: s.avoid_popular,
          startDate: s.start_date,
          email: s.email,
          reminderMin: s.reminder_min,
          pauseUntil: s.pause_until ?? null,
          plan: s.plan ?? DEFAULT_SETTINGS.plan,
          ...(fee != null ? { feePct: fee } : {}),
        }
      : DEFAULT_SETTINGS;
    if (me && !hist.length && srow) {
      try {
        await saveHistory(settings, settings.startDate ?? today);
      } catch {}
      hist = [
        {
          effective_from: settings.startDate ?? today,
          settings: planPart(settings),
        },
      ];
    }
    const settlementMap: Record<string, Settlement> = Object.fromEntries(
      (settlements as Settlement[]).map((x) => [x.ticket_id, x]),
    );
    // Instant 0ms settlement fallback: if a bought/late-recorded ticket has passed draw_at and has no settled/provisional/conflict
    // row in vietlott_settlements yet, check vietlott_draws immediately so the player sees the result without waiting for CI.
    const nowMs = Date.now();
    const pendingTickets = (tickets as Ticket[]).filter((t) => {
      const st = settlementMap[t.id]?.status;
      return (
        Date.parse(t.draw_at) <= nowMs &&
        st !== 'settled' &&
        st !== 'provisional' &&
        st !== 'conflict'
      );
    });
    if (pendingTickets.length > 0) {
      try {
        const bingoIds = [
          ...new Set(
            pendingTickets
              .filter((t) => t.game === 'bingo18' && t.draw_id != null)
              .map((t) => t.draw_id as number),
          ),
        ];
        const byGameDates = new Map<DataGame, Set<string>>();
        type FetchedDrawRow = {
          game: DataGame;
          draw_id: number;
          draw_date: string;
          draw_time?: string | null;
          numbers: (number | string)[];
          status: string;
          prizes?: { tier: string; winners?: number; value?: number }[] | null;
        };
        for (const t of pendingTickets) {
          if (t.game === 'bingo18' || !t.draw_date) continue;
          const dg = dataGameOf(t.game) as DataGame;
          const dateSet = byGameDates.get(dg) ?? new Set<string>();
          dateSet.add(t.draw_date);
          byGameDates.set(dg, dateSet);
        }
        const queries: Promise<FetchedDrawRow[]>[] = [];
        if (bingoIds.length > 0) {
          queries.push(
            q(
              supabase
                .from('vietlott_draws')
                .select(
                  'game,draw_id,draw_date,draw_time,numbers,status,prizes',
                )
                .eq('game', 'bingo18')
                .in('draw_id', bingoIds),
            ),
          );
        }
        for (const [dg, dates] of byGameDates.entries()) {
          queries.push(
            q(
              supabase
                .from('vietlott_draws')
                .select(
                  'game,draw_id,draw_date,draw_time,numbers,status,prizes',
                )
                .eq('game', dg)
                .in('draw_date', [...dates]),
            ),
          );
        }
        const fetchedDraws = (await Promise.all(queries)).flat();
        for (const t of pendingTickets) {
          const dg = dataGameOf(t.game);
          const match =
            t.game === 'bingo18'
              ? fetchedDraws.find(
                  (d) => d.game === 'bingo18' && d.draw_id === t.draw_id,
                )
              : fetchedDraws.find(
                  (d) =>
                    d.game === dg &&
                    d.draw_date === t.draw_date &&
                    (t.game !== 'lotto535' ||
                      String(d.draw_time ?? '').slice(0, 5) ===
                        (t.draw_ti === 0 ? '13:00' : '21:00')),
                );
          if (match) {
            settlementMap[t.id] = computeInstantSettlement(t, match);
          }
        }
      } catch {
        // Non-fatal: fall back to stored settlements if offline or query fails
      }
    }
    const rawMetaName =
      typeof me?.user_metadata?.name === 'string'
        ? me.user_metadata.name.trim()
        : typeof me?.user_metadata?.full_name === 'string'
          ? me.user_metadata.full_name.trim()
          : '';
    const profileNick =
      (profile as { nickname?: string | null } | null)?.nickname?.trim() || '';
    const displayName = profileNick || rawMetaName || null;
    if (
      typeof window !== 'undefined' &&
      me &&
      typeof window.dispatchEvent === 'function'
    ) {
      window.dispatchEvent(new CustomEvent('vf-name', { detail: displayName }));
    }
    const effectiveUser = me
      ? { id: me.id, email: me.email ?? '', name: displayName }
      : isOffline && user
        ? { id: user.id, email: user.email ?? '', name: displayName }
        : null;
    const nextLastSync = (runs as SyncRunRow[])?.[0]?.ran_at ?? null;
    if (nextLastSync && nextLastSync !== lastHistSyncKey) {
      lastHistSyncKey = nextLastSync;
      histDrawsMemo.clear();
    }
    const ctxResult: Ctx = {
      user: effectiveUser,
      profile: {
        nickname: displayName,
        share_wins: false,
      },
      settings,
      history: hist,
      tickets: tickets as Ticket[],
      settlements: settlementMap,
      favorites: (favorites as FavoritePick[]) ?? [],
      last: Object.fromEntries(
        DATA_GAMES.map((g, i) => [
          g,
          ((lasts as unknown[][])?.[i] as LastDraw[])?.[0],
        ]).filter(([, v]) => v),
      ),
      lastSync: nextLastSync,
      signal: (sig as SignalRow[])?.[0]?.signal ?? {
        max3d: null,
        max3dpro: null,
      },
      jackpotRuns: (jruns as JackpotRunRow[])
        .map((r) => ({
          at: Date.parse(r.ran_at),
          jackpots: r.jackpots,
          signal: r.signal ?? null,
          market: r.market ?? null,
        }))
        .reverse(),
      isOffline,
      ...(sessionExpired ? { sessionExpired: true, sessionEmail } : {}),
    };
    // Signed in and online: always refresh, so deleting every ticket (or switching account) clears the old cache.
    if (!isOffline && me) {
      saveSoveCache(ctxResult.tickets, ctxResult.settlements);
    }
    if (
      typeof window !== 'undefined' &&
      typeof window.dispatchEvent === 'function'
    ) {
      window.dispatchEvent(new CustomEvent('vf-ctx', { detail: ctxResult }));
    }
    return ctxResult;
  })().finally(() => {
    inflightLoadCtx = null;
  });
  inflightLoadCtx = p;
  return p;
}

const PAID_TIER_MAP: Partial<Record<GameCode, Record<string, string>>> = {
  power655: { 'Jackpot 1': 'J.pot', 'Jackpot 2': 'Jpot2' },
  mega645: { Jackpot: 'J.pot' },
  lotto535: {
    'Độc đắc': 'J.pot',
    'Giải Nhất': 'G.1',
    'Giải Nhì': 'G.2',
    'Giải Ba': 'G.3',
    'Giải Tư': 'G.4',
    'Giải Năm': 'G.5',
    'Khuyến khích': 'KK',
  },
};

function validPaidTierValue(
  tierKey: string,
  row:
    | { tier: string; winners?: number | null; value?: number | null }
    | undefined,
): number | null {
  if (!row || typeof row.value !== 'number' || !(row.value > 0)) return null;
  if (tierKey === 'J.pot' || tierKey === 'Jpot2') {
    return (row.winners ?? 0) > 0 ? row.value : null;
  }
  if (row.winners != null && row.winners <= 0) return null;
  return row.value;
}

/** Settle a ticket pick against a draw's numbers and override shared/split tier amounts from draw.prizes when available. */
export function paidPrize(
  game: GameCode,
  pick: Pick,
  draw: {
    numbers: (number | string)[];
    prizes?:
      | { tier: string; winners?: number | null; value?: number | null }[]
      | null;
  },
  stake = GAMES[game].stake,
): Prize {
  const sp = toSystemPick(game, pick);
  if (sp) {
    const ss = paidSystemPrize(sp, draw);
    if (ss.wonCombinations === 0 && !ss.hasUnresolvedJackpot) {
      return { label: 'Không trúng', amount: 0 };
    }
    const top = ss.tiers[0]?.label ?? 'Trúng thưởng';
    const extra =
      ss.wonCombinations > 1 ? ` (+${ss.wonCombinations - 1} giải)` : '';
    return {
      label: `${ss.label}: ${top}${extra}`,
      amount: ss.hasUnresolvedJackpot ? null : ss.knownGross,
    };
  }
  const p = settle(game, pick, draw.numbers, stake);
  let amt = p.amount;
  const tierKey = PAID_TIER_MAP[game]?.[p.label];
  if (tierKey && Array.isArray(draw.prizes)) {
    const row = draw.prizes.find((x) => x.tier === tierKey);
    const val = validPaidTierValue(tierKey, row);
    if (val != null) {
      amt = Math.floor((val * stake) / 10000);
    }
  }
  return { label: p.label, amount: amt };
}

/** Settle a Vé Bao system pick against a draw's numbers, overriding shared/split tier amounts from draw.prizes when available. */
export function paidSystemPrize(
  sp: SystemPick,
  draw: {
    numbers: (number | string)[];
    prizes?:
      | { tier: string; winners?: number | null; value?: number | null }[]
      | null;
  },
): SystemSettlement {
  const unitOverrides: Record<string, number | null> = {};
  const tierMap = PAID_TIER_MAP[sp.game];
  if (tierMap && Array.isArray(draw.prizes)) {
    for (const [label, tierKey] of Object.entries(tierMap)) {
      const row = draw.prizes.find((x) => x.tier === tierKey);
      const val = validPaidTierValue(tierKey, row);
      if (val != null) {
        unitOverrides[label] = val;
      }
    }
  }
  return settleSystemBet(sp, draw.numbers, unitOverrides);
}

/** Pure instant settlement computation matching crawler/crawl.py settle_tickets() for late-recorded or not-yet-settled tickets. */
export function computeInstantSettlement(
  t: Pick_<Ticket, 'id' | 'game' | 'pick' | 'stake' | 'draw_date'>,
  draw: {
    numbers: (number | string)[];
    status: string;
    prizes?: { tier: string; winners?: number; value?: number }[] | null;
  },
): Settlement {
  if (draw.status === 'conflict') {
    return {
      ticket_id: t.id,
      status: 'conflict',
      prize_label: null,
      prize_rule: null,
      prize_after_tax: null,
    };
  }
  const p = paidPrize(t.game, t.pick, draw, t.stake);
  const amt = p.amount;
  const afterTaxAmt = amt == null ? null : afterTax(amt, true, t.draw_date);
  return {
    ticket_id: t.id,
    status:
      draw.status === 'single' || draw.status === 'mirror'
        ? 'provisional'
        : 'settled',
    prize_label: p.label,
    prize_rule: amt,
    prize_after_tax: afterTaxAmt,
  };
}

const planPart = (
  s: PlanSettings & { buy_time?: string; fee_pct?: number },
): PlanSettings => {
  const mode = s.mode ?? s.plan?._mode;
  const smartFilter = s.smartFilter ?? s.plan?._smartFilter;
  const plan: PlanSettings['plan'] = {
    ...s.plan,
    ...(mode === 'free' ? { _mode: 'free' as const } : {}),
    ...(smartFilter != null ? { _smartFilter: !!smartFilter } : {}),
  };
  if (mode !== 'free') delete plan._mode;
  const rawBuyTime = s.buyTime ?? s.buy_time;
  const feePct = s.feePct ?? s.fee_pct;
  return {
    budget: s.budget,
    buyTime: rawBuyTime ?? DEFAULT_SETTINGS.buyTime,
    plan,
    ...(mode === 'free' ? { mode: 'free' as const } : {}),
    ...(smartFilter != null ? { smartFilter: !!smartFilter } : {}),
    ...(feePct != null ? { feePct } : {}),
  };
};
/** Month -> plan settings in force, from the saved history (past months never re-plan). */
export const planFor = (ctx: Ctx) => (y: number, m: number) =>
  settingsFor(ctx.history, y, m, ctx.settings);
/** Jackpots in force at a moment: the latest crawl at or before it (for a future draw, the current ones); null before any crawl published them. */
export const jackpotsAt =
  (ctx: Ctx) =>
  (ms: number): Jackpots | null => {
    const r = ctx.jackpotRuns;
    for (let i = r.length - 1; i >= 0; i--)
      if (r[i].at <= ms)
        return { ...r[i].jackpots, at: r[i].at, market: r[i].market };
    return null;
  };
/** Record the plan settings as in force from a date (upsert: one row per day). */
export async function saveHistory(s: PlanSettings, from: string) {
  const { error } = await supabase
    .from('vietlott_settings_history')
    .upsert(
      { effective_from: from, settings: planPart(s) },
      { onConflict: 'owner,effective_from' },
    );
  if (error) throw new Error(error.message);
}

/** Validated pinned defaultPick ("Số ruột đang nuôi") for non-split slots, or null. */
function pinnedDefaultPick(
  g: GameCode,
  slot: Slot,
  plan?: PlanSettings['plan'],
): Pick | null {
  if (slot.split) return null;
  const dp = plan?.[g]?.defaultPick;
  if (!dp) return null;
  const txt = pickToInputText(dp);
  if (parsePick(g, txt)) return dp;
  if (isSystemBetGame(g) && parseSystemPick(g, txt)?.ok) return dp;
  return null;
}

/** The fixed pick of a planned slot (Lịch chơi and the calendar feed both use it, so their numbers match). */
export function pickFor(
  g: GameCode,
  slot: Slot,
  s: { salt: string; avoidPopular: boolean; plan?: PlanSettings['plan'] },
  signal: Signal | null,
) {
  const sp = slot.split ? (signal?.lotto535 ?? null) : null; // split draw: prizes are shared, so the least-picked special number(s)
  const pinned = pinnedDefaultPick(g, slot, s.plan);
  if (pinned) {
    return { sg: null, sp, pick: pinned };
  }
  const splitCount = slot.split ? (s.plan?.lotto535?.splitTickets ?? 10) : 0;
  return {
    sg: null,
    sp,
    pick: derivePick(g, slot.key, {
      salt: s.salt,
      avoidPopular: s.avoidPopular,
      special: sp?.special ?? null,
      specials: sp?.specials ?? null,
      splitCount,
      crowdWeights: signal?.crowdWeights ?? null,
      dispersed: Boolean(slot.split),
      strictCrowd: true,
    }),
  };
}

/** Dynamic 1..5 candidate picks for a slot (index 0 always equals pickFor().pick). */
export function candidatesFor(
  g: GameCode,
  slot: Slot,
  s: { salt: string; avoidPopular: boolean; plan?: PlanSettings['plan'] },
  signal: Signal | null,
): CandidatePick[] {
  const sp = slot.split ? (signal?.lotto535 ?? null) : null;
  const splitCount = slot.split ? (s.plan?.lotto535?.splitTickets ?? 10) : 0;
  const specials =
    signal?.lotto535Specials ??
    sp?.specials ??
    (signal?.lotto535 ? [signal.lotto535] : null);
  const base = derivePickCandidates(g, slot.key, {
    salt: s.salt,
    avoidPopular: s.avoidPopular,
    special: sp?.special ?? null,
    specials,
    splitSpecials: sp?.specials ?? null,
    splitCount,
    crowdWeights: signal?.crowdWeights ?? null,
    dispersed: Boolean(slot.split),
    strictCrowd: true,
  });
  const pinned = pinnedDefaultPick(g, slot, s.plan);
  if (!pinned) return base;
  const pinnedKey = pickToInputText(pinned);
  const rest = base.filter((c) => pickToInputText(c.pick) !== pinnedKey);
  return [{ pick: pinned, note: 'Số ruột đang nuôi' }, ...rest].slice(
    0,
    Math.max(base.length, 1),
  );
}

/** Map tickets keyed by `${game}|${draw_key}` for O(1) constant-time lookup. */
export function ticketIndex(tickets: Ticket[]): Map<string, Ticket> {
  const map = new Map<string, Ticket>();
  for (const t of tickets) {
    const k = `${t.game}|${t.draw_key}`;
    if (!map.has(k)) map.set(k, t);
  }
  return map;
}
export type Row = {
  game: GameCode;
  slot: Slot;
  pick: Pick;
  candidates?: CandidatePick[];
  method: string;
  rtp: number;
  ticket: Ticket | null;
  jackpots: Jackpots | null;
};
/** A planned slot with its fixed pick, why that pick, its expected return and the ticket bought for it (if any). */
function rowOf(
  ctx: Ctx,
  g: GameCode,
  slot: Slot,
  jk: (ms: number) => Jackpots | null,
  ticketsByKey?: Map<string, Ticket>,
  ps?: PlanSettings,
): Row {
  if (g !== 'bingo18')
    slot.expectedId = expectedIdForSlot(g, slot.date, slot.ti, lastOf(ctx, g));
  const pickOpts = {
    salt: ctx.settings.salt,
    avoidPopular: ctx.settings.avoidPopular,
    plan: (ps ?? ctx.settings).plan,
  };
  const pinned = pinnedDefaultPick(g, slot, pickOpts.plan);
  const { pick, sp } = pickFor(g, slot, pickOpts, ctx.signal);
  const candidates = candidatesFor(g, slot, pickOpts, ctx.signal);
  const pickedSp =
    'nums' in pick && pick.special != null ? pick.special : sp?.special;
  const method = pinned
    ? 'Số ruột đang nuôi'
    : g === 'bingo18'
      ? 'Cược “1 số”: cách cược Bingo18 ít lỗ nhất'
      : sp && pickedSp != null
        ? pickedSp === sp.special
          ? `Ngày chia giải: số đặc biệt ${pad(pickedSp)} ít người chọn nhất, nếu trúng thì được chia nhiều hơn`
          : `Ngày chia giải: số đặc biệt ${pad(pickedSp)} thuộc nhóm ít người chọn, nếu trúng thì được chia nhiều hơn`
        : 'Chọn ngẫu nhiên' +
          ((g === 'power655' || g === 'mega645' || g === 'lotto535') &&
          ctx.settings.avoidPopular
            ? ', tránh các bộ số nhiều người hay chọn'
            : '');
  const ticket = ticketsByKey
    ? (ticketsByKey.get(`${g}|${slot.key}`) ?? null)
    : ticketFor(ctx, g, slot.key);
  return {
    game: g,
    slot,
    pick,
    candidates,
    method,
    rtp: expectedReturn(g, jk(slot.closeAt), slot.split, slot.date),
    ticket,
    jackpots: jk(slot.closeAt),
  };
}

/** Next planned slot per game with its fixed pick, sorted by sale close (the next ticket to buy and the split-day card). */
export function todayRows(ctx: Ctx, now: number) {
  const rows: Row[] = [];
  const jk = jackpotsAt(ctx);
  const today = vnDate(now);
  for (const g of GAME_ORDER) {
    const all = plannedSlots(
      g,
      today,
      vnDate(now + 45 * 86400_000),
      planFor(ctx),
      jk,
    );
    if (g === 'bingo18') {
      const plannedToday = all.some((s) => s.date === today && !s.released);
      const boughtToday =
        ctx.tickets.find(
          (t) =>
            t.game === 'bingo18' &&
            t.draw_date === today &&
            Date.parse(t.draw_at) > now,
        ) ??
        ctx.tickets.find((t) => t.game === 'bingo18' && t.draw_date === today);
      if (boughtToday) {
        const drawAt = Date.parse(boughtToday.draw_at);
        if (drawAt > now) {
          const idNum =
            boughtToday.draw_id ?? Number(baseSlotKey(boughtToday.draw_key));
          const slot =
            Number.isInteger(idNum) && idNum > 0
              ? bingoSlotById(idNum)
              : {
                  game: 'bingo18' as const,
                  date: boughtToday.draw_date,
                  ti: 0,
                  drawAt,
                  closeAt: drawAt - GAMES.bingo18.cutoffMin * 60_000,
                  key: baseSlotKey(boughtToday.draw_key),
                  expectedId: boughtToday.draw_id,
                  estimated: true,
                };
          const fp = vnParts(slot.drawAt);
          rows.push(
            rowOf(ctx, g, slot, jk, undefined, planFor(ctx)(fp.y, fp.m)),
          );
          continue;
        }
        const nextFuture = all.find((s) => s.date > today && s.closeAt > now);
        if (nextFuture) {
          const fp = vnParts(nextFuture.drawAt);
          rows.push(
            rowOf(ctx, g, nextFuture, jk, undefined, planFor(ctx)(fp.y, fp.m)),
          );
        }
        continue;
      }
      if (plannedToday) {
        const live = bingoSlotAt(now, BINGO_SAFE_LEAD_MS) ?? bingoSlotAt(now);
        if (live) {
          const fp = vnParts(live.drawAt);
          rows.push(
            rowOf(ctx, g, live, jk, undefined, planFor(ctx)(fp.y, fp.m)),
          );
          continue;
        }
      }
    }
    // Keep a slot bought today on screen until its draw, so the purchase (and Hoàn tác before close) stays visible.
    const first = all.find(
      (s) => s.drawAt > now && (s.closeAt > now || ticketFor(ctx, g, s.key)),
    );
    if (!first) continue;
    const fp = vnParts(first.drawAt);
    const ps = planFor(ctx)(fp.y, fp.m);
    for (const slot of all.filter((s) => s.drawAt === first.drawAt))
      rows.push(rowOf(ctx, g, slot, jk, undefined, ps)); // a split draw has several
  }
  return rows.sort((a, b) => a.slot.closeAt - b.slot.closeAt);
}

/** Resolved draw id for a UI row: prefers the recorded ticket's draw_id, falling back to the slot's expectedId. */
export const slotDrawId = (r: {
  slot: Slot;
  ticket?: Ticket | null;
}): number | null => r.ticket?.draw_id ?? r.slot.expectedId ?? null;

export type SplitSettlementSummary = {
  total: number;
  bought: number;
  drawId: number | null;
  wonCount: number;
  totalGot: number;
  unknownWinCount: number;
  stage: 'won' | 'lost' | 'conflict' | 'checking' | 'waiting';
  text: string;
  firstWin: { ticket: Ticket; label: string | null; got: number } | null;
};

/** Aggregates settlement outcomes across all tickets in a Lotto 5/35 Split Draw (`splitRows`) for the Hôm nay summary row. */
export function summarizeSplitSettlements(
  rows: Row[],
  settlements: Ctx['settlements'],
  now: number,
): SplitSettlementSummary {
  const total = rows.length;
  const boughtRows = rows.filter((r) => r.ticket);
  const bought = boughtRows.length;
  const drawId =
    boughtRows.find((r) => r.ticket?.draw_id != null)?.ticket?.draw_id ??
    rows[0]?.slot.expectedId ??
    null;
  let wonCount = 0;
  let totalGot = 0;
  let unknownWinCount = 0;
  let settledCount = 0;
  let conflictCount = 0;
  let checkingCount = 0;
  let firstWin: SplitSettlementSummary['firstWin'] = null;

  for (const r of boughtRows) {
    const t = r.ticket;
    if (!t) continue;
    const s = settlements[t.id];
    const res = resultOf(
      s?.status ?? (r.slot.drawAt > now ? 'open' : 'unverified'),
      s?.prize_label ?? null,
    );
    const got =
      s && hasResult(s.status)
        ? s.prize_rule == null
          ? (t.actual_won ?? 0)
          : (t.actual_won ?? s.prize_after_tax ?? 0)
        : 0;
    if (res.stage === 'won') {
      wonCount++;
      totalGot += got;
      if (s?.prize_rule == null && t.actual_won == null) unknownWinCount++;
      settledCount++;
      if (!firstWin) {
        firstWin = { ticket: t, label: s?.prize_label ?? res.text, got };
      }
    } else if (res.stage === 'lost') {
      settledCount++;
    } else if (res.stage === 'conflict') {
      conflictCount++;
    } else if (res.stage === 'checking') {
      checkingCount++;
    }
  }

  if (wonCount > 0) {
    const text =
      wonCount === 1 && firstWin?.label
        ? `Trúng 1/${bought} vé · ${firstWin.label}`
        : `Trúng ${wonCount}/${bought} vé`;
    return {
      total,
      bought,
      drawId,
      wonCount,
      totalGot,
      unknownWinCount,
      stage: 'won',
      text,
      firstWin,
    };
  }
  if (conflictCount > 0) {
    return {
      total,
      bought,
      drawId,
      wonCount: 0,
      totalGot: 0,
      unknownWinCount: 0,
      stage: 'conflict',
      text: 'Đang kiểm tra lại kết quả',
      firstWin: null,
    };
  }
  if (bought > 0 && settledCount === bought) {
    return {
      total,
      bought,
      drawId,
      wonCount: 0,
      totalGot: 0,
      unknownWinCount: 0,
      stage: 'lost',
      text: 'Không trúng',
      firstWin: null,
    };
  }
  if (bought > 0 && (checkingCount > 0 || settledCount > 0)) {
    return {
      total,
      bought,
      drawId,
      wonCount: 0,
      totalGot: 0,
      unknownWinCount: 0,
      stage: 'checking',
      text: 'Đang chờ kết quả',
      firstWin: null,
    };
  }
  return {
    total,
    bought,
    drawId,
    wonCount: 0,
    totalGot: 0,
    unknownWinCount: 0,
    stage: 'waiting',
    text: 'Chờ quay',
    firstWin: null,
  };
}

/** Every planned ticket of a month (released ones included, marked slot.released) plus tickets bought outside the plan,
 *  in draw order: what Lịch chơi draws as a calendar. */
export function monthRows(ctx: Ctx, y: number, m: number): Row[] {
  const jk = jackpotsAt(ctx);
  const from = `${y}-${pad(m)}-01`,
    to = `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
  const ps = planFor(ctx)(y, m);
  const plan = monthPlan(y, m, ps, jk, ps.feePct);
  const ticketsByKey = ticketIndex(ctx.tickets ?? []);
  const rows = GAME_ORDER.flatMap((g) =>
    (plan.games[g]?.slots ?? []).map((slot) =>
      rowOf(ctx, g, slot, jk, ticketsByKey, ps),
    ),
  );
  const seen = new Set(rows.map((r) => `${r.game}|${r.slot.key}`));
  for (const t of ctx.tickets ?? [])
    if (
      t.draw_date >= from &&
      t.draw_date <= to &&
      !seen.has(`${t.game}|${t.draw_key}`)
    ) {
      const drawAt = Date.parse(t.draw_at),
        closeAt = drawAt - GAMES[t.game].cutoffMin * 60_000,
        jAt = jk(closeAt) ?? jk(drawAt),
        split =
          (t.game === 'lotto535' && t.draw_key.includes('T21#')) ||
          isSplitDraw(t.game, t.draw_date, t.draw_ti, closeAt, jAt),
        fallbackId =
          t.draw_id ??
          (t.game !== 'bingo18'
            ? expectedIdForSlot(
                t.game,
                t.draw_date,
                t.draw_ti,
                lastOf(ctx, t.game),
              )
            : null);
      rows.push({
        game: t.game,
        slot: {
          game: t.game,
          date: t.draw_date,
          ti: t.draw_ti,
          drawAt,
          closeAt,
          key: t.draw_key,
          expectedId: fallbackId,
          ...(split ? { split: true } : {}),
        },
        pick: t.pick,
        method: t.method,
        rtp: expectedReturn(t.game, jAt, split, t.draw_date),
        ticket: t,
        jackpots: jAt,
      });
    }
  return rows.sort(
    (a, b) =>
      a.slot.drawAt - b.slot.drawAt ||
      a.slot.key.length - b.slot.key.length ||
      (a.slot.key < b.slot.key ? -1 : 1),
  );
}

const lastOf = (ctx: Ctx, g: GameCode) => {
  const l = ctx.last[dataGameOf(g) as DataGame];
  return l ? { id: l.draw_id, date: l.draw_date } : null;
};
export const ticketFor = (ctx: Ctx, game: GameCode, key: string) =>
  ctx.tickets.find((t) => t.game === game && t.draw_key === key) ?? null;

/** Strip `#2`, `#3` multi-ticket suffix to obtain the canonical draw slot key. */
export const baseSlotKey = (drawKey: string) => drawKey.replace(/#\d+$/, '');

/** All tickets recorded for a given canonical draw slot (primary + any `#2`, `#3` extra lines). */
export const ticketsForSlot = (
  tickets: Ticket[],
  game: GameCode,
  baseKey: string,
) =>
  tickets.filter((t) => t.game === game && baseSlotKey(t.draw_key) === baseKey);

/** Returns `baseKey` if free, or `${baseKey}#2`, `${baseKey}#3`, ... so multiple tickets can be recorded on the same draw. */
export function nextAvailableSlotKey(
  tickets: Pick_<Ticket, 'game' | 'draw_key'>[],
  game: GameCode,
  baseKey: string,
): string {
  const clean = baseSlotKey(baseKey);
  const used = new Set(
    tickets.filter((t) => t.game === game).map((t) => t.draw_key),
  );
  if (!used.has(clean)) return clean;
  let idx = 2;
  while (used.has(`${clean}#${idx}`)) idx++;
  return `${clean}#${idx}`;
}

export const closeAtOf = (t: Pick_<Ticket, 'game' | 'draw_at'>) =>
  Date.parse(t.draw_at) - GAMES[t.game].cutoffMin * 60_000;

/** True when the ticket was logged retroactively after official sale close ("ghi bù vé"). */
export const isLateRecordedTicket = (
  t: Pick_<Ticket, 'game' | 'draw_at' | 'confirmed_at'>,
) => Date.parse(t.confirmed_at) >= closeAtOf(t);

/** Pre-cutoff tickets stay locked for core pick/stake/draw edits after close_at; late-recorded tickets may still be edited. */
export const canEditTicketCore = (
  t: Pick_<Ticket, 'game' | 'draw_at' | 'confirmed_at'>,
  now: number,
) => now < closeAtOf(t) || isLateRecordedTicket(t);

/** Deletion mirrors Postgres RLS ("vietlott tickets undo"): pre-cutoff tickets lock once close_at passes; late-recorded tickets may still be deleted. */
export const canDeleteTicket = (
  t: Pick_<Ticket, 'game' | 'draw_at' | 'confirmed_at'>,
  now: number,
  allowMistakeDelete = false,
) => allowMistakeDelete || now < closeAtOf(t) || isLateRecordedTicket(t);

/** Ticket ids carry the owner: `${game}_${key}` alone is a global primary key, so a second person could not buy the same draw. */
/** Paying through MoMo adds 3% to the ticket price; other ways to pay are taken as free. Chosen per purchase. */
export const MOMO_FEE_PCT = 3;
// ---- Lĩnh thưởng (vietlott.vn → Trúng thưởng → Quy định lĩnh thưởng, read 11/2026)
const VL_HQ =
  'Trụ sở chính Vietlott: tầng 15, tòa nhà CornerStone, 16 Phan Chu Trinh, Hà Nội (tổng đài 1900 55 88 89)';
export type Claim = {
  t: Ticket;
  label: string;
  amount: number | null;
  deadline: string;
  daysLeft: number;
  momo: boolean;
  steps: string[];
};
/** Won tickets the player must still act on to be paid, until 60 days after the draw (then the ticket is void): any prize
 *  of a ticket bought at a shop (fee 0, a paper ticket), and over 10 triệu on Vietlott SMS (paid via MoMo; up to 10
 *  triệu goes to the account by itself). Gone once the amount received is recorded (actual_won). amount: before tax,
 *  from the prize table, else the after-tax amount the crawler computed, else null (unknown). */
export function claims(
  ctx: Pick_<Ctx, 'tickets' | 'settlements'>,
  now: number,
): Claim[] {
  const today = vnDate(now),
    out: Claim[] = [];
  for (const t of ctx.tickets) {
    const s = ctx.settlements[t.id];
    if (
      !s ||
      !hasResult(s.status) ||
      !s.prize_label ||
      /không trúng/i.test(s.prize_label) ||
      s.prize_rule === 0 ||
      t.actual_won != null
    )
      continue;
    const amount = s.prize_rule ?? s.prize_after_tax ?? null,
      momo = (t.fee ?? 0) > 0,
      deadline = addDays(t.draw_date, 60);
    const daysLeft = Math.round(
      (Date.parse(deadline) - Date.parse(today)) / 86400_000,
    );
    if (daysLeft < 0 || (momo && amount != null && amount <= 10_000_000))
      continue;
    const big =
      amount == null
        ? /jackpot|độc đắc/i.test(s.prize_label)
        : amount >= 6_000_000_000;
    const net = amount != null ? afterTax(amount, true, t.draw_date) : null;
    const threshLabel =
      (t.draw_date ?? '9999-12-31') < '2026-07-01' ? '10 triệu' : '20 triệu';
    const tax =
      amount != null && net != null && net < amount
        ? `Thuế thu nhập 10% phần trên ${threshLabel} được trừ trước khi trả: bạn nhận khoảng ${fmtMoney(net)}.`
        : null;
    const metaText = `${t.method ?? ''} ${t.note ?? ''}`;
    const isPaperHint = /(?:đại lý|vé giấy|quét ảnh)/i.test(metaText);
    const isSmsHint =
      !momo &&
      !isPaperHint &&
      /(?:vietlott\s*sms|tin nhắn sms|9969)/i.test(metaText);
    const smallPrize = amount != null && amount <= 10_000_000;
    const steps = momo
      ? big
        ? [
            'Vietlott gọi hoặc nhắn cho bạn trong 1 ngày làm việc sau kỳ quay.',
            `Lĩnh tại ${VL_HQ}. Mang căn cước bản gốc, đúng giấy tờ đã đăng ký tài khoản Vietlott SMS.`,
            'Tiền được chuyển khoản chậm nhất 5 ngày làm việc sau khi bạn nộp yêu cầu.',
          ]
        : [
            'Vietlott SMS sẽ nhắn tin (và báo trong MoMo) để bạn xác nhận tài khoản nhận thưởng. Xác nhận trong 5 ngày thì tiền về chậm nhất 5 ngày làm việc sau đó.',
            'Không xác nhận thì tiền tự chuyển vào tài khoản nhận thưởng đã đăng ký, chậm hơn khoảng 1 tuần.',
          ]
      : smallPrize && isSmsHint
        ? [
            'Mua trên Vietlott SMS: giải đến 10 triệu tự chuyển vào tài khoản nhận thưởng đã đăng ký.',
            'Kiểm tra tài khoản nhận thưởng trên ứng dụng rồi bấm Đã nhận để chốt sổ.',
          ]
        : smallPrize && !isPaperHint
          ? [
              'Nếu mua trên Vietlott SMS: giải đến 10 triệu tự chuyển vào tài khoản nhận thưởng đã đăng ký.',
              'Nếu mua vé giấy: mang vé gốc (không rách, không sửa) và căn cước bản gốc đến đại lý Vietlott để lĩnh.',
            ]
          : isSmsHint && !big
            ? [
                'Vietlott SMS sẽ nhắn tin để bạn xác nhận tài khoản nhận thưởng. Xác nhận trong 5 ngày thì tiền chuyển khoản chậm nhất 5 ngày làm việc sau đó.',
                'Không xác nhận thì tiền tự chuyển vào tài khoản nhận thưởng đã đăng ký, chậm hơn khoảng 1 tuần.',
              ]
            : [
                amount != null && amount > 70_000_000_000
                  ? `Lĩnh tại ${VL_HQ}.`
                  : amount != null && amount > 10_000_000_000
                    ? 'Lĩnh tại chi nhánh Vietlott quản lý nơi bạn mua vé (gọi tổng đài 1900 55 88 89 để biết địa chỉ).'
                    : 'Mang vé đến đại lý Vietlott, tốt nhất là nơi bạn đã mua.',
                'Mang vé gốc (không rách, không sửa) và căn cước bản gốc. Ghi họ tên, số căn cước ở mặt sau vé nếu chưa ghi.',
                'Tiền được chuyển khoản chậm nhất 5 ngày làm việc.',
              ];
    out.push({
      t,
      label: s.prize_label,
      amount,
      deadline,
      daysLeft,
      momo,
      steps: tax ? [...steps, tax] : steps,
    });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}
export const momoFee = (stake: number) =>
  Math.round((stake * MOMO_FEE_PCT) / 100);
/** Total expenditure (stake + fee) for a given month (YYYY-MM). */
export function spentInMonth(tickets: Ticket[], ym: string): number {
  return tickets
    .filter((t) => t.draw_date.startsWith(ym))
    .reduce((a, t) => a + t.stake + (t.fee ?? 0), 0);
}

/** Remaining budget for a month: month's budget ceiling minus tickets already recorded (Infinity in free mode). */
export function remainingBudget(
  ctx: Pick_<Ctx, 'tickets' | 'history' | 'settings'>,
  ym: string,
): number {
  const [y, m] = ym.split('-').map(Number);
  const ms = ctx.history
    ? settingsFor(ctx.history, y, m, ctx.settings)
    : ctx.settings;
  if (isFreeMode(ms)) return Number.POSITIVE_INFINITY;
  return Math.max(0, ms.budget - spentInMonth(ctx.tickets ?? [], ym));
}

/** Pre-purchase validation: returns null if the purchase fits within the remaining monthly budget (or free mode is active),
 *  or an error message if total cost (stake + fee) exceeds the budget ceiling. */
export function validatePurchase(
  ctx: Pick_<Ctx, 'tickets' | 'history' | 'settings'>,
  ym: string,
  totalCost: number,
): string | null {
  const [y, m] = ym.split('-').map(Number);
  const ms = ctx.history
    ? settingsFor(ctx.history, y, m, ctx.settings)
    : ctx.settings;
  if (isFreeMode(ms)) return null;
  const budget = ms.budget;
  const spent = spentInMonth(ctx.tickets ?? [], ym);
  if (spent + totalCost > budget) {
    const remaining = Math.max(0, budget - spent);
    return `Vượt ngân sách tháng: còn ${fmtMoney(remaining)}, cần ${fmtMoney(totalCost)}.`;
  }
  return null;
}
export const FEE_PREF_STORAGE_KEY = 'vf_fee_pref_v1';

export function recordFeePreference(feePct: number, atIso?: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      FEE_PREF_STORAGE_KEY,
      JSON.stringify({
        feePct: feePct > 0 ? 3 : 0,
        at: atIso ?? new Date().toISOString(),
      }),
    );
  } catch {}
}

/** The payment choice to offer first: honors saved plan feePct when no tickets exist or when plan was saved after the latest purchase. */
export const lastPaidByMomo = (ctx: Ctx) => {
  const t = (ctx.tickets ?? []).reduce<Ticket | null>(
    (a, x) => (!a || x.confirmed_at > a.confirmed_at ? x : a),
    null,
  );
  const settingsFeePct =
    ctx.settings?.feePct ??
    (ctx.settings?.plan as { feePct?: number } | undefined)?.feePct ??
    0;
  if (!t) return settingsFeePct > 0;
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(FEE_PREF_STORAGE_KEY);
      if (raw) {
        const pref = JSON.parse(raw) as { feePct?: number; at?: string };
        if (
          typeof pref.at === 'string' &&
          typeof pref.feePct === 'number' &&
          pref.at > (t.confirmed_at || '')
        ) {
          return pref.feePct > 0;
        }
      }
    } catch {}
  }
  const latestHist = ctx.history?.[ctx.history.length - 1];
  if (
    latestHist?.settings?.feePct != null &&
    t.confirmed_at &&
    latestHist.effective_from > t.confirmed_at.slice(0, 10)
  ) {
    return latestHist.settings.feePct > 0;
  }
  return (t.fee ?? 0) > 0 && (t.fee ?? 0) === momoFee(t.stake);
};
export type BuyItem = {
  game: GameCode;
  slot: Slot;
  pick: Pick;
  method: string;
  stake?: number;
  note?: string | null;
};

type NonBingo = Exclude<GameCode, 'bingo18'>;

export type QuickCheckBuyParams = {
  game: GameCode;
  text: string;
  targetId?: number | null;
  drawCount?: number;
  draws?: { draw_id: number; draw_date?: string; draw_at: string }[];
  lastKnown?: { id: number; date: string } | LastDraw | null;
  existingTickets?: Pick_<Ticket, 'game' | 'draw_key'>[];
  today?: string;
  note?: string | null;
};

/** Converts Quick Check input text, system bets, and multi-draw count into BuyItem[] with zero data loss. */
export function buildQuickCheckBuyItems(
  params: QuickCheckBuyParams,
): { ok: true; items: BuyItem[] } | { ok: false; err: string } {
  const {
    game,
    text,
    targetId = null,
    drawCount = 1,
    draws = [],
    lastKnown = null,
    existingTickets = [],
    today = vnDate(Date.now()),
    note = null,
  } = params;

  const targetText = text.trim();
  if (!targetText) {
    return { ok: false, err: 'Vui lòng nhập hoặc chọn dãy số trước khi lưu.' };
  }

  type BasePick = { pick: Pick; method: string; stake: number };
  const basePicks: BasePick[] = [];

  const parsed = parsePicks(game, targetText);
  if (parsed && parsed.length > 0) {
    const parsedStake = parseSmsStake(targetText) ?? GAMES[game].stake;
    for (const p of parsed) {
      basePicks.push({
        pick: p,
        method: 'Tự chọn',
        stake: parsedStake,
      });
    }
  } else if (isSystemBetGame(game)) {
    const sys = parseSystemPick(game, targetText);
    if (sys?.ok) {
      const meta = systemBetMeta(sys.pick);
      basePicks.push({
        pick: systemPickToPick(sys.pick),
        method: meta.label,
        stake: meta.stake,
      });
    } else if (sys && !sys.ok) {
      return { ok: false, err: sys.reason };
    }
  }

  if (basePicks.length === 0) {
    return { ok: false, err: `Số chưa đúng: cần ${PICK_HINT[game]}.` };
  }

  let baseSlot: Slot | null = null;
  const range = parseSmsDrawRange(targetText);
  const parsedDid =
    (range && range.startId > 0 ? range.startId : null) ??
    parseSmsDrawId(targetText);
  const effId = parsedDid ?? targetId ?? null;

  if (game === 'bingo18') {
    if (effId != null && effId > 0) {
      baseSlot = bingoSlotById(effId);
    } else {
      baseSlot = bingoSlotAt(Date.now()) ?? bingoSlotFor(today, '12:00');
    }
  } else {
    const cachedDraw = draws.find((d) => d.draw_id === effId);
    if (cachedDraw) {
      const drawAtMs = Date.parse(cachedDraw.draw_at);
      const drawDate = cachedDraw.draw_date ?? vnDate(drawAtMs);
      const ti = slotIndexOfDraw(game, cachedDraw.draw_id);
      baseSlot = {
        game,
        date: drawDate,
        ti,
        drawAt: drawAtMs,
        closeAt: drawAtMs - GAMES[game].cutoffMin * 60_000,
        key: slotKey(game as NonBingo, drawDate, ti),
        expectedId: cachedDraw.draw_id,
      };
    } else if (effId != null && effId > 0 && lastKnown) {
      const lastRef =
        'id' in lastKnown
          ? lastKnown
          : { id: lastKnown.draw_id, date: lastKnown.draw_date };
      baseSlot = slotFromDrawId(game as NonBingo, effId, lastRef);
    }
    if (!baseSlot) {
      if (draws.length > 0 && draws[0]) {
        const d = draws[0];
        const drawAtMs = Date.parse(d.draw_at);
        const drawDate = d.draw_date ?? vnDate(drawAtMs);
        const ti = slotIndexOfDraw(game, d.draw_id);
        baseSlot = {
          game,
          date: drawDate,
          ti,
          drawAt: drawAtMs,
          closeAt: drawAtMs - GAMES[game].cutoffMin * 60_000,
          key: slotKey(game as NonBingo, drawDate, ti),
          expectedId: d.draw_id,
        };
      } else {
        baseSlot = slotOf(game as NonBingo, today, 0);
      }
    }
  }

  const detectedCount = range && range.count > 1 ? range.count : null;
  const countParam = params.drawCount;
  const rawCount =
    countParam != null && countParam > 1
      ? countParam
      : (detectedCount ?? drawCount ?? 1);
  const effCount = Math.max(1, Math.min(6, Math.trunc(rawCount)));
  const targetSlots = consecutiveSlots(game, baseSlot, effCount);

  const workingTickets: Pick_<Ticket, 'game' | 'draw_key'>[] = [
    ...existingTickets.map((t) => ({ game: t.game, draw_key: t.draw_key })),
  ];
  const items: BuyItem[] = [];

  for (const sl of targetSlots) {
    for (const item of basePicks) {
      const key = nextAvailableSlotKey(workingTickets, game, sl.key);
      workingTickets.push({ game, draw_key: key });
      items.push({
        game,
        slot: { ...sl, key, ti: sl.ti },
        pick: item.pick,
        method: item.method,
        stake: item.stake,
        note: note?.trim() || null,
      });
    }
  }

  return { ok: true, items };
}

/** Converts parsed picks into BuyItem[] across consecutive slots without slot key collisions. */
export function buildBuyItemsFromPicks(params: {
  game: GameCode;
  picks: Pick[];
  baseSlot: Slot;
  drawCount?: number;
  existingTickets?: Pick_<Ticket, 'game' | 'draw_key'>[];
  method?: string;
  stake?: number;
  note?: string | null;
}): BuyItem[] {
  const {
    game,
    picks,
    baseSlot,
    drawCount = 1,
    existingTickets = [],
    method = 'Dò vé nhanh',
    stake,
    note,
  } = params;

  const count = Math.max(1, Math.min(6, Math.trunc(drawCount)));
  const targetSlots = consecutiveSlots(game, baseSlot, count);
  const workingTickets: Pick_<Ticket, 'game' | 'draw_key'>[] = [
    ...existingTickets.map((t) => ({ game: t.game, draw_key: t.draw_key })),
  ];
  const items: BuyItem[] = [];

  for (const sl of targetSlots) {
    for (const p of picks) {
      const key = nextAvailableSlotKey(workingTickets, game, sl.key);
      workingTickets.push({ game, draw_key: key });
      items.push({
        game,
        slot: { ...sl, key, ti: sl.ti },
        pick: p,
        method,
        stake: stake ?? (GAMES[game].stake || 10_000),
        note: note?.trim() || null,
      });
    }
  }

  return items;
}
/** stake: ticket price (Max 3D family and Bingo18: any multiple of 10.000 đ); fee: what paying cost on top, in đ (momoFee, or
 *  any amount the player enters), stored per ticket; pick/method: the suggestion, or the player's own numbers ('Tự chọn'). */
export async function buy(
  owner: string,
  item: BuyItem,
  fee: (stake: number) => number = () => 0,
) {
  return buyMany(owner, [item], fee);
}
/** Automatically clears `pause_until` when a paused/auto-snoozed player records a new ticket ("Auto-Resume"). */
export async function autoResumeIfPaused(
  owner: string,
  nowMs = Date.now(),
  client: { from: typeof supabase.from } = supabase,
): Promise<boolean> {
  try {
    const today = vnDate(nowMs);
    const res = await client
      .from('vietlott_settings')
      .update({ pause_until: null })
      .eq('owner', owner)
      .gt('pause_until', today);
    return !res.error;
  } catch {
    return false;
  }
}

/** Several tickets in one insert (a split draw's lines): all are recorded or none. */
export async function buyMany(
  owner: string,
  items: BuyItem[],
  fee: (stake: number) => number = () => 0,
) {
  const { error } = await supabase.from('vietlott_tickets').insert(
    items.map(
      ({
        game,
        slot,
        pick,
        method,
        stake = GAMES[game].stake,
        note = null,
      }) => {
        stake = Math.max(10000, Math.round(stake / 10000) * 10000);
        return {
          id: `${game}_${slot.key}_${owner}`,
          game,
          draw_key: slot.key,
          draw_date: slot.date,
          draw_ti: slot.ti,
          draw_id: slot.expectedId ?? null,
          draw_at: new Date(slot.drawAt).toISOString(),
          pick,
          method,
          stake,
          fee: Math.max(0, Math.round(fee(stake))),
          note: note?.trim() || null,
        };
      },
    ),
  );
  if (error) {
    throwApiError(error, 'Không lưu được vé.');
  }
  await autoResumeIfPaused(owner);
}
export async function updateTicket(
  id: string,
  patch: Partial<
    Pick_<
      Ticket,
      | 'pick'
      | 'stake'
      | 'fee'
      | 'method'
      | 'draw_id'
      | 'draw_date'
      | 'draw_ti'
      | 'draw_key'
      | 'draw_at'
      | 'note'
      | 'actual_won'
    >
  >,
) {
  const { error } = await supabase
    .from('vietlott_tickets')
    .update(patch)
    .eq('id', id);
  if (error) {
    if (
      error.code === '42501' ||
      /permission denied|row-level security/i.test(error.message ?? '')
    ) {
      const parts = apiErrorParts(error);
      throw new ApiError(
        'Chưa cập nhật được vé (cần chạy file supabase/migrations/20261111_late_edit_and_realtime.sql trên Supabase).',
        { status: parts.status, code: parts.code },
      );
    }
    throwApiError(error, 'Không cập nhật được vé.');
  }
}
export async function undoMany(ids: string[]) {
  const { error, count } = await supabase
    .from('vietlott_tickets')
    .delete({ count: 'exact' })
    .in('id', ids);
  if (error) throwApiError(error, 'Không xóa được vé.');
  if (!count) throw new Error('Đã qua giờ khóa, không hoàn tác được.');
}
export async function undo(id: string) {
  const { error, count } = await supabase
    .from('vietlott_tickets')
    .delete({ count: 'exact' })
    .eq('id', id);
  if (error) throwApiError(error, 'Không xóa được vé.');
  if (!count)
    throw new Error(
      'Không xóa được vé (vé xác nhận trước giờ khóa đã đóng sổ hoặc chưa chạy migration mới).',
    );
}

/** Restores a recently deleted ticket back into vietlott_tickets when the user taps "Hoàn tác". */
export async function restoreDeletedTicket(owner: string, t: Ticket) {
  const { error } = await supabase.from('vietlott_tickets').insert({
    id: t.id,
    owner,
    game: t.game,
    draw_key: t.draw_key,
    draw_date: t.draw_date,
    draw_ti: t.draw_ti,
    draw_id: t.draw_id ?? null,
    draw_at: t.draw_at,
    pick: t.pick,
    method: t.method,
    stake: t.stake,
    fee: t.fee ?? 0,
    confirmed_at: t.confirmed_at,
    actual_won: t.actual_won ?? null,
    note: t.note ?? null,
  });
  if (error) throwApiError(error, 'Không khôi phục được vé vừa xóa.');
}

export const MAX_FAVORITES_PER_GAME = 20;

export function findFavorite(
  favorites: readonly FavoritePick[] | null | undefined,
  game: GameCode,
  pick: Pick,
): FavoritePick | null {
  if (!favorites?.length) return null;
  const target = pickToInputText(pick).trim();
  const targetUi = dataGameOf(game);
  return (
    favorites.find(
      (f) =>
        dataGameOf(f.game) === targetUi &&
        pickToInputText(f.pick).trim() === target,
    ) ?? null
  );
}

export async function saveFavorite(
  owner: string,
  game: GameCode,
  pick: Pick,
  label: string | null = null,
) {
  const text = pickToInputText(pick);
  const valid =
    Boolean(parsePick(game, text)) ||
    (isSystemBetGame(game) && Boolean(parseSystemPick(game, text)?.ok));
  if (!valid) {
    throw new Error(`Số chưa đúng: cần ${PICK_HINT[game]}.`);
  }
  const { data: existing, error: countErr } = await supabase
    .from('vietlott_favorite_picks')
    .select('id')
    .eq('game', game);
  if (countErr) throw new Error(countErr.message);
  if ((existing?.length ?? 0) >= MAX_FAVORITES_PER_GAME) {
    throw new Error(
      `Mỗi trò chỉ được lưu tối đa ${MAX_FAVORITES_PER_GAME} bộ số yêu thích.`,
    );
  }
  const { data, error } = await supabase
    .from('vietlott_favorite_picks')
    .insert({
      owner,
      game,
      pick,
      label: label?.trim() || null,
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as FavoritePick;
}

export async function toggleFavoritePick(
  owner: string,
  favorites: readonly FavoritePick[] | null | undefined,
  game: GameCode,
  pick: Pick,
  label: string | null = null,
): Promise<{ saved: boolean; item?: FavoritePick }> {
  const existing = findFavorite(favorites, game, pick);
  if (existing) {
    await deleteFavorite(existing.id);
    return { saved: false };
  }
  const item = await saveFavorite(owner, game, pick, label);
  return { saved: true, item };
}

export type QuickPickHistorySummary = {
  totalDraws: number;
  winCount: number;
  totalWon: number;
  best: {
    label: string;
    amount: number | null;
    drawId: number;
    drawDate: string;
  } | null;
};

let lastHistSyncKey: string | null = null;
const HIST_MEMO_TTL_MS = 5 * 60_000;
const histDrawsMemo = new Map<
  DataGame,
  { fetchedAt: number; promise: Promise<BtDraw[]> }
>();

export function clearHistDrawsMemo() {
  histDrawsMemo.clear();
}

/** Summarizes how a pick would have fared across all stored historical draws of its game ("Bộ số này từng về chưa?"). */
export async function quickCheckPickHistory(
  game: GameCode,
  pick: Pick,
  client?: { from: typeof supabase.from },
): Promise<QuickPickHistorySummary> {
  const dg = dataGameOf(game) as DataGame;
  let draws: BtDraw[];
  if (client) {
    draws = await fetchHistoricalDraws(dg, client);
  } else {
    const cached = histDrawsMemo.get(dg);
    const now = Date.now();
    let entry =
      cached && now - cached.fetchedAt < HIST_MEMO_TTL_MS ? cached : undefined;
    if (!entry) {
      const promise = fetchHistoricalDraws(dg).catch((e) => {
        histDrawsMemo.delete(dg);
        throw e;
      });
      entry = { fetchedAt: now, promise };
      histDrawsMemo.set(dg, entry);
    }
    draws = await entry.promise;
  }
  let winCount = 0;
  let totalWon = 0;
  let best: QuickPickHistorySummary['best'] = null;
  for (const d of draws) {
    const pz = paidPrize(game, pick, d);
    if (pz.label === 'Không trúng' || pz.amount === 0) continue;
    winCount++;
    const net = pz.amount != null ? afterTax(pz.amount, true, d.draw_date) : 0;
    totalWon += net;
    if (
      !best ||
      (pz.amount == null && best.amount != null) ||
      (net > (best.amount ?? 0) && best.amount !== null)
    ) {
      best = {
        label: pz.label,
        amount: pz.amount != null ? net : null,
        drawId: d.draw_id,
        drawDate: d.draw_date,
      };
    }
  }
  return { totalDraws: draws.length, winCount, totalWon, best };
}

export async function renameFavorite(id: string, label: string | null) {
  const { error } = await supabase
    .from('vietlott_favorite_picks')
    .update({ label: label?.trim() || null })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteFavorite(id: string) {
  const { error } = await supabase
    .from('vietlott_favorite_picks')
    .delete()
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export type LedgerRow =
  | {
      kind: 'ticket';
      at: number;
      t: Ticket;
      status: Settlement['status'];
      label: string | null;
      got: number;
    }
  | { kind: 'skipped'; at: number; game: GameCode; slot: Slot };

/** Purchases with their settlement, plus planned slots that closed without a purchase ("không chơi", derived, cost 0). */
export function ledger(ctx: Ctx, now: number) {
  const rows: LedgerRow[] = [];
  let cost = 0,
    actual = 0;
  const n = {
    open: 0,
    unverified: 0,
    provisional: 0,
    settled: 0,
    conflict: 0,
    skipped: 0,
  };
  const ticketsByKey = ticketIndex(ctx.tickets ?? []);
  const boughtBaseKeys = new Set(
    (ctx.tickets ?? []).map((t) => `${t.game}|${baseSlotKey(t.draw_key)}`),
  );
  for (const t of ctx.tickets) {
    const s = ctx.settlements[t.id];
    const at = Date.parse(t.draw_at);
    const status = s?.status ?? (at > now ? 'open' : 'unverified');
    let got = 0;
    if (s && hasResult(status))
      got =
        s.prize_rule == null
          ? (t.actual_won ?? 0)
          : (t.actual_won ?? s.prize_after_tax ?? 0);
    cost += t.stake + (t.fee ?? 0);
    actual += got;
    n[status]++;
    rows.push({
      kind: 'ticket',
      at,
      t,
      status,
      label: s?.prize_label ?? null,
      got,
    });
  }
  const first = ctx.tickets.map((t) => t.confirmed_at).sort()[0];
  const from =
    ctx.settings.startDate ?? (first ? vnDate(Date.parse(first)) : vnDate(now));
  const bingoDates = new Set(
    ctx.tickets.filter((t) => t.game === 'bingo18').map((t) => t.draw_date),
  );
  const planFn = planFor(ctx);
  const jackpotsFn = jackpotsAt(ctx);
  for (const g of GAME_ORDER)
    for (const slot of plannedSlots(g, from, vnDate(now), planFn, jackpotsFn)) {
      if (
        slot.closeAt > now ||
        slot.released ||
        ticketsByKey.has(`${g}|${slot.key}`) ||
        boughtBaseKeys.has(`${g}|${slot.key}`) ||
        (g === 'bingo18' &&
          (bingoDates.has(slot.date) ||
            (slot.date === vnDate(now) && bingoSlotAt(now) != null)))
      )
        continue;
      if (g !== 'bingo18')
        slot.expectedId = expectedIdForSlot(
          g,
          slot.date,
          slot.ti,
          lastOf(ctx, g),
        );
      n.skipped++;
      rows.push({ kind: 'skipped', at: slot.drawAt, game: g, slot });
    }
  rows.sort((a, b) => b.at - a.at);
  return { rows, cost, actual, net: actual - cost, n };
}

export const MAX_TICKET_NOTE_LEN = 200;

export const FAMILY_TAGS = ['Bố', 'Mẹ', 'Vợ', 'Chồng', 'Con'] as const;
export type FamilyTag = (typeof FAMILY_TAGS)[number];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (m) => (m === 'đ' ? 'd' : 'D'))
    .toLowerCase();
}

/** Checks whether a ticket note contains the specified family member tag. */
export function hasFamilyTag(
  note: string | null | undefined,
  tag: string,
): boolean {
  if (!note || !tag) return false;
  const groupMatch = note.match(
    /^\[Nhóm\s+\d{1,2}\s+người(?:\s*·\s*[^\]\r\n]{1,40})?\]/i,
  );
  let body = groupMatch ? note.slice(groupMatch[0].length) : note;
  const tTrim = tag.trim();
  const tLower = tTrim.toLowerCase();
  const tUnaccent = stripAccents(tLower);

  // Pre-scrub compound words that collide with family member syllables:
  // 1. "Bố trí" (arrange) is not family member "Bố"
  if (tTrim === 'Bố' || tUnaccent === 'bo') {
    body = body
      .replace(/(?<![\p{L}\p{N}])bố\s+trí(?![\p{L}\p{N}])/giu, ' ')
      .replace(/(?<![\p{L}\p{N}])bo\s+tri(?![\p{L}\p{N}])/giu, ' ');
  }
  // 2. "con số" (digits / number) is not family member "Con"
  if (tTrim === 'Con' || tUnaccent === 'con') {
    body = body
      .replace(/(?<![\p{L}\p{N}])con\s+số(?![\p{L}\p{N}])/giu, ' ')
      .replace(/(?<![\p{L}\p{N}])con\s+so(?![\p{L}\p{N}])/giu, ' ');
  }

  const escaped = escapeRegex(tTrim);
  const re = new RegExp(
    `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    'iu',
  );
  return re.test(body);
}

/** Toggles a family member tag in a ticket note, preserving group prefixes and clamping to MAX_TICKET_NOTE_LEN (200). */
export function toggleFamilyTag(
  note: string | null | undefined,
  tag: string,
): string {
  const raw = (note ?? '').trim();
  const cleanTag = (tag ?? '').trim();
  if (!cleanTag) return raw.slice(0, MAX_TICKET_NOTE_LEN);

  const groupMatch = raw.match(
    /^\[Nhóm\s+\d{1,2}\s+người(?:\s*·\s*[^\]\r\n]{1,40})?\]/i,
  );
  const groupPrefix = groupMatch ? groupMatch[0] : '';
  let body = groupMatch ? raw.slice(groupPrefix.length).trim() : raw;

  if (hasFamilyTag(body, cleanTag)) {
    const escaped = escapeRegex(cleanTag);
    // Compound-word guard: do not remove "con" in "con số" or "bố" in "bố trí"
    let reTag: RegExp;
    if (cleanTag === 'Con') {
      reTag = new RegExp(
        `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])(?!\\s+số(?![\\p{L}\\p{N}]))`,
        'giu',
      );
    } else if (cleanTag === 'Bố') {
      reTag = new RegExp(
        `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])(?!\\s+trí(?![\\p{L}\\p{N}]))`,
        'giu',
      );
    } else {
      reTag = new RegExp(
        `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
        'giu',
      );
    }
    body = body
      .replace(new RegExp(`\\[\\s*${escaped}\\s*\\]`, 'giu'), ' ')
      .replace(new RegExp(`#${escaped}(?![\\p{L}\\p{N}])`, 'giu'), ' ')
      .replace(reTag, ' ')
      // Collapse middle repeated/orphaned delimiters (e.g. "· ·" or ", ·")
      .replace(/(?:[·,;:-]\s*){2,}/g, ' · ')
      .replace(/\s+/g, ' ')
      // Strip leading and trailing punctuation & whitespace
      .replace(/^[·,;:\s-]+|[·,;:\s-]+$/g, '')
      .trim();
  } else {
    const delim = body.length > 0 ? ' · ' : '';
    body = `${body}${delim}${cleanTag}`;
  }

  const combined = groupPrefix
    ? body
      ? `${groupPrefix} ${body}`
      : groupPrefix
    : body;
  return combined.slice(0, MAX_TICKET_NOTE_LEN).trim();
}

export type TicketStatusFilter = 'all' | 'won' | 'open' | 'settled';

/** Filters ticket ledger rows by game code, ticket status, and optional query string (numbers, draw code, note, family tags). */
export function filterTickets(
  rows: LedgerRow[],
  game: 'all' | GameCode,
  status: TicketStatusFilter,
  query?: string,
): Extract<LedgerRow, { kind: 'ticket' }>[] {
  const trimmed = query?.trim();
  const qLower = trimmed?.toLowerCase() ?? '';
  const cleanQ = qLower.replace(/^[#\s]+/, '');
  const isNumericOnly = /^\d+$/.test(cleanQ);
  const qUnaccent = stripAccents(qLower);

  const matchedFamilyTag = FAMILY_TAGS.find(
    (t) =>
      t.toLowerCase() === qLower || stripAccents(t).toLowerCase() === qUnaccent,
  );

  return rows.filter((r): r is Extract<LedgerRow, { kind: 'ticket' }> => {
    if (r.kind !== 'ticket') return false;
    if (
      game !== 'all' &&
      r.t.game !== game &&
      !(game === 'max3d' && r.t.game === 'max3dplus')
    )
      return false;
    if (status === 'won' && resultOf(r.status, r.label).stage !== 'won')
      return false;
    if (status === 'open' && hasResult(r.status)) return false;
    if (status === 'settled' && !hasResult(r.status)) return false;

    if (!qLower) return true;

    // 1. Note matching (custom notes, unaccented, & family tags)
    const note = (r.t.note ?? '').toLowerCase();
    if (matchedFamilyTag) {
      if (hasFamilyTag(r.t.note, matchedFamilyTag)) return true;
      if (
        qUnaccent &&
        hasFamilyTag(
          stripAccents(r.t.note ?? ''),
          stripAccents(matchedFamilyTag),
        )
      ) {
        return true;
      }
    } else {
      if (note.includes(qLower)) return true;
      if (qUnaccent && stripAccents(note).includes(qUnaccent)) return true;
      if (trimmed && hasFamilyTag(r.t.note, trimmed)) return true;
    }

    // 2. Draw ID matching (#1425, #01425, 1425, 01425, or partial)
    if (r.t.draw_id != null) {
      const rawId = String(r.t.draw_id);
      const padId = rawId.padStart(5, '0');
      const hashRaw = `#${rawId}`.toLowerCase();
      const hashPad = `#${padId}`.toLowerCase();
      if (
        rawId === cleanQ ||
        padId === cleanQ ||
        hashRaw === qLower ||
        hashPad === qLower ||
        rawId.includes(cleanQ) ||
        hashRaw.includes(qLower) ||
        (cleanQ.length >= 2 &&
          cleanQ !== '00' &&
          (padId.startsWith(cleanQ) || hashPad.startsWith(qLower)))
      ) {
        return true;
      }
    }

    // 3. Game name matching (only when query contains non-digit characters)
    if (!isNumericOnly) {
      const gCode = r.t.game.toLowerCase();
      const gName = (GAMES[r.t.game]?.name ?? '').toLowerCase();
      const matchesCode =
        gCode === cleanQ || (cleanQ.length >= 3 && gCode.startsWith(cleanQ));
      const matchesName =
        new RegExp(
          `(?<![\\p{L}\\p{N}])${escapeRegex(cleanQ)}(?![\\p{L}\\p{N}])`,
          'iu',
        ).test(gName) ||
        (cleanQ.length >= 3 && gName.includes(cleanQ));
      if (matchesCode || matchesName) {
        return true;
      }
    }

    // 4. Ticket numbers matching
    const tokens = qLower.split(/[\s,·\-_/]+/).filter(Boolean);
    if (tokens.length > 0) {
      if ('nums' in r.t.pick && Array.isArray(r.t.pick.nums)) {
        const nums = r.t.pick.nums;
        const specials =
          r.t.pick.specials && r.t.pick.specials.length > 0
            ? r.t.pick.specials
            : r.t.pick.special != null
              ? [r.t.pick.special]
              : [];
        const allNumsMatch = tokens.every((tok) => {
          const numVal = parseInt(tok, 10);
          if (!Number.isNaN(numVal) && numVal > 0) {
            return nums.includes(numVal) || specials.includes(numVal);
          }
          return false;
        });
        if (allNumsMatch) return true;
      } else {
        const pickText = pickToInputText(r.t.pick).toLowerCase();
        const allTokensMatch = tokens.every((tok) => {
          const paddedTok =
            tok.length === 1 && /^\d$/.test(tok) ? `0${tok}` : tok;
          return pickText.includes(tok) || pickText.includes(paddedTok);
        });
        if (allTokensMatch) return true;
      }
    }

    return false;
  });
}

// ---- formatting
export const fmtVN = (ms: number, sec = false) => {
  const p = vnParts(ms);
  return `${pad(p.d)}/${pad(p.m)}/${p.y} ${pad(p.h)}:${pad(p.mi)}${sec ? `:${pad(p.s)}` : ''}`;
};
export const fmtTime = (ms: number) => fmtVN(ms).slice(11);
export const fmtMoney = (v: number | null) =>
  v == null
    ? '—'
    : (v < 0 ? '−' : '') +
      Math.round(Math.abs(v)).toLocaleString('vi-VN') +
      '\u00a0đ'; // no-break space: "đ" never wraps alone
export const fmtId = (g: GameCode, id: number | null | undefined) =>
  id == null ? '?' : `#${g === 'bingo18' ? id : String(id).padStart(5, '0')}`;
export const fmtTy = (v: number) =>
  `${(v / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tỷ`;
export const fmtPct = (r: number) =>
  `${(r * 100).toFixed(1).replace('.', ',')}%`;
/** "Jackpot 45 tỷ" / "Jackpot 1: 45 tỷ, Jackpot 2: 3,2 tỷ", or null when no jackpot of the game is known. */
export function jackpotText(g: GameCode, jk: Jackpots | null | undefined) {
  if (g === 'power655' && jk?.power655) {
    const { jackpot1: a, jackpot2: b } = jk.power655;
    return a == null
      ? null
      : `Jackpot 1: ${fmtTy(a)}` +
          (b == null ? '' : `, Jackpot 2: ${fmtTy(b)}`);
  }
  const j =
    g === 'mega645'
      ? jk?.mega645?.jackpot
      : g === 'lotto535'
        ? jk?.lotto535?.jackpot
        : null;
  return j == null ? null : `Jackpot ${fmtTy(j)}`;
}
export function countdown(ms: number) {
  if (ms <= 0) return 'hết hạn';
  const s = Math.floor(ms / 1000),
    d = Math.floor(s / 86400),
    h = Math.floor((s % 86400) / 3600),
    m = Math.floor((s % 3600) / 60);
  if (d) return `${d} ngày ${h} giờ ${m} phút`;
  if (h) return `${h} giờ ${m} phút ${s % 60} giây`;
  return `${m} phút ${s % 60} giây`;
}
export function bingoBetText(b: BingoBet): string {
  if (b.type === 'one') return `1 số: ${b.num}`;
  if (b.type === 'two') return `2 số trùng: ${b.num}${b.num}`;
  if (b.type === 'three') return `3 số trùng: ${b.num}${b.num}${b.num}`;
  if (b.type === 'triple_any') return '3 số trùng bất kỳ';
  if (b.type === 'sum') return `Cộng tổng: ${b.total}`;
  return b.size === 'small'
    ? 'Nhỏ (3–9)'
    : b.size === 'draw'
      ? 'Hòa (10–11)'
      : 'Lớn (12–18)';
}

export function bingoBetSpoken(b: BingoBet): string {
  if (b.type === 'one') return `cược 1 số, số ${b.num}`;
  if (b.type === 'two') return `cược 2 số trùng, cặp ${b.num} ${b.num}`;
  if (b.type === 'three') return `cược 3 số trùng, bộ ba ${b.num}`;
  if (b.type === 'triple_any') return 'cược 3 số trùng bất kỳ';
  if (b.type === 'sum') return `cược cộng tổng ${b.total}`;
  return b.size === 'small'
    ? 'cược Nhỏ, tổng 3 đến 9'
    : b.size === 'draw'
      ? 'cược Hòa, tổng 10 hoặc 11'
      : 'cược Lớn, tổng 12 đến 18';
}

/** The pick read aloud the way it is typed in the Vietlott app: lotto numbers one by one, Max 3D digit by digit. */
export function spoken(game: GameCode, pick: Pick): string {
  const name = GAMES[game].name.replace('/', ' trên ');
  if ('nums' in pick) {
    const sps =
      pick.specials && pick.specials.length > 0
        ? pick.specials
        : pick.special != null
          ? [pick.special]
          : [];
    const spText = sps.length > 0 ? `, số đặc biệt ${sps.join(', ')}` : '';
    const sp = toSystemPick(game, pick);
    const baoPrefix = sp ? `${systemBetMeta(sp).label}: ` : '';
    return `${name}: ${baoPrefix}${pick.nums.join(', ')}${spText}.`;
  }
  if ('num' in pick) return `${name}: ${[...pick.num].join(' ')}.`;
  if ('a' in pick)
    return `${name}: ${[...pick.a].join(' ')}, rồi ${[...pick.b].join(' ')}.`;
  return `${name}: ${bingoBetSpoken(pick.bet)}.`;
}

/** A draw's result read aloud: the game, the draw, then the numbers as on the results page (Max 3D prize by prize, digit
 *  by digit; Bingo18 with its sum). */
export function spokenResult(
  g: DataGame,
  id: number,
  r: readonly (number | string)[],
): string {
  const name = GAMES[g].name.replace('/', ' trên '),
    d = (x: number | string) => [...String(x)].join(' ');
  const body =
    g === 'power655'
      ? `${r.slice(0, 6).join(', ')}, số đặc biệt ${r[6]}`
      : g === 'mega645'
        ? r.join(', ')
        : g === 'lotto535'
          ? `${r.slice(0, 5).join(', ')}, số đặc biệt ${r[5]}`
          : g === 'bingo18'
            ? `${r.join(', ')}, tổng ${Number(r[0]) + Number(r[1]) + Number(r[2])}`
            : [
                ['đặc biệt', 0, 2],
                ['nhất', 2, 6],
                ['nhì', 6, 12],
                ['ba', 12, 20],
              ]
                .map(
                  ([l, a, z]) =>
                    `giải ${l}: ${r
                      .slice(a as number, z as number)
                      .map(d)
                      .join(', ')}`,
                )
                .join('; ');
  return `${name}, kỳ ${fmtId(g, id).replace('#', '')}: ${body}.`;
}
/** A plan shared as a link (Thiết lập → Chia sẻ kế hoạch): budget, buying time and the strategy, or the per-game plan
 *  when it was changed from the suggestion, as base64url JSON in ?ke-hoach=. readPlanLink accepts only what it can check. */
const STRATEGY_KEYS = ['return', 'steady', 'jackpot'] as const;
const b64u = (s: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(s)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const unb64u = (s: string) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
      c.charCodeAt(0),
    ),
  );
export function planLink(s: PlanSettings, strategy: string | null): string {
  const free = isFreeMode(s);
  const sf = isSmartFilter(s);
  return b64u(
    JSON.stringify(
      strategy && !free
        ? {
            b: s.budget,
            t: s.buyTime,
            s: strategy,
            ...(s.feePct != null ? { f: s.feePct } : {}),
          }
        : {
            b: s.budget,
            t: s.buyTime,
            p: {
              ...s.plan,
              ...(free ? { _mode: 'free' } : {}),
              ...(free && sf ? { _smartFilter: true } : {}),
            },
            ...(s.feePct != null ? { f: s.feePct } : {}),
          },
    ),
  );
}
export function readPlanLink(token: string | null): PlanSettings | null {
  try {
    const o = JSON.parse(unb64u(token ?? ''));
    if (
      !Number.isInteger(o.b) ||
      o.b < 0 ||
      o.b > 100_000_000 ||
      !/^\d\d:\d\d$/.test(o.t)
    )
      return null;
    const feePct =
      typeof o.f === 'number' && Number.isFinite(o.f) ? { feePct: o.f } : {};
    if (STRATEGY_KEYS.includes(o.s))
      return {
        budget: o.b,
        buyTime: o.t,
        plan: suggestPlan(o.s, o.b),
        ...feePct,
      };
    const rawP = o.p && typeof o.p === 'object' ? o.p : {};
    const free = rawP._mode === 'free' || o.m === 'free';
    const sf =
      typeof rawP._smartFilter === 'boolean'
        ? rawP._smartFilter
        : typeof o.sf === 'boolean'
          ? o.sf
          : false;
    const plan: PlanSettings['plan'] = {
      ...(free ? { _mode: 'free' } : {}),
      ...(free && sf ? { _smartFilter: true } : {}),
    };
    let gameCount = 0;
    for (const [g, val] of Object.entries(rawP)) {
      if (g === '_mode' || g === '_smartFilter') continue;
      const v =
        val && typeof val === 'object'
          ? (val as Record<string, unknown>)
          : null;
      if (
        !GAME_ORDER.includes(g as GameCode) ||
        typeof v?.on !== 'boolean' ||
        !(v.target == null || Number.isInteger(v.target))
      )
        return null;
      gameCount++;
      plan[g as GameCode] = {
        on: v.on,
        target: (v.target as number | null | undefined) ?? null,
        ...(Number.isInteger(v.splitTickets)
          ? { splitTickets: v.splitTickets as number }
          : {}),
      };
    }
    return gameCount > 0
      ? {
          budget: o.b,
          buyTime: o.t,
          plan,
          ...(free ? { mode: 'free' as const, smartFilter: sf } : {}),
          ...feePct,
        }
      : null;
  } catch {
    return null;
  }
}
export function pickText(p: Pick) {
  if ('nums' in p) {
    const baseNums = p.nums.map(pad).join(' ');
    const sps =
      p.specials && p.specials.length > 0
        ? p.specials
        : p.special != null
          ? [p.special]
          : [];
    const spPart = sps.length > 0 ? ` ĐB ${sps.map(pad).join(' ')}` : '';
    const prefix =
      p.bao === 5 && p.nums.length === 5
        ? 'Bao 5: '
        : sps.length > 0 && (p.nums.length > 5 || sps.length > 1)
          ? p.nums.length === 5
            ? 'Bao ĐB: '
            : sps.length === 1
              ? `Bao ${p.nums.length}: `
              : `Bao ${p.nums.length}×${sps.length} ĐB: `
          : sps.length === 0 && p.nums.length > 6
            ? `Bao ${p.nums.length}: `
            : '';
    return `${prefix}${baseNums}${spPart}`;
  }
  if ('num' in p) return p.num;
  if ('a' in p) return `${p.a} ${p.b}`;
  return bingoBetText(p.bet);
}
export function pickToInputText(p: Pick): string {
  if ('nums' in p) {
    const s = p.nums.map(pad).join(' ');
    const sps =
      p.specials && p.specials.length > 0
        ? p.specials
        : p.special != null
          ? [p.special]
          : [];
    return sps.length > 0 ? `${s} ĐB ${sps.map(pad).join(' ')}` : s;
  }
  if ('num' in p) return p.num;
  if ('a' in p) return `${p.a} ${p.b}`;
  const b = p.bet;
  if (b.type === 'one') return String(b.num);
  if (b.type === 'two') return `${b.num}${b.num}`;
  if (b.type === 'three') return `${b.num}${b.num}${b.num}`;
  if (b.type === 'triple_any') return '3 số bất kỳ';
  if (b.type === 'sum') return `Tổng ${b.total}`;
  return b.size === 'small' ? 'Nhỏ' : b.size === 'draw' ? 'Hòa' : 'Lớn';
}

/** "Thống kê của tôi" from the ledger: months in a row within budget (counting back from this month, a month with no tickets
 *  counts as within), the biggest prize, and per game: tickets with a result, how many won, and money back per 10.000 đ
 *  (the page sets it against the game's average from expectedReturn, as Phương pháp shows it). */
export function myStats(
  ctx: Pick_<Ctx, 'tickets' | 'history' | 'settings'>,
  rows: LedgerRow[],
  now: number,
) {
  const mine = rows.flatMap((r) => (r.kind === 'ticket' ? [r] : []));
  const first = mine.map((r) => r.t.draw_date).sort()[0];
  let streak = 0;
  if (first) {
    let { y, m } = vnParts(now);
    while (`${y}-${pad(m)}` >= first.slice(0, 7)) {
      const key = `${y}-${pad(m)}`,
        spent = mine
          .filter((r) => r.t.draw_date.startsWith(key))
          .reduce((a, r) => a + r.t.stake + (r.t.fee ?? 0), 0),
        ms = settingsFor(ctx.history, y, m, ctx.settings);
      if (!isFreeMode(ms) && spent > ms.budget) break;
      streak++;
      if (m === 1) {
        y--;
        m = 12;
      } else {
        m--;
      }
    }
  }
  const best = mine.reduce<(typeof mine)[number] | null>(
    (b, r) => (r.got > (b?.got ?? 0) ? r : b),
    null,
  );
  const games = GAME_ORDER.map((g) => {
    const done = mine.filter((r) => r.t.game === g && hasResult(r.status)),
      spent = done.reduce((a, r) => a + r.t.stake, 0),
      got = done.reduce((a, r) => a + r.got, 0);
    return {
      game: g,
      n: done.length,
      won: done.filter((r) => r.got > 0).length,
      back: spent ? Math.round((got / spent) * 1000) * 10 : null,
    };
  }).filter((x) => x.n > 0);
  const byNum = new Map<
    string,
    { game: GameCode; num: string; played: number; won: number; got: number }
  >();
  for (const r of mine) {
    if (!hasResult(r.status) || !r.t.pick) continue;
    const p = r.t.pick,
      g = r.t.game;
    const nums =
      'nums' in p
        ? [
            ...p.nums,
            ...(p.specials ?? (p.special != null ? [p.special] : [])),
          ].map(pad)
        : 'num' in p
          ? [p.num]
          : 'a' in p
            ? [p.a, p.b]
            : 'bet' in p
              ? [pickToInputText(p)]
              : [];
    for (const num of new Set(nums)) {
      const k = `${g}:${num}`,
        cur = byNum.get(k) ?? { game: g, num, played: 0, won: 0, got: 0 };
      cur.played++;
      if (r.got > 0) {
        cur.won++;
        cur.got += r.got;
      }
      byNum.set(k, cur);
    }
  }
  const lucky = [...byNum.values()]
    .sort(
      (a, b) =>
        b.won - a.won ||
        b.got - a.got ||
        b.played - a.played ||
        a.num.localeCompare(b.num),
    )
    .slice(0, 6);
  const yms = [...new Set(mine.map((r) => r.t.draw_date.slice(0, 7)))]
    .sort()
    .slice(-6);
  const months = yms.map((ym) => {
    const [y, m] = ym.split('-').map(Number);
    const rs = mine.filter((r) => r.t.draw_date.startsWith(ym));
    const spent = rs.reduce((a, r) => a + r.t.stake + (r.t.fee ?? 0), 0);
    const got = rs
      .filter((r) => hasResult(r.status))
      .reduce((a, r) => a + r.got, 0);
    const ms = settingsFor(ctx.history, y, m, ctx.settings);
    const budget = ms.budget;
    const freeMode = isFreeMode(ms);
    return { ym, y, m, tickets: rs.length, spent, got, budget, freeMode };
  });
  return { streak, best, games, lucky, months, tickets: mine.length };
}

/** "Năm … của bạn" (Kết quả → Vé của tôi): one year of tickets with a result. expected: what those tickets were expected to
 *  bring back (expectedReturn with the jackpots at each draw), to set luck apart. budgetMonths: months with tickets that
 *  stayed within that month's budget (or ran in free mode). */
export function yearStats(
  ctx: Pick_<Ctx, 'history' | 'settings' | 'jackpotRuns'>,
  rows: LedgerRow[],
  y: number,
) {
  const all = rows.flatMap((r) =>
    r.kind === 'ticket' && r.t.draw_date.startsWith(`${y}-`) ? [r] : [],
  );
  const settled = all.filter((r) => hasResult(r.status));
  const jk = jackpotsAt(ctx as Ctx),
    spentOf = (r: (typeof all)[number]) => r.t.stake + (r.t.fee ?? 0);
  const months = Array.from({ length: 12 }, (_, i) => {
    const rs = all.filter((r) => Number(r.t.draw_date.slice(5, 7)) === i + 1);
    const settledRs = rs.filter((r) => hasResult(r.status));
    return {
      m: i + 1,
      n: rs.length,
      settledN: settledRs.length,
      spent: rs.reduce((a, r) => a + spentOf(r), 0),
      settledSpent: settledRs.reduce((a, r) => a + spentOf(r), 0),
      got: settledRs.reduce((a, r) => a + r.got, 0),
    };
  }).filter((x) => x.n > 0);
  const settledMonths = months.filter((x) => x.settledN > 0);
  const spent = all.reduce((a, r) => a + spentOf(r), 0),
    got = settled.reduce((a, r) => a + r.got, 0);
  return {
    y,
    tickets: all.length,
    pending: all.length - settled.length,
    spent,
    got,
    wins: settled.filter((r) => r.got > 0).length,
    stake: settled.reduce((a, r) => a + r.t.stake, 0),
    expected: Math.round(
      settled.reduce((a, r) => {
        const parsedClose = r.t.draw_at ? closeAtOf(r.t) : Number.NaN;
        const closeAt = Number.isFinite(parsedClose)
          ? parsedClose
          : r.at - GAMES[r.t.game].cutoffMin * 60_000;
        const jAt = jk(closeAt) ?? jk(r.at);
        const split =
          (r.t.game === 'lotto535' && (r.t.draw_key ?? '').includes('T21#')) ||
          isSplitDraw(r.t.game, r.t.draw_date, r.t.draw_ti ?? 0, closeAt, jAt);
        return (
          a + r.t.stake * expectedReturn(r.t.game, jAt, split, r.t.draw_date)
        );
      }, 0),
    ),
    best: settled.reduce<(typeof settled)[number] | null>(
      (b, r) => (r.got > (b?.got ?? 0) ? r : b),
      null,
    ),
    bestMonth: settledMonths.reduce<(typeof settledMonths)[number] | null>(
      (b, x) => (!b || x.got - x.settledSpent > b.got - b.settledSpent ? x : b),
      null,
    ),
    months: months.length,
    budgetMonths: months.filter((x) => {
      const ms = settingsFor(ctx.history, y, x.m, ctx.settings);
      return isFreeMode(ms) || x.spent <= ms.budget;
    }).length,
    topGame:
      GAME_ORDER.map((g) => ({
        g,
        n: all.filter((r) => r.t.game === g).length,
      })).sort((a, b) => b.n - a.n)[0]?.g ?? null,
  };
}

/** How often a jackpot series (oldest first, one value per draw) rose to `need` or above, each climb counted once, and the
 *  day it last was there: the caption of the jackpot chart on Phương pháp. */
export function climbs(series: { day: string; j: number }[], need: number) {
  let n = 0,
    last: string | null = null;
  series.forEach((p, i) => {
    if (p.j >= need && (i === 0 || series[i - 1].j < need)) n++;
    if (p.j >= need) last = p.day;
  });
  return { n, last };
}

// ---- state machines: each answers "what is this thing now?" in one place, rules checked in the order listed
/** A planned (or off-plan) ticket on Lịch chơi:
 *  bought (a ticket is recorded) → skip (released: its jackpot is too small, never bought) → missed (sale closed, not
 *  bought) → paused (a break covers its day) → open (on sale today, or tomorrow for non-Bingo games: buy button) →
 *  later (after tomorrow, or tomorrow's Bingo18 which only sells 6 minutes per draw: "Tôi đã mua trước").
 *  The top card, the day's rows and the strip's dots all read this. */
export type SlotState =
  | 'bought'
  | 'skip'
  | 'missed'
  | 'paused'
  | 'open'
  | 'later';
export function slotState(
  r: Pick_<Row, 'ticket' | 'slot'>,
  now: number,
  pauseUntil: string | null,
): SlotState {
  if (r.ticket) return 'bought';
  if (r.slot.released) return 'skip';
  if (now >= r.slot.closeAt) return 'missed';
  if (pauseUntil && r.slot.date < pauseUntil) return 'paused';
  const lastOpen =
    r.slot.game === 'bingo18' ? vnDate(now) : addDays(vnDate(now), 1);
  return r.slot.date <= lastOpen ? 'open' : 'later';
}
/** True only when a slot dated today is still open to buy (not bought, not released, before close, not on a break).
 *  todayRows looks 45 days ahead, so its rows alone are not "today". */
export function hasOpenTodayTicket(ctx: Ctx, now: number): boolean {
  const today = vnDate(now);
  // Offline-queued buys count as bought, as on Hôm nay (HomePage's effectiveCtx).
  const outbox = ctx.user === null ? [] : getOutboxTickets(ctx.user?.id);
  let tickets = ctx.tickets;
  if (outbox.length > 0) {
    const ids = new Set(tickets.map((t) => t.id));
    tickets = [...outbox.filter((t) => !ids.has(t.id)), ...tickets];
  }
  const c = tickets === ctx.tickets ? ctx : { ...ctx, tickets };
  return todayRows(c, now).some(
    (r) =>
      r.slot.date === today &&
      slotState(r, now, c.settings.pauseUntil) === 'open',
  );
}
type Pick_<T, K extends keyof T> = { [P in K]: T[P] };
/** A break (Thiết lập → Tạm nghỉ chơi) is on while its end date is after today; the player plays again on that day. */
export const isPaused = (pauseUntil: string | null, today: string) =>
  !!pauseUntil && pauseUntil > today;

/** A bought ticket's result (Vé của tôi), from its settlement status:
 *  waiting (open: not drawn yet) → checking (unverified: drawn, no result yet) → conflict (sources disagree, being
 *  checked) | won / lost, either one provisional (one source only) or final (settled). */
export type ResultState = {
  stage: 'waiting' | 'checking' | 'conflict' | 'won' | 'lost';
  provisional: boolean;
  text: string;
};
export function resultOf(
  status: Settlement['status'],
  label: string | null,
): ResultState {
  if (status === 'settled' || status === 'provisional') {
    const won = !!label && label !== 'Không trúng',
      provisional = status === 'provisional';
    return {
      stage: won ? 'won' : 'lost',
      provisional,
      text: `${label ?? 'Có kết quả'}${provisional ? ' (tạm tính)' : ''}`,
    };
  }
  return {
    stage:
      status === 'open'
        ? 'waiting'
        : status === 'conflict'
          ? 'conflict'
          : 'checking',
    provisional: false,
    text: STATUS_WORD[status] ?? 'đang đối soát',
  };
}
/** Has a result, so money received counts (won or lost, provisional or final). */
export const hasResult = (status: Settlement['status']) =>
  status === 'settled' || status === 'provisional';

/** The signed-in account here: loading (session not read yet) → guest (signed out) → unregistered (signed in to another
 *  app on the shared Auth, not tagged for this one: "Dùng tài khoản này?") → registered (user_metadata.app = 'vietlott'). */
export type AccountState = 'loading' | 'guest' | 'unregistered' | 'registered';
export const accountState = (
  session:
    | { user: { user_metadata?: Record<string, unknown> } }
    | null
    | undefined,
): AccountState =>
  session === undefined
    ? 'loading'
    : !session
      ? 'guest'
      : session.user.user_metadata?.app === APP
        ? 'registered'
        : 'unregistered';

export const STATUS_WORD: Record<string, string> = {
  open: 'chờ quay',
  unverified: 'đã quay, đang chờ kết quả',
  checking: 'đang đối soát',
  provisional: 'tạm tính',
  settled: 'đã có kết quả',
  conflict: 'đang kiểm tra kết quả',
  skipped: 'không mua',
};

// ---- results (Kết quả) and manual entry
// ---- Interactive Number Grid selector helpers
export type MatrixGame = 'power655' | 'mega645' | 'lotto535' | 'bingo18';

export function isMatrixGame(g: GameCode): g is MatrixGame {
  return (
    g === 'power655' || g === 'mega645' || g === 'lotto535' || g === 'bingo18'
  );
}

export type GridSelection = {
  nums: number[];
  special?: number | null;
  specials?: number[];
};

export type GridGameConfig = {
  min: number;
  max: number;
  limit: number;
  special?: {
    min: number;
    max: number;
    limit: number;
  };
};

export const GRID_CONFIGS: Record<MatrixGame, GridGameConfig> = {
  power655: { min: 1, max: 55, limit: 6 },
  mega645: { min: 1, max: 45, limit: 6 },
  lotto535: {
    min: 1,
    max: 35,
    limit: 5,
    special: { min: 1, max: 12, limit: 1 },
  },
  bingo18: { min: 1, max: 6, limit: 1 },
};

export function canSelectBall(
  game: MatrixGame,
  selection: GridSelection,
  num: number,
  isSpecial = false,
  limits?: { primary?: number; special?: number },
): boolean {
  const cfg = GRID_CONFIGS[game];
  if (isSpecial) {
    if (!cfg.special) return false;
    if (num < cfg.special.min || num > cfg.special.max) return false;
    const spLimit = limits?.special ?? cfg.special.limit;
    const spList =
      selection.specials ??
      (selection.special != null ? [selection.special] : []);
    if (spList.includes(num)) return true;
    return spList.length < spLimit;
  }
  if (num < cfg.min || num > cfg.max) return false;
  if (selection.nums.includes(num)) return true;
  const primaryLimit = limits?.primary ?? cfg.limit;
  return selection.nums.length < primaryLimit;
}

export function toggleGridBall(
  game: MatrixGame,
  current: GridSelection,
  num: number,
  isSpecial = false,
  limits?: { primary?: number; special?: number },
): GridSelection {
  const cfg = GRID_CONFIGS[game];
  if (isSpecial) {
    if (!cfg.special) return current;
    if (num < cfg.special.min || num > cfg.special.max) return current;
    const spLimit = limits?.special ?? cfg.special.limit;
    if (spLimit <= 1) {
      const nextSp = current.special === num ? null : num;
      return {
        ...current,
        special: nextSp,
        ...(current.specials !== undefined
          ? { specials: nextSp != null ? [nextSp] : [] }
          : {}),
      };
    }
    const prevList =
      current.specials ?? (current.special != null ? [current.special] : []);
    const exists = prevList.includes(num);
    const nextList = exists
      ? prevList.filter((n) => n !== num)
      : prevList.length < spLimit
        ? [...prevList, num].sort((a, b) => a - b)
        : prevList;
    return {
      ...current,
      special: nextList[0] ?? null,
      specials: nextList,
    };
  }
  if (num < cfg.min || num > cfg.max) return current;
  const exists = current.nums.includes(num);
  if (exists) {
    return {
      ...current,
      nums: current.nums.filter((n) => n !== num),
    };
  }
  const primaryLimit = limits?.primary ?? cfg.limit;
  if (current.nums.length >= primaryLimit) {
    return current;
  }
  return {
    ...current,
    nums: [...current.nums, num].sort((a, b) => a - b),
  };
}

export function clearGridSelection(): GridSelection {
  return { nums: [], special: null };
}

export function formatGridSelection(
  game: MatrixGame,
  selection: GridSelection,
): string {
  if (game === 'bingo18') {
    return selection.nums.length > 0 ? String(selection.nums[0]) : '';
  }
  const mainPart = selection.nums.map(pad).join(' ');
  if (game === 'lotto535') {
    const spList =
      selection.specials && selection.specials.length > 0
        ? selection.specials
        : selection.special != null
          ? [selection.special]
          : [];
    if (spList.length > 0) {
      const spText = spList.map(pad).join(' ');
      return mainPart ? `${mainPart} ĐB ${spText}` : `ĐB ${spText}`;
    }
    return mainPart;
  }
  return mainPart;
}

export function parseGridSelection(
  game: MatrixGame,
  text: string,
  limits?: { primary?: number; special?: number },
): GridSelection {
  if (!text?.trim()) return { nums: [], special: null };
  const cfg = GRID_CONFIGS[game];
  const primaryLimit = limits?.primary ?? cfg.limit;
  const spLimit = limits?.special ?? cfg.special?.limit ?? 1;

  if (game === 'bingo18') {
    const digits = text.match(/\d+/g) ?? [];
    const valid = digits
      .map(Number)
      .filter((n) => n >= cfg.min && n <= cfg.max);
    return { nums: valid.length > 0 ? [valid[0]] : [], special: null };
  }

  if (game === 'lotto535') {
    if (/đb|db/i.test(text)) {
      const parts = text.split(/(?:đb|db)\s*/i);
      const rawMain = (parts[0].match(/\d+/g) ?? []).map(Number);
      const rawSp = (parts[1]?.match(/\d+/g) ?? []).map(Number);
      const mainValid = [...new Set(rawMain)]
        .filter((n) => n >= cfg.min && n <= cfg.max)
        .slice(0, primaryLimit)
        .sort((a, b) => a - b);
      const spValidList = [...new Set(rawSp)]
        .filter(
          (n) => cfg.special && n >= cfg.special.min && n <= cfg.special.max,
        )
        .slice(0, spLimit)
        .sort((a, b) => a - b);
      return {
        nums: mainValid,
        special: spValidList[0] ?? null,
        ...(spLimit > 1 ? { specials: spValidList } : {}),
      };
    }
    const nums = (text.match(/\d+/g) ?? []).map(Number);
    if (nums.length <= primaryLimit) {
      const valid = [...new Set(nums)]
        .filter((n) => n >= cfg.min && n <= cfg.max)
        .sort((a, b) => a - b);
      return {
        nums: valid,
        special: null,
        ...(spLimit > 1 ? { specials: [] } : {}),
      };
    }
    const primary: number[] = [];
    const specials: number[] = [];
    for (let i = 0; i < nums.length; i++) {
      const n = nums[i];
      if (
        primary.length < primaryLimit &&
        n >= cfg.min &&
        n <= cfg.max &&
        !primary.includes(n)
      ) {
        primary.push(n);
      } else if (
        primary.length === primaryLimit &&
        specials.length < spLimit &&
        cfg.special &&
        n >= cfg.special.min &&
        n <= cfg.special.max &&
        !specials.includes(n)
      ) {
        specials.push(n);
        if (specials.length >= spLimit) break;
      }
    }
    return {
      nums: primary.sort((a, b) => a - b),
      special: specials[0] ?? null,
      ...(spLimit > 1
        ? { specials: specials.slice().sort((a, b) => a - b) }
        : {}),
    };
  }

  const nums = (text.match(/\d+/g) ?? []).map(Number);
  const valid = [...new Set(nums)]
    .filter((n) => n >= cfg.min && n <= cfg.max)
    .slice(0, primaryLimit)
    .sort((a, b) => a - b);
  return { nums: valid, special: null };
}

/**
 * Randomly fills the remainder of required balls up to targetCount from available
 * numbers in the game's pool without duplicates, preserving existing numbers.
 */
export function fillRandomMissing(
  game: GameCode,
  current: number[],
  targetCount: number,
  rng: () => number = Math.random,
): number[] {
  const cfg = isMatrixGame(game)
    ? GRID_CONFIGS[game]
    : { min: 1, max: 45, limit: 6 };
  const min = cfg.min;
  const max = cfg.max;

  // Sanitize and deduplicate existing numbers within valid bounds
  const existing = Array.from(
    new Set(
      current.filter(
        (n) =>
          typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max,
      ),
    ),
  ).sort((a, b) => a - b);

  if (targetCount <= 0) return [];
  if (existing.length >= targetCount) {
    return existing.slice(0, targetCount).sort((a, b) => a - b);
  }

  // Build pool of available unselected numbers
  const pool: number[] = [];
  for (let n = min; n <= max; n++) {
    if (!existing.includes(n)) {
      pool.push(n);
    }
  }

  // Sample without replacement
  const needed = Math.min(targetCount - existing.length, pool.length);
  const picked: number[] = [];
  const poolCopy = [...pool];
  for (let i = 0; i < needed && poolCopy.length > 0; i++) {
    const idx = Math.floor(rng() * poolCopy.length);
    picked.push(poolCopy.splice(idx, 1)[0]);
  }

  return [...existing, ...picked].sort((a, b) => a - b);
}

function parseBingoPick(raw: string): Pick | null {
  const s = raw.trim();
  if (!s) return null;
  if (
    /^\s*(?:3\s*s[ốo]\s*(?:tr[ùu]ng\s*)?b[ấa]t\s*k[ỳy]|b[ộo]\s*ba\s*b[ấa]t\s*k[ỳy]|ba\s*s[ốo]\s*b[ấa]t\s*k[ỳy]|xxx|\*\*\*)\s*$/iu.test(
      s,
    )
  )
    return { bet: { type: 'triple_any' } };
  if (
    /^\s*(?:cược\s*)?(?:nh[ỏo]|nho|x[ỉi]u|xiu)(?:\s*\(?3\s*[-–]\s*9\)?)?\s*$/i.test(
      s,
    )
  )
    return { bet: { type: 'size', size: 'small' } };
  if (
    /^\s*(?:cược\s*)?(?:h[òo]a|hoà|hoa)(?:\s*\(?10\s*[-–]\s*11\)?)?\s*$/i.test(
      s,
    )
  )
    return { bet: { type: 'size', size: 'draw' } };
  if (
    /^\s*(?:cược\s*)?(?:l[ớo]n|lon|t[àa]i|tai)(?:\s*\(?12\s*[-–]\s*18\)?)?\s*$/i.test(
      s,
    )
  )
    return { bet: { type: 'size', size: 'big' } };
  const dCode = s.match(/^\s*d0?([1-6])\s*$/i);
  if (dCode) return { bet: { type: 'one', num: Number(dCode[1]) } };
  const sumMatch = s.match(
    /^\s*(?:c[ộo]ng\s*t[ổo]ng|t[ổo]ng|t)\s*[:=]?\s*(\d{1,2})\s*$/i,
  );
  if (sumMatch) {
    const total = Number(sumMatch[1]);
    return total >= 3 && total <= 18 ? { bet: { type: 'sum', total } } : null;
  }
  const threePrefix = s.match(
    /^\s*3\s*s[ốo](?:\s*tr[ùu]ng)?\s*[:=]?\s*([1-6])\1{0,2}\s*$/i,
  );
  if (threePrefix)
    return { bet: { type: 'three', num: Number(threePrefix[1]) } };
  const twoPrefix = s.match(
    /^\s*2\s*s[ốo](?:\s*tr[ùu]ng)?\s*[:=]?\s*([1-6])\1?\s*$/i,
  );
  if (twoPrefix) return { bet: { type: 'two', num: Number(twoPrefix[1]) } };
  const onePrefix = s.match(
    /^\s*1\s*s[ốo](?:\s*tr[ùu]ng)?\s*[:=]?\s*([1-6])\s*$/i,
  );
  if (onePrefix) return { bet: { type: 'one', num: Number(onePrefix[1]) } };
  if (/^\s*([1-6])\1\1\s*$/.test(s))
    return { bet: { type: 'three', num: Number(s.trim()[0]) } };
  if (/^\s*([1-6])\1\s*$/.test(s))
    return { bet: { type: 'two', num: Number(s.trim()[0]) } };
  const t = s.match(/\d+/g) ?? [];
  const v = t.map(Number);
  if (v.length === 1 && v[0] >= 1 && v[0] <= 6)
    return { bet: { type: 'one', num: v[0] } };
  if (v.length === 2 && v[0] === v[1] && v[0] >= 1 && v[0] <= 6)
    return { bet: { type: 'two', num: v[0] } };
  if (
    v.length === 3 &&
    v[0] === v[1] &&
    v[1] === v[2] &&
    v[0] >= 1 &&
    v[0] <= 6
  )
    return { bet: { type: 'three', num: v[0] } };
  return null;
}

/** Numbers the player typed in for a ticket (their own instead of the suggestion), or null when they do not fit the game.
 *  Power/Mega: 6 different numbers; Lotto 5/35: 5 different numbers then the special number 1–12; Max 3D: one 3-digit number;
 *  Max 3D+/Pro: two; Bingo18: all 6 official bet types (1 số, 2 số trùng, 3 số trùng, 3 số bất kỳ, cộng tổng, Lớn/Hòa/Nhỏ). */
export function parsePick(g: GameCode, text: string): Pick | null {
  if (g === 'bingo18') return parseBingoPick(text);
  const t = text.match(/\d+/g) ?? [];
  const v = t.map(Number); // labels such as "ĐB" are ignored
  const uniq = (a: number[]) => new Set(a).size === a.length;
  const inR = (a: number[], lo: number, hi: number) =>
    a.every((x) => Number.isInteger(x) && x >= lo && x <= hi);
  const asc = (a: number[]) => a.slice().sort((x, y) => x - y);
  const d3 = t.every((x) => /^\d{3}$/.test(x));
  if (g === 'power655' || g === 'mega645')
    return v.length === 6 && uniq(v) && inR(v, 1, g === 'power655' ? 55 : 45)
      ? { nums: asc(v) }
      : null;
  if (g === 'lotto535')
    return v.length === 6 &&
      uniq(v.slice(0, 5)) &&
      inR(v.slice(0, 5), 1, 35) &&
      inR([v[5]], 1, 12)
      ? { nums: asc(v.slice(0, 5)), special: v[5] }
      : null;
  if (g === 'max3d') return t.length === 1 && d3 ? { num: t[0] } : null;
  return t.length === 2 && d3 ? { a: t[0], b: t[1] } : null;
}
/** Detect a Vietlott game name or 9969/MoMo SMS command code (e.g. "Power 6/55", "655 K1 S", "3DC K1 S", "3DP K1 S", "BINGO18 S"), or null. */
export function parseSmsGame(text: string): GameCode | null {
  if (/max\s*3d\s*pro\b|\b(?:m3dpro|3dp)\b/i.test(text)) return 'max3dpro';
  if (/max\s*3d\s*(?:\+|plus\b|c[ộo]ng\b)|\bm3d\+|\b(?:m3dc|3dc)\b/i.test(text))
    return 'max3dplus';
  if (/max\s*3d\b|\b(?:m3d|3d)(?=\s+(?:k\d+\b|s\b))/i.test(text))
    return 'max3d';
  if (
    /power\s*(?:6\s*[/\\-]?\s*55)?\b|\b6\s*\/\s*55\b|\b(?:p655|655)(?=\s+(?:k\d+\b|s\b|stc\b|[a-f]\b))/i.test(
      text,
    )
  )
    return 'power655';
  if (
    /mega\s*(?:6\s*[/\\-]?\s*45)?\b|\b6\s*\/\s*45\b|\b(?:m645|645)(?=\s+(?:k\d+\b|s\b|stc\b|[a-f]\b))/i.test(
      text,
    )
  )
    return 'mega645';
  if (
    /lotto\s*(?:5\s*[/\\-]?\s*35)?\b|\b5\s*\/\s*35\b|\b(?:l535|535)(?=\s+(?:k\d+\b|s\b|stc\b|[a-f]\b))/i.test(
      text,
    )
  )
    return 'lotto535';
  if (/bingo\s*18?\b|\bb18(?=\s+(?:k\d+\b|s\b|\d))/i.test(text))
    return 'bingo18';
  return null;
}
/** Extract a draw id from a pasted Vietlott SMS or ticket text (e.g. "Ky #01421", "Kỳ 1421", "#01421"), or null. */
export function parseSmsDrawId(text: string): number | null {
  const m = text.match(/(?:k[ỳy]\s*(?:quay\s*)?#?\s*|#)(\d{3,6})\b/i);
  return m ? Number(m[1]) : null;
}

/** Extract a multi-draw range (1–6 consecutive draws) from a pasted SMS/OCR text, e.g. "Kỳ #01340 - #01345", "Số kỳ: 3", or "655 K3 S ...". */
export function parseSmsDrawRange(
  text: string,
): { startId: number; endId?: number; count: number } | null {
  if (!text.trim()) return null;
  // Require explicit "kỳ"/"từ kỳ" keyword or "#" prefix on the start number so dates like "12-11-2026" do not match.
  const rangeMatch = text.match(
    /(?:(?:từ\s*)?k[ỳy]\s*(?:quay\s*)?#?\s*0*(\d{3,6})|#0*(\d{3,6}))\s*(?:[-–—~]|đến|den|to)\s*(?:k[ỳy]\s*(?:quay\s*)?)?#?\s*0*(\d{3,6})\b/i,
  );
  if (rangeMatch) {
    const startId = Number(rangeMatch[1] ?? rangeMatch[2]);
    const endId = Number(rangeMatch[3]);
    if (
      Number.isInteger(startId) &&
      Number.isInteger(endId) &&
      endId > startId &&
      endId - startId < 20
    ) {
      return {
        startId,
        endId,
        count: Math.min(6, endId - startId + 1),
      };
    }
  }
  const countMatch =
    text.match(
      /(?:số\s*k[ỳy]|so\s*ky|nhiều\s*k[ỳy]|liên\s*tiếp|lien\s*tiep)\s*[:=]?\s*([2-6])\b/i,
    ) ?? text.match(/\b(?:p?655|m?645|l?535|3dp?|3dc|m3d|b18)\s+K([2-6])\b/i);
  if (countMatch) {
    const count = Number(countMatch[1]);
    const startId = parseSmsDrawId(text) ?? 0;
    return { startId, count: Math.max(2, Math.min(6, count)) };
  }
  return null;
}
/** Extract ticket stake in VND (multiple of 10.000 đ, e.g. "20.000đ", "50,000d", "20000d", or 9969/MoMo "T 10000") from a pasted Vietlott SMS, or null. */
export function parseSmsStake(text: string): number | null {
  const vals: number[] = [];
  for (const m of text.matchAll(
    /\b(\d{1,3}(?:[.,]\d{3})+)\s*(?:vnđ|vnd|đ|d)(?![\p{L}\p{N}])|\b(\d{5,7})\s*(?:vnđ|vnd|đ|d)(?![\p{L}\p{N}])|\bT\s*(\d{5,7})\b/giu,
  )) {
    const raw = (m[1] ?? m[2] ?? m[3]).replace(/[.,]/g, '');
    const n = Number(raw);
    if (
      Number.isInteger(n) &&
      n >= 10_000 &&
      n <= 5_000_000 &&
      n % 10_000 === 0
    ) {
      vals.push(n);
    }
  }
  return vals.length > 0 ? vals[0] : null;
}
/** Extract draw date ('YYYY-MM-DD') and optional Lotto 5/35 session (0 = 13:00, 1 = 21:00) from a pasted SMS, or null. */
export function parseSmsDate(
  text: string,
): { date: string; ti?: number } | null {
  const m = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (!m) return null;
  const d = Number(m[1]),
    mo = Number(m[2]),
    y = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d
  )
    return null;
  const tiMatch = text.match(/\b(13|21)\s*(?:h|giờ|:00)(?![\p{L}\p{N}])/iu);
  const ti = tiMatch ? (tiMatch[1] === '13' ? 0 : 1) : undefined;
  return { date: `${y}-${pad(mo)}-${pad(d)}`, ...(ti != null ? { ti } : {}) };
}
/** Build the official 9969 direct SMS command body for a Vietlott ticket (for Hạn mức dự thưởng / default Vietlott SMS payment).
 *  Returns '' if a custom bet type (e.g. Bingo18 table bets other than D01–D06) has no verified plain-text 9969 code. */
export function buildSms9969Body(
  game: GameCode,
  pick: Pick,
  stake = 10000,
): string {
  if (toSystemPick(game, pick)) return '';
  const amount = Math.max(10_000, Math.round(stake / 10_000) * 10_000);
  if (game === 'power655' && 'nums' in pick) {
    return `655 K1 S ${pick.nums.map(pad).join(' ')}`;
  }
  if (game === 'mega645' && 'nums' in pick) {
    return `645 K1 S ${pick.nums.map(pad).join(' ')}`;
  }
  if (game === 'lotto535' && 'nums' in pick) {
    return `535 K1 S ${pick.nums.map(pad).join(' ')}${pick.special != null ? `-${pad(pick.special)}` : ''}`;
  }
  if (game === 'max3d' && 'num' in pick) {
    return `3D K1 S ${pick.num} T ${amount}`;
  }
  if (game === 'max3dplus' && 'a' in pick) {
    return `3DC K1 S ${pick.a} ${pick.b} T ${amount}`;
  }
  if (game === 'max3dpro' && 'a' in pick) {
    return `3DP K1 S ${pick.a} ${pick.b} T ${amount}`;
  }
  if (game === 'bingo18' && 'bet' in pick) {
    if (pick.bet.type !== 'one') return '';
    return `BINGO18 S D${pad(pick.bet.num)} T ${amount}`;
  }
  return '';
}
/** Build a cross-platform `sms:9969` URI (`&body=` on Apple iOS/iPadOS where `?body=` drops the draft text; `?body=` on Android/RFC 5724). */
export function buildSms9969Href(
  game: GameCode,
  pick: Pick,
  stake = 10000,
  userAgent?: string,
): string {
  const body = buildSms9969Body(game, pick, stake);
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const isAppleMobile =
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) &&
      typeof navigator !== 'undefined' &&
      navigator.maxTouchPoints > 1);
  const sep = isAppleMobile ? '&' : '?';
  return `sms:9969${sep}body=${encodeURIComponent(body)}`;
}
export type DrawQueryResult = {
  draw_id: number;
  draw_at: string;
  draw_date?: string;
  numbers: (number | string)[];
  prizes?: { tier: string; winners?: number; value?: number }[] | null;
  status?: string;
} | null;

export function resolveDrawResult(
  gameName: string,
  targetId: number,
  data: DrawQueryResult,
):
  | {
      ok: true;
      draw: {
        draw_id: number;
        draw_at: string;
        draw_date?: string;
        numbers: (number | string)[];
        prizes?: { tier: string; winners?: number; value?: number }[] | null;
      };
    }
  | { ok: false; err: string } {
  if (!data) {
    return {
      ok: false,
      err: `Không tìm thấy kỳ quay #${targetId} của ${gameName}.`,
    };
  }
  if (data.status === 'conflict') {
    return {
      ok: false,
      err: `Kỳ quay #${targetId} đang có mâu thuẫn kết quả giữa các nguồn.`,
    };
  }
  return {
    ok: true,
    draw: {
      draw_id: data.draw_id,
      draw_at: data.draw_at,
      ...(data.draw_date !== undefined ? { draw_date: data.draw_date } : {}),
      numbers: data.numbers,
      ...(data.prizes !== undefined ? { prizes: data.prizes } : {}),
    },
  };
}

export type TargetDrawResolution<T> =
  | { source: 'cache'; draw: T }
  | { source: 'fetch'; drawId: number }
  | { source: 'none'; err: string };

export function resolveTargetDraw<T extends { draw_id: number }>(
  parsedDrawId: number | null,
  selectedDrawId: number | null,
  cachedDraws: T[],
): TargetDrawResolution<T> {
  if (parsedDrawId != null) {
    const cached = cachedDraws.find((d) => d.draw_id === parsedDrawId);
    if (cached) return { source: 'cache', draw: cached };
    return { source: 'fetch', drawId: parsedDrawId };
  }
  const selected = cachedDraws.find((d) => d.draw_id === selectedDrawId);
  if (selected) return { source: 'cache', draw: selected };
  return { source: 'none', err: 'Không tìm thấy kỳ quay để dò số.' };
}
const SMS_NOISE_LINE_RE =
  /^\s*\[?qc\]?(?![\p{L}\p{N}])|quảng\s*cáo|quang\s*cao|khuyến\s*m[ãa]i|khuyen\s*mai|tổng\s*đài|tong\s*dai|\bcskh\b|hotline|liên\s*hệ|lien\s*he|chúc\s*quý\s*khách|chuc\s*quy\s*khach|cảm\s*ơn\s*quý\s*khách|cam\s*on\s*quy\s*khach|trân\s*trọng|tran\s*trong|\b(?:1800|1900)\s*\d{4,6}\b/iu;

/** Strip carrier ad headers ([QC]...) and hotline/courtesy footers from multi-line pasted Vietlott SMS text. */
export function stripSmsCarrierNoise(text: string): string {
  if (!/[\r\n]/.test(text)) return text;
  const lines = text.split(/[\r\n]+/);
  const kept = lines.filter((ln) => {
    const trimmed = ln.trim();
    if (!trimmed) return false;
    if (/^\s*(?:[A-F]\s*[:.-]\s*|S\s+(?=\d|d0?[1-6]\b))/iu.test(trimmed)) {
      return true;
    }
    if (parseSmsGame(trimmed) !== null || parseSmsDrawId(trimmed) !== null) {
      return true;
    }
    return !SMS_NOISE_LINE_RE.test(trimmed);
  });
  return kept.length > 0 && kept.length < lines.length ? kept.join('\n') : text;
}

/** One or more ticket lines (A–F or S segments from a pasted Vietlott/MoMo/9969 SMS, or separated by ; / | / newline), or null when malformed. */
export function parsePicks(g: GameCode, text: string): Pick[] | null {
  const single = parsePick(g, text);
  if (single) return [single];
  const effectiveText =
    /[\r\n]/.test(text) &&
    (parseSmsGame(text) !== null || parseSmsDrawId(text) !== null)
      ? stripSmsCarrierNoise(text)
      : text;
  const cleaned = effectiveText
    .replace(
      /\b(?:power\s*6\s*[/\\-]?\s*55|mega\s*6\s*[/\\-]?\s*45|lotto\s*5\s*[/\\-]?\s*35|max\s*3d\s*(?:pro|\+|plus|c[ộo]ng)?|bingo\s*18?)\b/giu,
      ' ',
    )
    .replace(
      /\b(?:momo|vnpay|viettelpay|vtp|zalopay|zlp|vnpt|mobifone|vinaphone)\b/gi,
      ' ',
    )
    .replace(/\bm3d\+/gi, ' ')
    .replace(
      /\b(?:m3dpro|3dp|m3dc|3dc|m3d|3d|p655|655|m645|645|l535|535|b18)(?=\s+(?:k\d+\b|s\b|stc\b|[a-f]\b))/gi,
      ' ',
    )
    .replace(/\bk\d{1,6}\b/gi, ' ')
    .replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, ' ')
    .replace(/\bng[àa]y\s+\d{1,2}[/-]\d{1,2}\b/giu, ' ')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
    .replace(/(?:k[ỳy]\s*(?:quay\s*)?#?\s*|#)\d{3,6}\b/gi, ' ')
    .replace(/\bT\s*\d{5,7}(?:\s+[A-Za-z0-9]{4,16})?\b/gi, ' ')
    .replace(
      /\b\d{1,3}(?:[.,]\d{3})+\s*(?:vnđ|vnd|đ|d)?(?![\p{L}\p{N}])|\b\d{4,7}\s*(?:vnđ|vnd|đ|d)(?![\p{L}\p{N}])/giu,
      ' ',
    )
    .replace(/\bM[A-Za-z0-9]{5}\b/g, ' ')
    .replace(
      /(?<![\p{L}\p{N}])(?!d0?[1-6]\b)(?=[A-Za-z0-9]*[A-Za-z])(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{4,16}(?![\p{L}\p{N}])/giu,
      ' ',
    );
  const singleCleaned = parsePick(g, cleaned);
  if (singleCleaned) return [singleCleaned];
  const sMatches = [
    ...cleaned.matchAll(/(?<![\p{L}\p{N}])S\s+(?=\d|d0?[1-6]\b)/giu),
  ];
  if (sMatches.length >= 1) {
    const sParts = sMatches
      .map((m, i) =>
        cleaned
          .slice(
            (m.index ?? 0) + m[0].length,
            sMatches[i + 1]?.index ?? cleaned.length,
          )
          .trim(),
      )
      .filter(Boolean);
    const sOut: Pick[] = [];
    let allValid = sParts.length > 0;
    for (const p of sParts) {
      const pick = parsePick(g, p);
      if (!pick) {
        allValid = false;
        break;
      }
      sOut.push(pick);
    }
    if (allValid) return sOut;
  }
  const lineRe =
    /(?<![A-Za-zĐđ])[A-F]\s*[:.-]\s*(?=\d|nh[ỏo]|h[òo]a|hoà|l[ớo]n|t[àa]i|x[ỉi]u|t[ổo]ng|c[ộo]ng|b[ộo]|ba\s|xxx|\*\*\*|d0?[1-6]\b)/gi;
  const matches = [...cleaned.matchAll(lineRe)];
  const parts =
    matches.length >= 1
      ? matches.map((m, i) =>
          cleaned.slice(
            (m.index ?? 0) + m[0].length,
            matches[i + 1]?.index ?? cleaned.length,
          ),
        )
      : cleaned
          .split(/[\r\n;|]+/)
          .map((s) =>
            s
              .replace(/^\s*(?:[A-F](?:\s*[:.-]\s*|\s+(?=\d))|S\s+)/i, '')
              .trim(),
          )
          .filter(Boolean);
  if (!parts.length) return null;
  const out: Pick[] = [];
  for (const p of parts) {
    const pick = parsePick(g, p);
    if (!pick) return null;
    out.push(pick);
  }
  return out;
}

/** Parse either a standard single pick OR a Vé Bao system pick for a game. */
export function parseAnyPick(
  g: GameCode,
  text: string,
):
  | { pick: Pick; stake: number; system: SystemPick | null }
  | { err: string }
  | null {
  const single = parsePick(g, text);
  if (single) return { pick: single, stake: GAMES[g].stake, system: null };
  if (isSystemBetGame(g)) {
    const sys = parseSystemPick(g, text);
    if (sys?.ok) {
      return {
        pick: systemPickToPick(sys.pick),
        stake: systemBetMeta(sys.pick).stake,
        system: sys.pick,
      };
    }
    if (sys && !sys.ok) return { err: sys.reason };
  }
  return null;
}

export function isSystemBetGame(g: GameCode): g is SystemGame {
  return g === 'power655' || g === 'mega645' || g === 'lotto535';
}

/** Consistent selector label across UI dropdowns and chips so Max 3D+ is always discoverable under Max 3D. */
export function uiGameOptionLabel(g: GameCode): string {
  return g === 'max3d' ? 'Max 3D, 3D+' : GAMES[g].name;
}

/** Expected VND ticket price for an active Vé Bao mode, even before the user finishes tapping all balls. */
export function expectedBaoStake(
  g: GameCode,
  baoMode: 'single' | 'db' | number,
  specialCount = 1,
): number | null {
  if (baoMode === 'single' || !isSystemBetGame(g)) return null;
  if (g === 'lotto535') {
    const sp = Math.max(baoMode === 'db' ? 2 : 1, specialCount);
    const mainCount = baoMode === 'db' ? 5 : baoMode;
    if (mainCount < 5 || mainCount > LOTTO535_MAIN_MAX) return null;
    return nCr(mainCount, 5) * sp * 10_000;
  }
  if (typeof baoMode !== 'number') return null;
  if (baoMode === 5) {
    const rem = (g === 'power655' ? 55 : 45) - 5;
    return rem * 10_000;
  }
  if (!(SYSTEM_SIZES_6 as readonly number[]).includes(baoMode)) return null;
  return nCr(baoMode, 6) * 10_000;
}

/** Plain-Vietnamese explanation of how the chosen Vé đơn / Vé Bao mode works and why it costs that amount. */
export function describeBaoMode(
  g: GameCode,
  baoMode: 'single' | 'db' | number,
  specialCount = 1,
): string {
  if (!isSystemBetGame(g)) return '';
  if (baoMode === 'single') {
    return g === 'lotto535'
      ? 'Vé đơn chọn 5 số chính và 1 số đặc biệt, giá 10.000 đ. Chọn Bao ĐB hoặc Bao 6 đến Bao 15 nếu muốn ghép nhiều bộ số.'
      : 'Vé đơn chọn đủ 6 số, giá 10.000 đ. Chọn Bao 5 hoặc Bao 7 đến Bao 18 nếu muốn ghép nhiều bộ số.';
  }
  if (g === 'lotto535') {
    if (baoMode === 'db') {
      const sp = Math.max(2, specialCount);
      return `Bao ĐB giữ 5 số chính, ghép với từng số đặc biệt bạn chọn thành 1 bộ vé 10.000 đ, chọn ${sp} số ĐB là ${fmtMoney(sp * 10_000)}.`;
    }
    const baseCombs = nCr(baoMode, 5);
    const sp = Math.max(1, specialCount);
    const totalCombs = baseCombs * sp;
    return sp > 1
      ? `Bao ${baoMode} chọn ${baoMode} số chính ghép thành ${baseCombs.toLocaleString('vi-VN')} bộ 5 số, nhân ${sp} số ĐB thành ${totalCombs.toLocaleString('vi-VN')} bộ vé đơn, tổng giá vé ${fmtMoney(totalCombs * 10_000)}.`
      : `Bao ${baoMode} chọn ${baoMode} số chính ghép thành ${baseCombs.toLocaleString('vi-VN')} bộ vé đơn 10.000 đ, tổng giá vé ${fmtMoney(totalCombs * 10_000)}, nhân thêm nếu chọn nhiều số ĐB.`;
  }
  if (typeof baoMode !== 'number') return '';
  if (baoMode === 5) {
    const rem = (g === 'power655' ? 55 : 45) - 5;
    return `Bao 5 giữ cố định 5 số bạn chọn, ghép lần lượt với ${rem} số còn lại trong lồng cầu thành ${rem} bộ vé đơn, tổng giá vé ${fmtMoney(rem * 10_000)}.`;
  }
  const combs = nCr(baoMode, 6);
  return `Bao ${baoMode} chọn ${baoMode} số ghép đủ mọi tổ hợp 6 số thành ${combs.toLocaleString('vi-VN')} bộ vé đơn, tổng giá vé ${fmtMoney(combs * 10_000)}.`;
}

function stripSmsMetadataForSystem(raw: string): string {
  return stripSmsCarrierNoise(raw)
    .replace(
      /\b(?:power\s*6\s*[/\\-]?\s*55|mega\s*6\s*[/\\-]?\s*45|lotto\s*5\s*[/\\-]?\s*35)\b/giu,
      ' ',
    )
    .replace(
      /\b(?:momo|vnpay|viettelpay|vtp|zalopay|zlp|vnpt|mobifone|vinaphone)\b/gi,
      ' ',
    )
    .replace(
      /\b(?:p655|655|m645|645|l535|535)(?=\s+(?:k\d+\b|s\b|b\d+\b|bao\b|stc\b|[a-f]\b))/gi,
      ' ',
    )
    .replace(/\bk\d{1,6}\b/gi, ' ')
    .replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, ' ')
    .replace(/\bng[àa]y\s+\d{1,2}[/-]\d{1,2}\b/giu, ' ')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
    .replace(/(?:k[ỳy]\s*(?:quay\s*)?#?\s*|#)\d{3,6}\b/gi, ' ')
    .replace(/\bT\s*\d{5,7}(?:\s+[A-Za-z0-9]{4,16})?\b/gi, ' ')
    .replace(
      /\b\d{1,3}(?:[.,]\d{3})+\s*(?:vnđ|vnd|đ|d)?(?![\p{L}\p{N}])|\b\d{4,7}\s*(?:vnđ|vnd|đ|d)(?![\p{L}\p{N}])/giu,
      ' ',
    )
    .replace(/\bM[A-Za-z0-9]{5}\b/g, ' ')
    .replace(
      /\bbao\s*(?:5|6|7|8|9|10|11|12|13|14|15|18|đb|db)\b\s*[:.-]?/giu,
      ' ',
    )
    .replace(/\bb(5|6|7|8|9|10|11|12|13|14|15|18)\b/gi, ' ')
    .replace(/\bA\s*[:.-]\s*/i, ' ')
    .trim();
}

/** Parses a Vé Bao system ticket input (Power/Mega Bao 5, Bao 7–15, Bao 18; Lotto 5/35 Bao 6–15 or Bao ĐB).
 *  Returns null if the input looks like a standard 1-line or multi-line ticket rather than Vé Bao. */
export function parseSystemPick(
  g: GameCode,
  text: string,
): { ok: true; pick: SystemPick } | { ok: false; reason: string } | null {
  if (!isSystemBetGame(g) || !text.trim()) return null;
  if (/[;|]/.test(text.trim())) return null;
  if (/[\r\n]/.test(text.trim())) {
    const hasBaoOrSms =
      /\bbao\b|\bb(?:5|6|7|8|9|10|11|12|13|14|15|18)\b/iu.test(text) ||
      parseSmsGame(text) !== null ||
      parseSmsDrawId(text) !== null;
    if (!hasBaoOrSms || parsePicks(g, text) !== null) return null;
  }
  const sMatches = [
    ...text.matchAll(/(?<![\p{L}\p{N}])S\s+(?=\d|d0?[1-6]\b)/giu),
  ];
  if (sMatches.length > 1) return null;
  const lineLabels = text.match(/(?<![A-Za-zĐđ])[A-F]\s*[:.-]\s*/gi) ?? [];
  if (lineLabels.length > 1) return null;

  const cleaned = stripSmsMetadataForSystem(text);
  const uniq = (a: number[]) => new Set(a).size === a.length;
  const inR = (a: number[], lo: number, hi: number) =>
    a.every((x) => Number.isInteger(x) && x >= lo && x <= hi);
  const asc = (a: number[]) => a.slice().sort((x, y) => x - y);

  if (g === 'power655' || g === 'mega645') {
    const max = g === 'power655' ? 55 : 45;
    const nums = (cleaned.match(/\d+/g) ?? []).map(Number);
    if (nums.length < 5 || nums.length === 6) return null;
    if (!uniq(nums)) {
      return {
        ok: false,
        reason: 'Các số trong vé Bao không được trùng nhau.',
      };
    }
    if (!inR(nums, 1, max)) {
      return {
        ok: false,
        reason: `${GAMES[g].name} chỉ nhận số từ 01 đến ${max}.`,
      };
    }
    if (!(SYSTEM_SIZES_6 as readonly number[]).includes(nums.length)) {
      return {
        ok: false,
        reason:
          'Vietlott chỉ phát hành Bao 5, Bao 7–15 và Bao 18 (không có Bao 16, 17 hoặc >18 số).',
      };
    }
    return {
      ok: true,
      pick: { game: g, bao: nums.length, nums: asc(nums) },
    };
  }

  // lotto535
  const hasDbSep = /(?:đb|db|\/)/i.test(cleaned);
  if (hasDbSep) {
    const parts = cleaned.split(/\s*(?:đb|db|\/)\s*/i);
    if (parts.length > 2) {
      return {
        ok: false,
        reason:
          'Chỉ dùng một ký hiệu “ĐB” (hoặc “/”) giữa nhóm số chính và số đặc biệt.',
      };
    }
    const mainNums = (parts[0].match(/\d+/g) ?? []).map(Number);
    const spNums = ((parts[1] ?? '').match(/\d+/g) ?? []).map(Number);
    if (mainNums.length === 5 && spNums.length === 1) return null;
    if (!uniq(mainNums) || !uniq(spNums)) {
      return {
        ok: false,
        reason: 'Các số chính hoặc số đặc biệt không được trùng nhau.',
      };
    }
    if (
      mainNums.length < 5 ||
      mainNums.length > LOTTO535_MAIN_MAX ||
      !inR(mainNums, 1, 35) ||
      spNums.length < 1 ||
      spNums.length > 12 ||
      !inR(spNums, 1, 12)
    ) {
      return {
        ok: false,
        reason:
          'Vé Bao Lotto 5/35 cần 5–15 số chính (01–35) và 1–12 số ĐB (01–12), ngăn cách bởi chữ “ĐB”.',
      };
    }
    return {
      ok: true,
      pick: { game: 'lotto535', nums: asc(mainNums), specials: asc(spNums) },
    };
  }

  const nums = (cleaned.match(/\d+/g) ?? []).map(Number);
  if (nums.length <= 6) return null;
  if (nums.length > LOTTO535_MAIN_MAX + 1) {
    return {
      ok: false,
      reason: `Lotto 5/35 chỉ hỗ trợ tối đa Bao ${LOTTO535_MAIN_MAX} số chính + số ĐB.`,
    };
  }
  const mainNums = nums.slice(0, -1);
  const spNum = nums[nums.length - 1];
  if (!uniq(mainNums) || !inR(mainNums, 1, 35) || !inR([spNum], 1, 12)) {
    return {
      ok: false,
      reason:
        'Vé Bao Lotto 5/35 cần 6–15 số chính khác nhau (01–35) rồi 1 số ĐB (01–12), hoặc viết dạng “… ĐB 01 05”.',
    };
  }
  return {
    ok: true,
    pick: { game: 'lotto535', nums: asc(mainNums), specials: [spNum] },
  };
}

function firstDuplicate(nums: number[]): number | undefined {
  const seen = new Set<number>();
  for (const n of nums) {
    if (seen.has(n)) return n;
    seen.add(n);
  }
  return undefined;
}

function diagnoseSegmentError(g: GameCode, seg: string): string {
  if (g === 'bingo18') {
    return 'Bingo18 chưa đúng cú pháp. Nhập 1 số (01–06), Lớn/Hòa/Nhỏ, Tổng 03–18, Trùng (11/111) hoặc 3 số bất kỳ (123).';
  }
  const body = seg.replace(/^\s*[A-F]\s*[:.-]\s*/i, '');
  const rawTokens = body.match(/\d+/g) ?? [];
  if (rawTokens.length === 0) {
    return `Chưa thấy chữ số hợp lệ cho ${GAMES[g].name}. ${PICK_HINT[g]}`;
  }
  if (g === 'max3d' || g === 'max3dplus' || g === 'max3dpro') {
    const need = g === 'max3d' ? 1 : 2;
    const badTok = rawTokens.find((x) => !/^\d{3}$/.test(x));
    if (badTok !== undefined) {
      return `Số “${badTok}” phải có đúng 3 chữ số (000–999) cho ${GAMES[g].name}.`;
    }
    if (rawTokens.length < need) {
      return `${GAMES[g].name} cần ${need} bộ 3 chữ số (đang có ${rawTokens.length}).`;
    }
    if (rawTokens.length > need) {
      return `${GAMES[g].name} mỗi dãy chỉ gồm ${need} bộ 3 chữ số (đang có ${rawTokens.length} — dùng “;” để tách nhiều dãy).`;
    }
    return PICK_HINT[g];
  }
  const nums = rawTokens.map(Number);
  if (g === 'lotto535') {
    const mainSlice = nums.slice(0, Math.min(nums.length, 5));
    const badMain = mainSlice.find(
      (n) => !Number.isInteger(n) || n < 1 || n > 35,
    );
    if (badMain !== undefined) {
      return `Số chính “${pad(badMain)}” ngoài khoảng 01–35 của Lotto 5/35.`;
    }
    const dup = firstDuplicate(mainSlice);
    if (dup !== undefined) {
      return `Số chính ${pad(dup)} bị trùng — 5 số chính Lotto 5/35 phải khác nhau.`;
    }
    if (nums.length < 6) {
      return `Lotto 5/35 cần 5 số chính (01–35) và 1 số ĐB (01–12), đang có ${nums.length}/6 số.`;
    }
    if (nums[5] < 1 || nums[5] > 12) {
      return `Số đặc biệt “${pad(nums[5])}” ngoài khoảng 01–12 của Lotto 5/35.`;
    }
    if (nums.length > 6) {
      return `Lotto 5/35 đang có ${nums.length} số (chuẩn là 5 số chính + 1 số ĐB — dùng “;” để tách nhiều dãy hoặc thêm “ĐB” cho vé Bao).`;
    }
    return PICK_HINT[g];
  }
  const max = g === 'power655' ? 55 : 45;
  const bad = nums.find((n) => !Number.isInteger(n) || n < 1 || n > max);
  if (bad !== undefined) {
    return `Số “${pad(bad)}” ngoài khoảng 01–${max} của ${GAMES[g].name}.`;
  }
  const dup = firstDuplicate(nums);
  if (dup !== undefined) {
    return `Số ${pad(dup)} bị trùng — mỗi số trong một dãy phải khác nhau.`;
  }
  if (nums.length < 6) {
    return `${GAMES[g].name} cần 6 số (01–${max}), mới có ${nums.length}/6 số (thiếu ${6 - nums.length}).`;
  }
  if (nums.length > 6) {
    return `${GAMES[g].name} đang có ${nums.length} số (mỗi dãy chuẩn gồm 6 số — dùng “;” để tách nhiều dãy hoặc kiểm tra vé Bao).`;
  }
  return PICK_HINT[g];
}

/** Return an actionable Vietnamese diagnostic explaining why raw pick text is invalid for a game. */
export function diagnosePickError(g: GameCode, rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return 'Chưa có số nào — hãy nhập hoặc chọn trên bảng số.';
  const cleaned = stripSmsCarrierNoise(trimmed);
  const parts = cleaned
    .split(/[\r\n;|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length > 1) {
    for (let i = 0; i < parts.length; i++) {
      const seg = parts[i].replace(/^\s*[A-F]\s*[:.-]\s*/i, '').trim();
      if (!parsePick(g, seg)) {
        return `Dãy ${i + 1}: ${diagnoseSegmentError(g, parts[i])}`;
      }
    }
  }
  return diagnoseSegmentError(g, parts[0] ?? trimmed);
}
export const PICK_HINT: Record<GameCode, string> = {
  power655: '6 số từ 01 đến 55, ví dụ 05 14 27 28 33 36',
  mega645: '6 số từ 01 đến 45, ví dụ 03 11 19 27 38 44',
  lotto535: '5 số từ 01 đến 35 rồi số đặc biệt 01–12, ví dụ 03 21 27 29 30 08',
  max3d: 'một số 3 chữ số, ví dụ 516',
  max3dplus: 'hai số 3 chữ số, ví dụ 156 036',
  max3dpro: 'hai số 3 chữ số, ví dụ 156 036',
  bingo18:
    '1–6 (1 số), 44 (2 số trùng), 444 (3 số trùng), 3 số bất kỳ, Tổng 3–18, hoặc Nhỏ/Hòa/Lớn',
};
/** Compact specification placed next to input labels so mobile placeholders stay short and unclipped. */
export const PICK_SPEC: Record<GameCode, string> = {
  power655: '6 số từ 01 đến 55',
  mega645: '6 số từ 01 đến 45',
  lotto535: '5 số 01–35 + ĐB 01–12',
  max3d: '1 số 3 chữ số',
  max3dplus: '2 số 3 chữ số',
  max3dpro: '2 số 3 chữ số',
  bingo18: '1–6, 44, 444, Tổng hoặc Lớn/Hòa/Nhỏ',
};
/** Short example placeholders that fit cleanly on 360px–375px phone inputs without mid-character truncation. */
export const PICK_PLACEHOLDER: Record<GameCode, string> = {
  power655: 'VD: 05 14 27 28 33 36',
  mega645: 'VD: 03 11 19 27 38 44',
  lotto535: 'VD: 03 21 27 29 30 08',
  max3d: 'VD: 516',
  max3dplus: 'VD: 156 036',
  max3dpro: 'VD: 156 036',
  bingo18: 'VD: 6, 44, Tổng 10 hoặc Lớn',
};
export const MANUAL_SOURCES = [
  'official:vietlott.vn',
  'official:vietlott-sms',
  'manual',
  'press',
] as const;

/** Scheduled draws already drawn with no usable result, newest first (non-Bingo games). */
export function missingDraws(
  g: Exclude<DataGame, 'bingo18'>,
  last: LastDraw | undefined,
  now: number,
) {
  if (!last) return [];
  const lastAt = slotOf(
    g,
    last.draw_date,
    slotIndexOfDraw(g, last.draw_id),
  ).drawAt;
  let id = last.draw_id;
  return slotsBetween(g, last.draw_date, vnDate(now))
    .filter((s) => s.drawAt > lastAt && s.drawAt <= now)
    .map((s) => ({ ...s, expectedId: ++id }))
    .reverse();
}

/** All historical draws of a game in descending draw_id order, fetched via bounded parallel pagination. Bingo18 is capped at 5,000 draws. */
export async function fetchHistoricalDraws(
  g: DataGame,
  client: { from: typeof supabase.from } = supabase,
): Promise<BtDraw[]> {
  type RawDrawRow = {
    draw_id: number;
    draw_date: string;
    draw_at: number | string;
    numbers: (number | string)[];
    prizes?: BtDraw['prizes'];
  };
  const { data, count, error } = await client
    .from('vietlott_draws')
    .select('draw_id,draw_date,draw_at,numbers,prizes', { count: 'exact' })
    .eq('game', g)
    .neq('status', 'conflict')
    .order('draw_id', { ascending: false })
    .range(0, 999);
  if (error) throw new Error(error.message);

  const all: BtDraw[] = ((data ?? []) as RawDrawRow[]).map((d) => ({
    ...d,
    draw_at: typeof d.draw_at === 'number' ? d.draw_at : Date.parse(d.draw_at),
  }));

  if (count == null || count <= 1000 || (data?.length ?? 0) < 1000) {
    return g === 'bingo18' && all.length > 5000 ? all.slice(0, 5000) : all;
  }

  const targetLimit = g === 'bingo18' ? Math.min(count, 5000) : count;
  const promises = [];
  for (let from = 1000; from < targetLimit; from += 1000) {
    const to = Math.min(from + 999, targetLimit - 1);
    promises.push(
      client
        .from('vietlott_draws')
        .select('draw_id,draw_date,draw_at,numbers,prizes')
        .eq('game', g)
        .neq('status', 'conflict')
        .order('draw_id', { ascending: false })
        .range(from, to),
    );
  }

  const responses = await Promise.all(promises);
  for (const res of responses) {
    if (res.error) throw new Error(res.error.message);
    if (res.data) {
      all.push(
        ...(res.data as RawDrawRow[]).map((d) => ({
          ...d,
          draw_at:
            typeof d.draw_at === 'number' ? d.draw_at : Date.parse(d.draw_at),
        })),
      );
    }
  }

  return g === 'bingo18' && all.length > 5000 ? all.slice(0, 5000) : all;
}

// ---- settings / backup / calendar
/** Copy to the clipboard; older or embedded browsers: select a hidden field and copy. False when neither worked. */
export async function copyText(text: string) {
  if (
    await navigator.clipboard?.writeText(text).then(
      () => true,
      () => false,
    )
  )
    return true;
  const f = Object.assign(document.createElement('textarea'), { value: text });
  f.style.cssText = 'position:fixed;opacity:0';
  document.body.append(f);
  f.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    f.remove();
  }
}
/** What vietlott_calendar(token) returns: one player's plan settings and the newest crawl's jackpots. */
export type CalendarRow = {
  buy_time: string;
  reminder_min: number;
  pause_until: string | null;
  budget: number;
  plan: PlanSettings['plan'];
  fee_pct?: number;
  salt: string;
  avoid_popular: boolean;
  signal: Signal | null;
  run: {
    at: string;
    jackpots: Jackpots;
    market: Market | null;
    signal: Signal | null;
  } | null;
};
const icsEsc = (v: string) =>
  v.replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
/** The subscribed calendar (Thiết lập → "Lịch tự cập nhật"): one event per day of the next `days` with tickets in the
 *  plan, at the buying time with the player's alarm, listing every ticket (game, draw time, sale close, numbers) so the
 *  player can buy from the calendar alone. Days on a break are left out. Future draws are judged with the newest jackpots, like Lịch chơi; calendar apps re-read it every few hours. */
export function icsFeed(c: CalendarRow, now: number, days = 14): string {
  const from = vnDate(now),
    to = addDays(from, days - 1),
    buyTime = String(c.buy_time).slice(0, 5),
    [bh, bm] = buyTime.split(':').map(Number);
  const jk: Jackpots | null = c.run
    ? { ...c.run.jackpots, at: Date.parse(c.run.at), market: c.run.market }
    : null;
  const byDay = new Map<string, { g: GameCode; sl: Slot }[]>();
  for (const g of GAME_ORDER)
    for (const sl of plannedSlots(
      g,
      from,
      to,
      { budget: c.budget, buyTime, plan: c.plan, feePct: c.fee_pct ?? 0 },
      jk,
      c.fee_pct ?? 0,
    )) {
      if (sl.released || (c.pause_until && sl.date < c.pause_until)) continue;
      byDay.set(sl.date, [...(byDay.get(sl.date) ?? []), { g, sl }]);
    }
  const settings = {
    salt: c.salt,
    avoidPopular: c.avoid_popular,
    plan: c.plan,
  };
  const stamp = `${new Date(now).toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Vietlott Fortune//VI',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Vietlott Fortune',
    'X-WR-TIMEZONE:Asia/Ho_Chi_Minh',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H',
  ];
  for (const [date, d] of [...byDay].sort()) {
    d.sort(
      (a, b) =>
        a.sl.closeAt - b.sl.closeAt ||
        GAME_ORDER.indexOf(a.g) - GAME_ORDER.indexOf(b.g),
    );
    const total = d.length,
      split = d.some((x) => x.sl.split),
      games = [...new Set(d.map((x) => GAMES[x.g].name))].join(', ');
    const list = d
      .map(({ g, sl }) => {
        const p = pickFor(g, sl, settings, c.signal).pick;
        const splitNote =
          g === 'lotto535' && sl.ti === 1
            ? sl.split
              ? ' — lưu ý: chỉ đặt sau 13:05 khi kỳ 13:00 không ai trúng Độc đắc'
              : ' — lưu ý chọn đúng kỳ 21:00'
            : '';
        return `${GAMES[g].name}, kỳ ${fmtTime(sl.drawAt)} (mua trước ${fmtTime(sl.closeAt)}${splitNote}): ${'bet' in p ? bingoBetSpoken(p.bet) : pickText(p)}`;
      })
      .join('\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:vf-${date}@vietlott-fortune`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Asia/Ho_Chi_Minh:${date.replace(/-/g, '')}T${pad(bh)}${pad(bm)}00`,
      'DURATION:PT15M',
      `SUMMARY:${icsEsc(`Mua ${total} vé Vietlott: ${games}${split ? ' (Lotto chia giải)' : ''}`)}`,
      `DESCRIPTION:${icsEsc(`${list}\n\nMua xong, mở Vietlott Fortune bấm “Tôi đã mua” để ứng dụng dò kết quả. Vé có thể đổi nếu jackpot thay đổi: lịch cập nhật vài giờ một lần.`)}`,
      'URL:https://vietlott.cyberskill.world',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:Mua vé Vietlott',
      `TRIGGER:-PT${c.reminder_min || 0}M`,
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
export function download(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function csvCell(v: string | number | null | undefined): string {
  const raw = v == null ? '' : String(v);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Serialize ledger ticket rows to Excel-friendly UTF-8 BOM CSV with formula-injection protection. */
export function ticketsToCsv(
  rows: Extract<LedgerRow, { kind: 'ticket' }>[],
): string {
  const header = [
    'Ngày quay',
    'Giờ quay',
    'Trò chơi',
    'Mã kỳ',
    'Loại vé',
    'Bộ số',
    'Tiền vé (đ)',
    'Phí (đ)',
    'Tổng chi (đ)',
    'Trạng thái',
    'Giải thưởng',
    'Tiền nhận sau thuế (đ)',
    'Ghi chú',
  ].map(csvCell);
  const lines = [header.join(',')];
  for (const r of rows) {
    const vn = fmtVN(r.at);
    const sp = toSystemPick(r.t.game, r.t.pick);
    const ticketType = sp ? systemBetMeta(sp).label : r.t.method;
    const fee = r.t.fee ?? 0;
    const totalCost = r.t.stake + fee;
    const statusText =
      r.status === 'settled' || r.status === 'provisional'
        ? r.got > 0
          ? 'Trúng thưởng'
          : 'Không trúng'
        : r.status === 'conflict'
          ? 'Nguồn lệch'
          : r.status === 'unverified'
            ? 'Đang chờ đối chiếu'
            : 'Chờ quay';
    const prizeText =
      r.status === 'settled' || r.status === 'provisional' ? r.label : '';
    const cleanNote = (r.t.note ?? '')
      .replace(/^\[NHÓM[^\]]*\]\s*/iu, '')
      .trim();
    lines.push(
      [
        vn.slice(0, 10),
        vn.slice(11, 16),
        GAMES[r.t.game].name,
        r.t.draw_id != null ? fmtId(r.t.game, r.t.draw_id) : '',
        ticketType,
        pickText(r.t.pick),
        r.t.stake,
        fee,
        totalCost,
        statusText,
        prizeText,
        hasResult(r.status) ? r.got : '',
        cleanNote,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

/** Trigger client-side download of Sổ vé ticket rows as a UTF-8 BOM CSV spreadsheet. */
export function exportTicketsCsv(
  rows: Extract<LedgerRow, { kind: 'ticket' }>[],
  filename?: string,
) {
  const day = vnDate(Date.now());
  download(
    filename ?? `so-ve-vietlott-${day}.csv`,
    ticketsToCsv(rows),
    'text/csv;charset=utf-8',
  );
}

export type AppTarget = 'vietlottsms' | 'momo';

export interface AppHandoff {
  target: AppTarget;
  appName: string;
  scheme: string;
  deepLink: string;
  fallbackUrl: string;
  /** Whether `scheme` is a URL scheme the real app is known to register. An unverified scheme is never fired: iOS answers it
   *  with "address is invalid" and Android silently does nothing, which reads to the user as a dead button. */
  schemeVerified: boolean;
  /** App Store listing: when the app is installed, iOS shows an "Open" button there, so it doubles as a launcher. */
  iosStoreUrl: string;
  /** Android package for an `intent://` URL, whose `browser_fallback_url` Chrome follows itself when the app is missing. */
  androidPackage: string | null;
}

export const APP_HANDOFFS: Record<AppTarget, AppHandoff> = {
  vietlottsms: {
    target: 'vietlottsms',
    appName: 'Vietlott SMS',
    scheme: 'vietlottsms://',
    deepLink: 'vietlottsms://',
    fallbackUrl: 'https://vietlottsms.vn',
    schemeVerified: false,
    iosStoreUrl: 'https://apps.apple.com/vn/app/vietlott-sms/id1539882994',
    androidPackage: null, // distributed as an APK from vietlottsms.vn, not on Google Play
  },
  momo: {
    target: 'momo',
    appName: 'MoMo',
    scheme: 'momo://',
    deepLink: 'momo://',
    fallbackUrl: 'https://momo.vn',
    schemeVerified: true,
    iosStoreUrl: 'https://apps.apple.com/vn/app/id918751511',
    androidPackage: 'com.mservice.momotransfer',
  },
};

export function getAppHandoff(
  gameOrMomoOrOptions?:
    | GameCode
    | boolean
    | { game?: GameCode; momo?: boolean },
  momoOpt?: boolean,
): AppHandoff {
  let isMomo = false;
  if (typeof gameOrMomoOrOptions === 'boolean') {
    isMomo = gameOrMomoOrOptions;
  } else if (typeof gameOrMomoOrOptions === 'string') {
    isMomo = !!momoOpt;
  } else if (
    typeof gameOrMomoOrOptions === 'object' &&
    gameOrMomoOrOptions !== null
  ) {
    isMomo = !!gameOrMomoOrOptions.momo;
  }
  return isMomo ? APP_HANDOFFS.momo : APP_HANDOFFS.vietlottsms;
}

export type LaunchPlatform = 'ios' | 'android' | 'desktop';

export function launchPlatform(userAgent?: string): LaunchPlatform {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (
    /Macintosh/i.test(ua) &&
    typeof navigator !== 'undefined' &&
    navigator.maxTouchPoints > 1
  )
    return 'ios'; // iPadOS reports a desktop Mac user agent
  return 'desktop';
}

/** Pure: the URL to navigate to for opening `h` on `platform`, plus whether a timed fallback is needed (only a bare custom
 *  scheme on iOS can fail without the browser handling it). */
export function resolveAppLaunch(
  h: AppHandoff,
  platform: LaunchPlatform,
): { url: string; fallbackUrl: string | null } {
  if (platform === 'android') {
    if (!h.androidPackage) return { url: h.fallbackUrl, fallbackUrl: null };
    const scheme = h.scheme.replace(/:\/\/$/, '');
    return {
      url: `intent://#Intent;scheme=${scheme};package=${h.androidPackage};S.browser_fallback_url=${encodeURIComponent(h.fallbackUrl)};end`,
      // Chrome follows browser_fallback_url itself; in-app browsers (Zalo, Facebook) often ignore intent:// entirely,
      // so the timed same-window fallback still covers them
      fallbackUrl: h.fallbackUrl,
    };
  }
  if (platform === 'ios') {
    return h.schemeVerified
      ? { url: h.deepLink, fallbackUrl: h.iosStoreUrl }
      : { url: h.iosStoreUrl, fallbackUrl: null };
  }
  return { url: h.fallbackUrl, fallbackUrl: null };
}

/** Launches an application on mobile with a fallback that is not blocked as a popup. */
export function handleAppLaunch(
  e: { preventDefault?: () => void },
  deepLink: string,
  fallbackUrl: string,
) {
  e.preventDefault?.();
  if (typeof window === 'undefined') return;

  const platform = launchPlatform();
  if (platform === 'desktop') {
    window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
    return;
  }
  const h = Object.values(APP_HANDOFFS).find((x) => x.deepLink === deepLink);
  const plan = h
    ? resolveAppLaunch(h, platform)
    : { url: deepLink, fallbackUrl };

  let left = false;
  const onHide = () => {
    if (document.hidden) left = true;
  };
  const onBlur = () => {
    left = true;
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('blur', onBlur);
  const cleanup = () => {
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('blur', onBlur);
  };

  try {
    window.location.href = plan.url;
  } catch {
    // still inside the click, so this window.open is not treated as a popup
    cleanup();
    window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
    return;
  }

  const fb = plan.fallbackUrl;
  if (!fb) {
    setTimeout(cleanup, 2000);
    return;
  }
  // window.open from a timer is blocked as a popup, so the old fallback never showed; navigate the page instead.
  // 2.5s leaves time to tap Open on the iOS "Open in MoMo?" prompt before the store replaces the page.
  setTimeout(() => {
    cleanup();
    if (!left && !document.hidden) window.location.href = fb;
  }, 2500);
}

export interface HowToStepLink {
  target: AppTarget;
  label: string;
  scheme: string;
  deepLink: string;
  fallbackUrl: string;
}

export interface HowToStep {
  text: string;
  links?: HowToStepLink[];
}

export type LottoEveningPhase = 'before_13h' | 'awaiting_13h_result' | 'ready';

/** Guard for Lotto 5/35 21:00 evening draws (especially Split Draws):
 *  - Before 13:00 (`before_13h`), Vietlott SMS / MoMo / SMS 9969 (`K1`) defaults to the 13:00 midday draw (not 21:00),
 *    AND tonight's 21:00 Split Draw is canceled if someone wins Jackpot at 13:00.
 *  - Between 13:00 and the crawler syncing the 13:00 result (`awaiting_13h_result`, up to 15:00), remind the user
 *    to verify that 13:00 had no Jackpot winner (Jackpot still > 12 tỷ) and that the app is selling the 21:00 draw. */
export function lotto535EveningGuard(
  slot: Slot,
  now: number,
  lastLotto?: LastDraw,
): {
  phase: LottoEveningPhase;
  middayCloseAt: number;
  middayDrawAt: number;
} {
  const midday = slotOf('lotto535', slot.date, 0);
  if (slot.ti !== 1 || now >= slot.closeAt) {
    return {
      phase: 'ready',
      middayCloseAt: midday.closeAt,
      middayDrawAt: midday.drawAt,
    };
  }
  if (now < midday.drawAt) {
    return {
      phase: 'before_13h',
      middayCloseAt: midday.closeAt,
      middayDrawAt: midday.drawAt,
    };
  }
  const lastDrawAt = lastLotto
    ? slotOf(
        'lotto535',
        lastLotto.draw_date,
        slotIndexOfDraw('lotto535', lastLotto.draw_id),
      ).drawAt
    : 0;
  if (lastDrawAt < midday.drawAt && now < midday.drawAt + 2 * 3600_000) {
    return {
      phase: 'awaiting_13h_result',
      middayCloseAt: midday.closeAt,
      middayDrawAt: midday.drawAt,
    };
  }
  return {
    phase: 'ready',
    middayCloseAt: midday.closeAt,
    middayDrawAt: midday.drawAt,
  };
}

/** Earliest scheduled draw of a non-Bingo game that has not drawn yet (drawAt > now).
 *  This is the exact draw targeted by `K1` in Vietlott SMS / MoMo / 9969 once any prior draw has completed. */
export function activeOpenSlot(
  game: Exclude<GameCode, 'bingo18'>,
  now: number,
): Slot | null {
  const today = vnDate(now);
  const slots = slotsBetween(game, addDays(today, -1), addDays(today, 7));
  return slots.find((s) => s.drawAt > now) ?? null;
}

/** True only when direct 9969 SMS (`K1` / `BINGO18`) has a verified syntax for `pick` AND will buy `slot` (never an earlier open draw). */
export function canSendSms9969(
  game: GameCode,
  pick: Pick,
  slot: Slot,
  now: number,
): boolean {
  if (now >= slot.closeAt) return false;
  if (!buildSms9969Body(game, pick)) return false;
  if (game === 'bingo18') {
    if (now < msFromVN(slot.date, 6, 0)) return false;
    const live = bingoSlotAt(now);
    return live != null && live.expectedId === slot.expectedId;
  }
  const active = activeOpenSlot(game, now);
  return active != null && active.date === slot.date && active.ti === slot.ti;
}

/** True when `slot` is still open in the UI, yet MoMo / Vietlott SMS (`K1`) currently sells an earlier open draw (or Bingo18 is outside today's 06:00–21:53 window). */
export function isWrongDefaultDrawWindow(
  game: GameCode,
  slot: Slot,
  now: number,
): boolean {
  if (now >= slot.closeAt) return false;
  const today = vnDate(now);
  if (game === 'bingo18') {
    return slot.date > today || now < msFromVN(slot.date, 6, 0);
  }
  const active = activeOpenSlot(game, now);
  return Boolean(
    active && (active.date !== slot.date || active.ti !== slot.ti),
  );
}

/** Concise guardrail notice when `slot` is open in the UI while Vietlott SMS / MoMo defaults to an earlier open draw or has not opened Bingo18 yet. */
export function slotTimingNotice(
  game: GameCode,
  slot: Slot,
  now: number,
): string | null {
  if (now >= slot.closeAt) return null;
  const today = vnDate(now);
  if (game === 'bingo18') {
    if (slot.date > today) {
      return 'Bingo18 không đặt trước được cho ngày hôm sau. Vé chỉ bán trong ngày, từ 06:00 đến 21:53.';
    }
    if (now < msFromVN(slot.date, 6, 0)) {
      return 'Đợi đến 06:00 hãy đặt. Bingo18 bán từ 06:00 đến 21:53 mỗi ngày.';
    }
    const liveNow = bingoSlotAt(now);
    if (
      liveNow &&
      slot.expectedId != null &&
      liveNow.expectedId != null &&
      liveNow.expectedId < slot.expectedId
    ) {
      return `Xem đúng mã kỳ trên vé trước khi xác nhận. Kỳ ${fmtId('bingo18', liveNow.expectedId)} sắp hết hạn nên gợi ý chuyển sang kỳ ${fmtId('bingo18', slot.expectedId)}, quay ${fmtTime(slot.drawAt)}.`;
    }
    return null;
  }
  const active = activeOpenSlot(game, now);
  if (!active || (active.date === slot.date && active.ti === slot.ti)) {
    return null;
  }
  const targetIdText =
    slot.expectedId != null ? `, kỳ ${fmtId(game, slot.expectedId)}` : '';
  if (slot.date === active.date) {
    if (now < active.closeAt) {
      return `Đợi sau 13:05 hãy đặt vé 21:00${targetIdText}. Trước giờ đó ứng dụng Vietlott còn bán kỳ 13:00.`;
    }
    return `Đợi sau 13:05 hãy đặt vé 21:00${targetIdText}. Kỳ 13:00 đang chờ quay.`;
  }
  const activeDay =
    active.date === today
      ? 'hôm nay'
      : `ngày ${active.date.split('-').reverse().slice(0, 2).join('/')}`;
  const targetDay = slot.date.split('-').reverse().slice(0, 2).join('/');
  return `Chưa đặt được vé ${fmtTime(slot.drawAt)} ngày ${targetDay}${targetIdText}. Ứng dụng Vietlott đang bán kỳ ${fmtTime(active.drawAt)} ${activeDay}.`;
}

export type SmsSlotMismatch = {
  game: GameCode;
  slot: Slot;
  label: string;
};

/** Detects when a pasted Vietlott/MoMo SMS belongs to a different game or draw slot than the currently open slot/ticket modal. */
export function detectSmsSlotMismatch(
  raw: string,
  currentGame: GameCode,
  currentSlot: Slot | null,
  lastDraws: Ctx['last'],
): SmsSlotMismatch | null {
  if (!raw.trim() || !currentSlot) return null;
  const smsGame = parseSmsGame(raw) ?? currentGame;
  const smsDrawId = parseSmsDrawId(raw);
  const smsDate = parseSmsDate(raw);

  let resolved: Slot | null = null;
  if (smsGame === 'bingo18') {
    if (smsDrawId != null && smsDrawId > 0) {
      resolved = bingoSlotById(smsDrawId);
    }
  } else {
    const lastEntry = lastDraws[dataGameOf(smsGame) as DataGame];
    const lastRef = lastEntry
      ? { id: lastEntry.draw_id, date: lastEntry.draw_date }
      : null;
    if (smsDrawId != null && lastRef) {
      resolved = slotFromDrawId(smsGame, smsDrawId, lastRef);
    }
    if (!resolved && smsDate) {
      const wd = new Date(Date.parse(smsDate.date)).getUTCDay();
      if (GAMES[smsGame].days.includes(wd)) {
        const ti =
          smsGame === 'lotto535'
            ? (smsDate.ti ??
              (smsDrawId != null
                ? slotIndexOfDraw('lotto535', smsDrawId)
                : smsGame === currentGame
                  ? currentSlot.ti
                  : 1))
            : 0;
        resolved = slotOf(smsGame, smsDate.date, ti);
        resolved.expectedId =
          smsDrawId ?? expectedIdForSlot(smsGame, smsDate.date, ti, lastRef);
      }
    }
  }

  if (!resolved) {
    if (smsGame !== currentGame && smsGame !== 'bingo18') {
      const wd = new Date(Date.parse(currentSlot.date)).getUTCDay();
      if (GAMES[smsGame].days.includes(wd)) {
        const lastEntry = lastDraws[dataGameOf(smsGame) as DataGame];
        const lastRef = lastEntry
          ? { id: lastEntry.draw_id, date: lastEntry.draw_date }
          : null;
        const s = slotOf(smsGame, currentSlot.date, 0);
        s.expectedId = expectedIdForSlot(smsGame, currentSlot.date, 0, lastRef);
        resolved = s;
      }
    }
    if (!resolved) return null;
  }

  const sameGame = smsGame === currentGame;
  const sameSlot =
    smsGame === 'bingo18'
      ? resolved.expectedId === currentSlot.expectedId
      : resolved.date === currentSlot.date && resolved.ti === currentSlot.ti;

  if (sameGame && sameSlot) return null;

  const idPart =
    resolved.expectedId != null
      ? `kỳ ${fmtId(smsGame, resolved.expectedId)} · `
      : '';
  const datePart = resolved.date.split('-').reverse().slice(0, 2).join('/');
  return {
    game: smsGame,
    slot: resolved,
    label: `${GAMES[smsGame].name} ${idPart}${fmtTime(resolved.drawAt)} ngày ${datePart}`,
  };
}

export function howToSteps({
  game,
  slot,
  pick,
}: {
  game: GameCode;
  slot: Slot;
  pick: Pick;
}): HowToStep[] {
  const nums = 'nums' in pick ? pick.nums.map(pad).join(' ') : '';
  const idLabel =
    slot.expectedId != null ? `kỳ ${fmtId(game, slot.expectedId)}` : null;
  const drawTag = idLabel
    ? `${idLabel}, quay ${fmtTime(slot.drawAt)}`
    : `quay ${fmtTime(slot.drawAt)}`;
  const bingoStep =
    'bet' in pick
      ? pick.bet.type === 'one'
        ? `Chọn Bingo18 → Bàn đầy đủ → mục “1 số trùng” → bấm số ${pick.bet.num}.`
        : `Chọn Bingo18 → mục “${bingoBetText(pick.bet)}”.`
      : '';
  const sysPick = toSystemPick(game, pick);
  const mid: string[] =
    'bet' in pick
      ? [
          bingoStep,
          `Chỉ mua khi ứng dụng đang bán kỳ ${fmtId(game, slot.expectedId)} (mỗi kỳ 6 phút).`,
        ]
      : 'num' in pick
        ? [`Chọn Max 3D (${drawTag}) → nhập bộ số ${pick.num}.`]
        : 'a' in pick
          ? [
              `Chọn ${GAMES[game].name} (${drawTag}) → nhập hai bộ số ${pick.a} và ${pick.b}.`,
            ]
          : sysPick
            ? [
                `Chọn ${GAMES[game].name} (${drawTag}) → chế độ ${systemBetMeta(sysPick).label}: ${pickText(pick)}.`,
              ]
            : pick.special != null
              ? [
                  `Chọn Lotto 5/35 → chọn 5 số ${nums} và số đặc biệt ${pad(pick.special)}.`,
                  slot.ti === 1
                    ? `Chọn đúng ${idLabel ? `${idLabel}, ` : ''}giờ quay 21:00 (trước 13:00 ứng dụng mặc định bán kỳ 13:00${slot.split ? '; kỳ Chia giải chỉ nên đặt sau 13:05 khi kỳ 13:00 không ai trúng Độc đắc' : ''}).`
                    : `Chọn đúng ${idLabel ? `${idLabel}, ` : ''}giờ quay ${fmtTime(slot.drawAt)}.`,
                ]
              : [`Chọn ${GAMES[game].name} (${drawTag}) → chọn 6 số ${nums}.`];

  const sysMeta = sysPick ? systemBetMeta(sysPick) : null;
  return [
    {
      text: 'Mở ứng dụng Vietlott SMS hoặc MoMo.',
      links: [
        {
          target: 'vietlottsms',
          label: 'Vietlott SMS',
          scheme: APP_HANDOFFS.vietlottsms.scheme,
          deepLink: APP_HANDOFFS.vietlottsms.deepLink,
          fallbackUrl: APP_HANDOFFS.vietlottsms.fallbackUrl,
        },
        {
          target: 'momo',
          label: 'MoMo',
          scheme: APP_HANDOFFS.momo.scheme,
          deepLink: APP_HANDOFFS.momo.deepLink,
          fallbackUrl: APP_HANDOFFS.momo.fallbackUrl,
        },
      ],
    },
    ...mid.map((text) => ({ text })),
    {
      text: sysMeta
        ? `Kiểm tra giá vé ${fmtMoney(sysMeta.stake)} (${sysMeta.combinations.toLocaleString('vi-VN')} bộ) → Xác nhận và trả tiền.`
        : 'Mệnh giá 10.000 đ → Xác nhận và trả tiền.',
    },
    { text: 'Quay lại đây bấm “Tôi đã mua”.' },
  ];
}

const is3dFamily = (g: GameCode) =>
  g === 'max3d' || g === 'max3dplus' || g === 'max3dpro';
const isLottoMatrix = (g: GameCode): g is 'power655' | 'mega645' | 'lotto535' =>
  g === 'power655' || g === 'mega645' || g === 'lotto535';

/** Preserves typed numbers when the player switches games or toggles Max 3D ↔ 3D+ instead of wiping their input. */
export function adaptPickTextForGame(
  rawText: string,
  prevGame: GameCode,
  nextGame: GameCode,
  opts?: { multiLine?: boolean },
): { text: string; outOfRange: number[] } {
  const trimmed = rawText.trim();
  if (!trimmed) return { text: '', outOfRange: [] };
  if (prevGame === nextGame) return { text: rawText, outOfRange: [] };

  // Max 3D ↔ Max 3D+ ↔ Max 3D Pro
  if (is3dFamily(prevGame) && is3dFamily(nextGame)) {
    const groups = trimmed.match(/\b\d{3}\b/g) ?? [];
    if (nextGame === 'max3d' && groups.length >= 2 && !trimmed.includes(';')) {
      return {
        text: opts?.multiLine ? groups.join(' ; ') : (groups[0] ?? ''),
        outOfRange: [],
      };
    }
    return { text: rawText, outOfRange: [] };
  }

  // Power 6/55 ↔ Mega 6/45 ↔ Lotto 5/35
  if (isLottoMatrix(prevGame) && isLottoMatrix(nextGame)) {
    const maxMain =
      nextGame === 'power655' ? 55 : nextGame === 'mega645' ? 45 : 35;
    const cleanedText =
      prevGame === 'lotto535' && nextGame !== 'lotto535'
        ? rawText
            .replace(/\s*(?:\/|\||\b(?:đb|db)\b)\s*\d+(?:\s*,\s*\d+)*/gi, '')
            .replace(/\s+/g, ' ')
            .trim()
        : rawText;
    const mainPart =
      nextGame === 'lotto535'
        ? (cleanedText.split(/(?:đb|db|\/)/i)[0] ?? cleanedText)
        : cleanedText;
    const nums = (mainPart.match(/\d+/g) ?? []).map(Number);
    const outOfRange = [...new Set(nums.filter((n) => n < 1 || n > maxMain))];
    return { text: cleanedText, outOfRange };
  }

  // Full SMS with its own game/picks remains intact
  if (
    parsePicks(nextGame, rawText) ||
    (isSystemBetGame(nextGame) && parseSystemPick(nextGame, rawText)?.ok)
  ) {
    return { text: rawText, outOfRange: [] };
  }

  return { text: '', outOfRange: [] };
}

/** Maps a CSS guide rectangle inside an `object-fit: cover` video stage to exact video frame pixel coordinates. */
export function computeCoverCropRect(
  vw: number,
  vh: number,
  stageW: number,
  stageH: number,
  guideRel?: { left: number; top: number; width: number; height: number },
): { sx: number; sy: number; sw: number; sh: number } {
  const safeVw = Math.max(1, vw);
  const safeVh = Math.max(1, vh);
  if (stageW <= 0 || stageH <= 0) {
    const sx = Math.round(safeVw * 0.06);
    const sy = Math.round(safeVh * 0.1);
    return {
      sx,
      sy,
      sw: Math.max(1, Math.round(safeVw * 0.88)),
      sh: Math.max(1, Math.round(safeVh * 0.8)),
    };
  }
  const scale = Math.max(stageW / safeVw, stageH / safeVh);
  const dispW = safeVw * scale;
  const dispH = safeVh * scale;
  const offX = (dispW - stageW) / 2;
  const offY = (dispH - stageH) / 2;
  const gLeft = guideRel ? guideRel.left : stageW * 0.06;
  const gTop = guideRel ? guideRel.top : stageH * 0.1;
  const gW = guideRel && guideRel.width > 0 ? guideRel.width : stageW * 0.88;
  const gH = guideRel && guideRel.height > 0 ? guideRel.height : stageH * 0.8;
  const sx = Math.max(
    0,
    Math.min(safeVw - 1, Math.round((offX + gLeft) / scale)),
  );
  const sy = Math.max(
    0,
    Math.min(safeVh - 1, Math.round((offY + gTop) / scale)),
  );
  const sw = Math.max(1, Math.min(safeVw - sx, Math.round(gW / scale)));
  const sh = Math.max(1, Math.min(safeVh - sy, Math.round(gH / scale)));
  return { sx, sy, sw, sh };
}

/** True when running on a mobile/tablet OS capable of opening vietlottsms:// or momo:// native apps. */
export function isMobileAppDevice(userAgent?: string): boolean {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
  if (
    /Macintosh/i.test(ua) &&
    typeof navigator !== 'undefined' &&
    navigator.maxTouchPoints > 1
  ) {
    return true;
  }
  return false;
}

/** Formats a pick into short rhythmic chunks (e.g. "04 12 23  ·  31 44 51") so players can remember 6 numbers in one glance when switching to Vietlott SMS / MoMo. */
export function chunkPickForMemory(pick: Pick): string {
  if ('nums' in pick) {
    const padded = pick.nums.map(pad);
    const chunks: string[] = [];
    for (let i = 0; i < padded.length; i += 3) {
      chunks.push(padded.slice(i, i + 3).join(' '));
    }
    const base = chunks.join('  ·  ');
    const sps =
      pick.specials && pick.specials.length > 0
        ? pick.specials
        : pick.special != null
          ? [pick.special]
          : [];
    return sps.length > 0 ? `${base}  ·  ĐB ${sps.map(pad).join(' ')}` : base;
  }
  return pickText(pick);
}
