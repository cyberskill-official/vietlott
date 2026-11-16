// Group pool ("Mua chung nhóm bạn") helpers encoded safely in ticket.note (<= 200 chars, no schema migration needed)
// plus stateless read-only URL codecs for sharing group tickets at /nhom?v=... without storing PII.

import { parsePick, parseSystemPick, pickToInputText } from './app.ts';
import type { GameCode, Pick } from './picks.ts';
import { systemPickToPick } from './prizes.ts';
import { GAMES } from './schedule.ts';

export interface GroupPool {
  members: number;
  name?: string | null;
}

export interface SharedGroupPayload {
  v: 1;
  game: GameCode;
  drawDate: string;
  drawTime?: string;
  drawId?: number | null;
  picks: Pick[];
  stake: number;
  fee?: number;
  members: number;
  name?: string | null;
}

export const MIN_GROUP_MEMBERS = 2;
export const MAX_GROUP_MEMBERS = 20;
export const MAX_TICKET_NOTE_LEN = 200;
const MAX_SHARE_TOKEN_LEN = 4096;
const MAX_SHARED_PICKS = 30;

const GROUP_PREFIX_RE =
  /^\[Nhóm\s+(\d{1,2})\s+người(?:\s*·\s*([^\]\r\n]{1,40}))?\]\s*(.*)$/i;

/** Clamps group member count to the supported integer range [2, 20]. */
export function clampGroupMembers(n: number): number {
  if (!Number.isFinite(n)) return MIN_GROUP_MEMBERS;
  return Math.min(
    MAX_GROUP_MEMBERS,
    Math.max(MIN_GROUP_MEMBERS, Math.round(n)),
  );
}

/** Extracts group pool metadata and user note text from a ticket's `note` field. */
export function parseGroupNote(note: string | null | undefined): {
  group: GroupPool | null;
  cleanNote: string;
} {
  const raw = (note ?? '').trim();
  if (!raw) return { group: null, cleanNote: '' };
  const m = raw.match(GROUP_PREFIX_RE);
  if (!m) return { group: null, cleanNote: raw };
  const members = Number(m[1]);
  if (
    !Number.isInteger(members) ||
    members < MIN_GROUP_MEMBERS ||
    members > MAX_GROUP_MEMBERS
  ) {
    return { group: null, cleanNote: raw };
  }
  const name = m[2]?.replace(/[[\]]/g, '').trim() || null;
  const cleanNote = (m[3] ?? '').trim();
  return {
    group: { members, ...(name ? { name } : {}) },
    cleanNote,
  };
}

/** Sanitizes an optional group name for storage in ticket notes and shared URLs. */
function sanitizeGroupName(rawName: string | null | undefined): string {
  return (rawName ?? '')
    .replace(/[[\]·\r\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 30);
}

/** Serializes optional group pool metadata + plain note back into `ticket.note`, enforcing maxLen <= 200. */
export function formatGroupNote(
  group: GroupPool | null | undefined,
  cleanNote?: string | null,
  maxLen = MAX_TICKET_NOTE_LEN,
): string | null {
  const base = parseGroupNote(cleanNote).cleanNote.replace(/\s+/g, ' ').trim();
  if (!group) {
    const out = base.slice(0, maxLen).trim();
    return out || null;
  }
  const members = clampGroupMembers(group.members);
  const cleanName = sanitizeGroupName(group.name);
  const prefix = cleanName
    ? `[Nhóm ${members} người · ${cleanName}]`
    : `[Nhóm ${members} người]`;
  if (!base) return prefix.slice(0, maxLen);
  const avail = maxLen - prefix.length - 1;
  if (avail <= 0) return prefix.slice(0, maxLen);
  return `${prefix} ${base.slice(0, avail).trim()}`;
}

/** Computes equal per-member contribution and post-tax payout shares (VND integer). */
export function splitGroupMoney(
  totalCost: number,
  totalGot: number,
  members: number,
): { costEach: number; gotEach: number } {
  const m = clampGroupMembers(members);
  const cost = Math.max(0, Number.isFinite(totalCost) ? totalCost : 0);
  const got = Math.max(0, Number.isFinite(totalGot) ? totalGot : 0);
  return {
    costEach: Math.ceil(cost / m),
    gotEach: Math.floor(got / m),
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(token: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(token)) return null;
  const padLen = (4 - (token.length % 4)) % 4;
  const b64 = `${token.replace(/-/g, '+').replace(/_/g, '/')}${'='.repeat(padLen)}`;
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

type WireGroupPayload = {
  v: 1;
  g: GameCode;
  d: string;
  t?: string;
  i?: number;
  p: string[];
  s: number;
  f?: number;
  m: number;
  n?: string;
};

/** Encodes a stateless read-only group pool ticket payload into a compact Base64URL token. */
export function encodeGroupSharePayload(
  input: Omit<SharedGroupPayload, 'v'>,
): string {
  const cleanName = sanitizeGroupName(input.name);
  const wire: WireGroupPayload = {
    v: 1,
    g: input.game,
    d: input.drawDate,
    ...(input.drawTime ? { t: input.drawTime } : {}),
    ...(input.drawId != null &&
    Number.isInteger(input.drawId) &&
    input.drawId > 0
      ? { i: input.drawId }
      : {}),
    p: input.picks.slice(0, MAX_SHARED_PICKS).map(pickToInputText),
    s: Math.max(10_000, Math.round(input.stake)),
    ...(input.fee && input.fee > 0 ? { f: Math.round(input.fee) } : {}),
    m: clampGroupMembers(input.members),
    ...(cleanName ? { n: cleanName } : {}),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(wire));
  return bytesToBase64Url(bytes);
}

/** Strictly validates and decodes a Base64URL `/nhom?v=...` token into a SharedGroupPayload. */
export function decodeGroupSharePayload(
  token: string | null | undefined,
): SharedGroupPayload | null {
  const raw = (token ?? '').trim();
  if (!raw || raw.length > MAX_SHARE_TOKEN_LEN) return null;
  const bytes = base64UrlToBytes(raw);
  if (!bytes) return null;
  let parsed: unknown;
  try {
    const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.v !== 1) return null;
  if (typeof obj.g !== 'string' || !Object.hasOwn(GAMES, obj.g)) return null;
  const game = obj.g as GameCode;
  if (typeof obj.d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(obj.d)) {
    return null;
  }
  if (
    obj.t !== undefined &&
    (typeof obj.t !== 'string' || !/^\d{2}:\d{2}$/.test(obj.t))
  ) {
    return null;
  }
  if (
    obj.i !== undefined &&
    (typeof obj.i !== 'number' ||
      !Number.isInteger(obj.i) ||
      obj.i <= 0 ||
      obj.i > 9_999_999)
  ) {
    return null;
  }
  if (
    !Array.isArray(obj.p) ||
    obj.p.length === 0 ||
    obj.p.length > MAX_SHARED_PICKS
  ) {
    return null;
  }
  const picks: Pick[] = [];
  for (const item of obj.p) {
    if (typeof item !== 'string') return null;
    const pk = parsePick(game, item);
    if (pk) {
      picks.push(pk);
      continue;
    }
    const sys = parseSystemPick(game, item);
    if (sys?.ok) {
      picks.push(systemPickToPick(sys.pick));
      continue;
    }
    return null;
  }
  if (
    typeof obj.s !== 'number' ||
    !Number.isFinite(obj.s) ||
    !Number.isInteger(obj.s) ||
    obj.s < 10_000 ||
    obj.s > 200_000_000
  ) {
    return null;
  }
  if (
    obj.f !== undefined &&
    (typeof obj.f !== 'number' ||
      !Number.isFinite(obj.f) ||
      !Number.isInteger(obj.f) ||
      obj.f < 0 ||
      obj.f > 10_000_000)
  ) {
    return null;
  }
  if (
    typeof obj.m !== 'number' ||
    !Number.isFinite(obj.m) ||
    !Number.isInteger(obj.m)
  ) {
    return null;
  }
  if (obj.n !== undefined && typeof obj.n !== 'string') return null;

  const name = obj.n ? sanitizeGroupName(obj.n) : '';
  return {
    v: 1,
    game,
    drawDate: obj.d,
    ...(typeof obj.t === 'string' ? { drawTime: obj.t } : {}),
    ...(typeof obj.i === 'number' ? { drawId: obj.i } : {}),
    picks,
    stake: obj.s,
    ...(typeof obj.f === 'number' && obj.f > 0 ? { fee: obj.f } : {}),
    members: clampGroupMembers(obj.m),
    ...(name ? { name } : {}),
  };
}

/** Builds a shareable read-only `/nhom?v=...` URL from origin and group ticket details. */
export function buildGroupShareUrl(
  origin: string,
  input: Omit<SharedGroupPayload, 'v'>,
): string {
  const token = encodeGroupSharePayload(input);
  return `${origin.replace(/\/$/, '')}/nhom?v=${token}`;
}
