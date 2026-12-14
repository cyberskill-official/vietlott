import { NextResponse } from 'next/server';
import {
  computePauseUntil,
  type SnoozeDays,
  verifySnoozeToken,
} from '@/lib/snooze_token';

function getSnoozeSecret(): string {
  return (
    process.env.SNOOZE_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    ''
  );
}

function getServiceKey(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    ''
  );
}

/** PostgREST filter so a snooze link never cuts short a longer break already set (pause_until is the first day back). */
const noShorten = (pauseUntil: string) =>
  `or=${encodeURIComponent(`(pause_until.is.null,pause_until.lte.${pauseUntil})`)}`;

// 'updated': the pause was set. 'kept': the filter left a longer break in place. 'none': the account has no settings
// row, so there is nothing to pause. null: the request failed.
type PatchResult = 'updated' | 'kept' | 'none' | null;

async function patchResult(
  res: Response,
  rowUrl: string,
  headers: Record<string, string>,
): Promise<PatchResult> {
  if (!res.ok) return null;
  let rows: unknown;
  try {
    rows = await res.json();
  } catch {
    return 'updated';
  }
  if (!Array.isArray(rows) || rows.length > 0) return 'updated';
  // 0 rows is either a longer break kept by the filter or no settings row at all: ask which
  const check = await fetch(rowUrl, { headers, cache: 'no-store' });
  if (!check.ok) return null;
  const found = (await check.json().catch(() => [])) as unknown[];
  return Array.isArray(found) && found.length > 0 ? 'kept' : 'none';
}

async function patchPauseUntilService(
  owner: string,
  pauseUntil: string,
): Promise<PatchResult> {
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
  const serviceKey = getServiceKey();
  if (!supaUrl || !serviceKey) return null;
  const res = await fetch(
    `${supaUrl}/rest/v1/vietlott_settings?owner=eq.${encodeURIComponent(owner)}&${noShorten(pauseUntil)}&select=owner`,
    {
      method: 'PATCH',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({ pause_until: pauseUntil }),
      cache: 'no-store',
    },
  );
  return patchResult(
    res,
    `${supaUrl}/rest/v1/vietlott_settings?owner=eq.${encodeURIComponent(owner)}&select=owner`,
    { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  );
}

async function patchPauseUntilBearer(
  jwt: string,
  pauseUntil: string,
): Promise<PatchResult> {
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  if (!supaUrl || !anonKey || !jwt) return null;
  const userRes = await fetch(`${supaUrl}/auth/v1/user`, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${jwt}`,
    },
    cache: 'no-store',
  });
  if (!userRes.ok) return null;
  const user = (await userRes.json()) as { id?: string };
  if (!user?.id) return null;
  const patchRes = await fetch(
    `${supaUrl}/rest/v1/vietlott_settings?owner=eq.${encodeURIComponent(user.id)}&${noShorten(pauseUntil)}&select=owner`,
    {
      method: 'PATCH',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({ pause_until: pauseUntil }),
      cache: 'no-store',
    },
  );
  return patchResult(
    patchRes,
    `${supaUrl}/rest/v1/vietlott_settings?owner=eq.${encodeURIComponent(user.id)}&select=owner`,
    { apikey: anonKey, Authorization: `Bearer ${jwt}` },
  );
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  let body: { token?: string; days?: number } = {};
  try {
    body = (await req.json()) as { token?: string; days?: number };
  } catch {
    // Allow query-string token POSTs from Service Worker notificationclick
  }

  const token = (body.token || url.searchParams.get('token') || '').trim();
  const secret = getSnoozeSecret();
  if (token && secret) {
    const verified = verifySnoozeToken(
      token,
      Math.floor(Date.now() / 1000),
      secret,
    );
    if (!verified) {
      return NextResponse.json(
        { ok: false, error: 'Token hết hạn hoặc không hợp lệ.' },
        { status: 401 },
      );
    }
    const pauseUntil = computePauseUntil(Date.now(), verified.days);
    const updated = await patchPauseUntilService(verified.owner, pauseUntil);
    if (!updated) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Không tạm nghỉ được lúc này (máy chủ chưa sẵn sàng).',
        },
        { status: 503 },
      );
    }
    if (updated === 'none') {
      return NextResponse.json(
        { ok: false, error: 'Chưa có kế hoạch để tạm nghỉ.' },
        { status: 404 },
      );
    }
    return NextResponse.json({
      ok: true,
      pauseUntil,
      days: verified.days,
      kept: updated === 'kept',
    });
  }

  const auth = req.headers.get('authorization') || '';
  const jwt = auth.toLowerCase().startsWith('bearer ')
    ? auth.slice(7).trim()
    : '';
  const days: SnoozeDays =
    Number(body.days || url.searchParams.get('days')) === 7 ? 7 : 1;
  if (jwt) {
    const pauseUntil = computePauseUntil(Date.now(), days);
    const updated = await patchPauseUntilBearer(jwt, pauseUntil);
    if (updated === 'none') {
      return NextResponse.json(
        { ok: false, error: 'Chưa có kế hoạch để tạm nghỉ.' },
        { status: 404 },
      );
    }
    if (updated) {
      return NextResponse.json({
        ok: true,
        pauseUntil,
        days,
        kept: updated === 'kept',
      });
    }
  }

  return NextResponse.json(
    { ok: false, error: 'Không thể xác thực yêu cầu tạm nghỉ.' },
    { status: 401 },
  );
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = (url.searchParams.get('token') || '').trim();
  const secret = getSnoozeSecret();
  let fallbackDays: SnoozeDays = url.searchParams.get('days') === '7' ? 7 : 1;

  if (token && secret) {
    const verified = verifySnoozeToken(
      token,
      Math.floor(Date.now() / 1000),
      secret,
    );
    if (verified) {
      fallbackDays = verified.days;
      const pauseUntil = computePauseUntil(Date.now(), verified.days);
      const updated = await patchPauseUntilService(verified.owner, pauseUntil);
      // 'none' falls through to quick_pause, where the app explains there is no plan to pause yet
      if (updated === 'updated' || updated === 'kept') {
        return NextResponse.redirect(
          new URL(
            `/?snoozed=${updated === 'kept' ? 'kept' : `${verified.days}d`}`,
            url.origin,
          ),
          302,
        );
      }
    }
  }
  return NextResponse.redirect(
    new URL(`/?quick_pause=${fallbackDays}d`, url.origin),
    302,
  );
}
