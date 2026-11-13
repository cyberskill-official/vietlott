// Group pool ("Mua chung nhóm bạn") helpers encoded safely in ticket.note (<= 200 chars, no schema migration needed).

export interface GroupPool {
  members: number;
  name?: string | null;
}

export const MIN_GROUP_MEMBERS = 2;
export const MAX_GROUP_MEMBERS = 20;
export const MAX_TICKET_NOTE_LEN = 200;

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
  const name = m[2]?.replace(/[\[\]]/g, '').trim() || null;
  const cleanNote = (m[3] ?? '').trim();
  return {
    group: { members, ...(name ? { name } : {}) },
    cleanNote,
  };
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
  const cleanName = (group.name ?? '')
    .replace(/[\[\]·\r\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 30);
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
