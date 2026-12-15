// Group pool ("Mua chung nhóm bạn") note parser retained for backward compatibility with existing ticket notes.

export interface GroupPool {
  members: number;
  name?: string | null;
}

const MIN_GROUP_MEMBERS = 2;
const MAX_GROUP_MEMBERS = 20;

const GROUP_PREFIX_RE =
  /^\[Nhóm\s+(\d{1,2})\s+người(?:\s*·\s*([^\]\r\n]{1,40}))?\]\s*(.*)$/i;

/** Extracts group pool metadata and plain user note text from a ticket's `note` field. */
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
