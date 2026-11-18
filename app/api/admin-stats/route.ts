import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_SESSION_TTL_SEC,
  ADMIN_STATS_COOKIE,
  aggregateAdminStats,
  getAdminSigningSecret,
  getExpectedAdminPassword,
  type RawAuthUser,
  type RawFavoriteRow,
  type RawProfileRow,
  type RawPushRow,
  type RawSettingRow,
  type RawSettlementRow,
  type RawTicketRow,
  signAdminSession,
  verifyAdminPassword,
  verifyAdminSession,
} from '@/lib/admin_stats';

export const dynamic = 'force-dynamic';

const MAX_FAILED_ATTEMPTS = 8;
const RATE_WINDOW_MS = 5 * 60 * 1000;
const PAGE_SIZE = 1000;
const MAX_PAGES = 50;

const failedAttemptsByIp = new Map<
  string,
  { count: number; resetAt: number }
>();

function clientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for') ?? '';
  const first = fwd.split(',')[0]?.trim();
  return first || req.headers.get('x-real-ip')?.trim() || 'local';
}

function isRateLimited(ip: string, nowMs: number): boolean {
  const rec = failedAttemptsByIp.get(ip);
  if (!rec) return false;
  if (nowMs >= rec.resetAt) {
    failedAttemptsByIp.delete(ip);
    return false;
  }
  return rec.count >= MAX_FAILED_ATTEMPTS;
}

function recordFailedAttempt(ip: string, nowMs: number): void {
  const rec = failedAttemptsByIp.get(ip);
  if (!rec || nowMs >= rec.resetAt) {
    failedAttemptsByIp.set(ip, { count: 1, resetAt: nowMs + RATE_WINDOW_MS });
  } else {
    rec.count += 1;
  }
}

async function fetchPaged<T>(
  queryPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await queryPage(from, to);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < PAGE_SIZE) break;
  }
  return out;
}

async function fetchAllAuthUsers(
  admin: SupabaseClient,
): Promise<RawAuthUser[]> {
  const users: RawAuthUser[] = [];
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: PAGE_SIZE,
    });
    if (error) break;
    const batch = (data?.users ?? []) as RawAuthUser[];
    users.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return users;
}

async function loadAdminStatsData() {
  const url =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    '';

  if (!url || !serviceKey) {
    return {
      configured: false,
      data: aggregateAdminStats({
        authUsers: [],
        settings: [],
        profiles: [],
        tickets: [],
        settlements: [],
        favorites: [],
        pushes: [],
        lastSyncAt: null,
      }),
    };
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const [
    authUsers,
    settings,
    profiles,
    tickets,
    settlements,
    favorites,
    pushes,
    syncRunRes,
  ] = await Promise.all([
    fetchAllAuthUsers(admin),
    fetchPaged<RawSettingRow>((from, to) =>
      admin
        .from('vietlott_settings')
        .select(
          'owner,budget,buy_time,email,start_date,reminder_min,pause_until,plan,fee_pct',
        )
        .range(from, to),
    ),
    fetchPaged<RawProfileRow>((from, to) =>
      admin
        .from('vietlott_profiles')
        .select('owner,nickname,created_at')
        .range(from, to),
    ),
    fetchPaged<RawTicketRow>((from, to) =>
      admin
        .from('vietlott_tickets')
        .select(
          'id,owner,game,draw_key,draw_date,draw_id,draw_at,pick,method,stake,fee,confirmed_at,actual_won',
        )
        .order('draw_at', { ascending: false })
        .range(from, to),
    ),
    fetchPaged<RawSettlementRow>((from, to) =>
      admin
        .from('vietlott_settlements')
        .select('ticket_id,status,prize_label,prize_rule,prize_after_tax')
        .range(from, to),
    ),
    admin
      .from('vietlott_favorite_picks')
      .select('owner')
      .then(({ data }) => (data ?? []) as RawFavoriteRow[]),
    admin
      .from('vietlott_push')
      .select('owner')
      .then(({ data }) => (data ?? []) as RawPushRow[]),
    admin
      .from('vietlott_sync_runs')
      .select('ran_at')
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const lastSyncAt =
    (syncRunRes.data as { ran_at?: string | null } | null)?.ran_at ?? null;

  return {
    configured: true,
    data: aggregateAdminStats({
      authUsers,
      settings,
      profiles,
      tickets,
      settlements,
      favorites,
      pushes,
      lastSyncAt,
    }),
  };
}

function noStoreJson(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function GET(req: NextRequest) {
  const token = req.cookies.get(ADMIN_STATS_COOKIE)?.value;
  const secret = getAdminSigningSecret();
  const nowSec = Math.floor(Date.now() / 1000);
  if (!verifyAdminSession(token, nowSec, secret)) {
    return noStoreJson({ ok: false, locked: true }, 401);
  }
  try {
    const result = await loadAdminStatsData();
    return noStoreJson({ ok: true, ...result });
  } catch (e) {
    return noStoreJson(
      { ok: false, error: (e as Error).message || 'Không tải được dữ liệu.' },
      500,
    );
  }
}

export async function POST(req: NextRequest) {
  let body: { action?: string; password?: string } = {};
  try {
    body = (await req.json()) as { action?: string; password?: string };
  } catch {
    return noStoreJson({ ok: false, error: 'Dữ liệu không hợp lệ.' }, 400);
  }

  if (body.action === 'logout') {
    const res = noStoreJson({ ok: true, locked: true });
    res.cookies.set(ADMIN_STATS_COOKIE, '', {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/api/admin-stats',
      maxAge: 0,
    });
    return res;
  }

  const nowMs = Date.now();
  const ip = clientIp(req);
  if (isRateLimited(ip, nowMs)) {
    return noStoreJson(
      {
        ok: false,
        error: 'Nhập sai quá nhiều lần. Vui lòng thử lại sau vài phút.',
      },
      429,
    );
  }

  const expected = getExpectedAdminPassword();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!verifyAdminPassword(password, expected)) {
    recordFailedAttempt(ip, nowMs);
    return noStoreJson({ ok: false, error: 'Mật khẩu không đúng.' }, 401);
  }

  failedAttemptsByIp.delete(ip);
  try {
    const result = await loadAdminStatsData();
    const res = noStoreJson({ ok: true, ...result });
    res.cookies.set(
      ADMIN_STATS_COOKIE,
      signAdminSession(Math.floor(nowMs / 1000), getAdminSigningSecret()),
      {
        httpOnly: true,
        sameSite: 'strict',
        secure: process.env.NODE_ENV === 'production',
        path: '/api/admin-stats',
        maxAge: ADMIN_SESSION_TTL_SEC,
      },
    );
    return res;
  } catch (e) {
    return noStoreJson(
      { ok: false, error: (e as Error).message || 'Không tải được dữ liệu.' },
      500,
    );
  }
}
