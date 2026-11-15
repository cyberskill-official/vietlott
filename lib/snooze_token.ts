import { createHmac, timingSafeEqual } from 'node:crypto';
import { addDays, vnDate } from './schedule.ts';

export type SnoozeDays = 1 | 7;

export function signSnoozeToken(
  owner: string,
  days: SnoozeDays,
  expSec: number,
  secret: string,
): string {
  const cleanOwner = owner.trim();
  const payload = `${cleanOwner}.${days}.${Math.floor(expSec)}`;
  const sig = createHmac('sha256', secret).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifySnoozeToken(
  token: string,
  nowSec: number,
  secret: string,
): { owner: string; days: SnoozeDays } | null {
  if (!token || !secret) return null;
  const parts = token.trim().split('.');
  if (parts.length !== 4) return null;
  const [owner, daysStr, expStr, sigHex] = parts;
  if (!owner || !/^[a-zA-Z0-9_-]{1,64}$/.test(owner)) return null;
  const days = Number(daysStr);
  if (days !== 1 && days !== 7) return null;
  const expSec = Number(expStr);
  if (!Number.isFinite(expSec) || expSec < nowSec) return null;
  if (!/^[0-9a-f]{64}$/i.test(sigHex)) return null;

  const expectedHex = createHmac('sha256', secret)
    .update(`${owner}.${days}.${expSec}`)
    .digest('hex');
  const a = Buffer.from(sigHex.toLowerCase(), 'utf8');
  const b = Buffer.from(expectedHex.toLowerCase(), 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { owner, days: days as SnoozeDays };
}

export function computePauseUntil(nowMs: number, days: SnoozeDays): string {
  return addDays(vnDate(nowMs), days);
}
