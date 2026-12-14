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
  `or=${encodeURIComponent(`(pause_until.is.null,pause_until.lt.${pauseUntil})`)}`;

async function patchPauseUntilService(
  owner: string,
  pauseUntil: string,
): Promise<boolean> {
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
  const serviceKey = getServiceKey();
  if (!supaUrl || !serviceKey) return false;
  const res = await fetch(
    `${supaUrl}/rest/v1/vietlott_settings?owner=eq.${encodeURIComponent(owner)}&${noShorten(pauseUntil)}`,
    {
      method: 'PATCH',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ pause_until: pauseUntil }),
      cache: 'no-store',
    },
  );
  return res.ok;
}

async function patchPauseUntilBearer(
  jwt: string,
  pauseUntil: string,
): Promise<boolean> {
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  if (!supaUrl || !anonKey || !jwt) return false;
  const userRes = await fetch(`${supaUrl}/auth/v1/user`, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${jwt}`,
    },
    cache: 'no-store',
  });
  if (!userRes.ok) return false;
  const user = (await userRes.json()) as { id?: string };
  if (!user?.id) return false;
  const patchRes = await fetch(
    `${supaUrl}/rest/v1/vietlott_settings?owner=eq.${encodeURIComponent(user.id)}&${noShorten(pauseUntil)}`,
    {
      method: 'PATCH',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ pause_until: pauseUntil }),
      cache: 'no-store',
    },
  );
  return patchRes.ok;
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
        { ok: false, error: 'Chưa cấu hình khóa dịch vụ máy chủ.' },
        { status: 503 },
      );
    }
    return NextResponse.json({ ok: true, pauseUntil, days: verified.days });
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
    if (updated) {
      return NextResponse.json({ ok: true, pauseUntil, days });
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
      if (updated) {
        return NextResponse.redirect(
          new URL(`/?snoozed=${verified.days}d`, url.origin),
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
