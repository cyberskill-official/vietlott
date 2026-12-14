import type { Settlement, Ticket } from './app.ts';
import type { GameCode } from './picks.ts';
import { addDays, vnDate } from './schedule.ts';

export const OUTBOX_QUEUE_KEY = 'vf_outbox_queue_v1';
export const SOVE_CACHE_KEY = 'vf_sove_cache_v1';
export const MINE_CACHE_KEY = 'vf_mine_cache_v1';

export interface OutboxItem {
  id: string;
  type: 'buy' | 'buyMany' | 'updateTicket';
  userId: string;
  // biome-ignore lint/suspicious/noExplicitAny: generic mutation payload
  payload: any;
  createdAt: number;
}

export interface SoveCachePayload {
  tickets: Ticket[];
  settlements: Record<string, Settlement>;
  cachedAt: number;
}

export interface ClaimWarning {
  daysLeft: number;
  isUrgent: boolean;
  isExpired: boolean;
  badgeText: string;
  badgeCls: string;
}

function getStorage(): Storage | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  // biome-ignore lint/suspicious/noExplicitAny: safe Node.js testing fallback
  if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
    // biome-ignore lint/suspicious/noExplicitAny: safe Node.js testing fallback
    return (globalThis as any).localStorage;
  }
  return null;
}

export function getOutbox(): OutboxItem[] {
  const s = getStorage();
  if (!s) return [];
  try {
    const raw = s.getItem(OUTBOX_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is OutboxItem =>
          Boolean(item && typeof item === 'object'),
        )
      : [];
  } catch {
    return [];
  }
}

export function enqueueOutbox(item: OutboxItem): void {
  const s = getStorage();
  if (!s) return;
  try {
    const current = getOutbox();
    s.setItem(OUTBOX_QUEUE_KEY, JSON.stringify([...current, item]));
  } catch (e) {
    console.warn('Outbox enqueue failed:', e);
  }
}

export function clearOutbox(): void {
  const s = getStorage();
  if (!s) return;
  try {
    s.removeItem(OUTBOX_QUEUE_KEY);
  } catch {}
}

/** Display text precomputed per ticket for the service worker's offline Sổ vé page (see public/sw.js). */
export interface SovePickDisplay {
  /** As shown in the app, e.g. "Bao ĐB: 05 11 18 27 34 ĐB 01 02" or "1 số: 7". */
  numbers: string;
  /** As typed into the Vietlott app (what "Chép số" copies), e.g. "03 14 23 37 43 52 ĐB 07". */
  raw: string;
}

export function saveSoveCache(
  tickets: Ticket[],
  settlements: Record<string, Settlement>,
  format?: (t: Ticket) => SovePickDisplay,
): void {
  const s = getStorage();
  if (!s) return;
  try {
    const recentTickets = tickets.slice(0, 50);
    const recentIds = new Set(recentTickets.map((t) => t.id));
    const recentSettlements: Record<string, Settlement> = {};
    for (const [id, setl] of Object.entries(settlements || {})) {
      if (recentIds.has(id)) {
        recentSettlements[id] = setl;
      }
    }
    const cachedAt = Date.now();
    const payload = JSON.stringify({
      tickets: recentTickets,
      settlements: recentSettlements,
      cachedAt,
    });
    // Cache Storage mirror first (async, never throws) so it still lands if localStorage hits its quota.
    void mirrorSoveCache(
      format
        ? JSON.stringify({
            tickets: recentTickets.map((t) => withDisplay(t, format)),
            settlements: recentSettlements,
            cachedAt,
          })
        : payload,
    );
    s.setItem(SOVE_CACHE_KEY, payload);
    s.setItem(MINE_CACHE_KEY, payload);
  } catch (e) {
    console.warn('Failed to cache Sổ vé offline:', e);
  }
}

function withDisplay(
  t: Ticket,
  format: (t: Ticket) => SovePickDisplay,
): Ticket & Partial<SovePickDisplay> {
  try {
    const { numbers, raw } = format(t);
    return { ...t, numbers, raw };
  } catch {
    return t; // public/sw.js has its own fallback formatter
  }
}

/** Cache Storage bucket shared with public/sw.js for the offline Sổ vé fallback page. */
export const OFFLINE_CACHE_NAME = 'vf-offline-v1';
/** Cache Storage key public/sw.js reads when /so-ve is navigated to offline without a cached shell. */
export const SOVE_CACHE_URL = '/__vf-sove';
/** Must match SHELL_CACHE in public/sw.js. */
export const SHELL_CACHE_NAME = 'vf-shell-v1';

function getCaches(): CacheStorage | null {
  const cs = (globalThis as { caches?: CacheStorage }).caches;
  return cs && typeof cs.open === 'function' ? cs : null;
}

/**
 * Mirror a Sổ vé JSON payload into Cache Storage (`/__vf-sove`) so the service worker can render cached tickets
 * offline. Never throws or rejects: no-op in SSR/Node when `caches` is missing, and swallows open/put failures.
 */
export function mirrorSoveCache(payload: string): Promise<void> {
  try {
    const cs = getCaches();
    if (!cs) return Promise.resolve();
    return Promise.resolve(cs.open(OFFLINE_CACHE_NAME))
      .then((c) =>
        c.put(
          SOVE_CACHE_URL,
          new Response(payload, {
            headers: { 'content-type': 'application/json; charset=utf-8' },
          }),
        ),
      )
      .then(
        () => undefined,
        () => undefined,
      );
  } catch {
    return Promise.resolve();
  }
}

/**
 * Forget every locally cached ticket (signed out / account switch): the localStorage Sổ vé caches, the
 * `/__vf-sove` and `/__vf-today` Cache Storage entries in every cache, and the `/so-ve` shell. The localStorage part
 * is synchronous; the returned promise (for tests) never rejects.
 */
export function clearSoveCache(): Promise<void> {
  const s = getStorage();
  try {
    s?.removeItem(SOVE_CACHE_KEY);
    s?.removeItem(MINE_CACHE_KEY);
  } catch {}
  try {
    const cs = getCaches();
    if (!cs) return Promise.resolve();
    const keysP: Promise<string[]> =
      typeof cs.keys === 'function'
        ? Promise.resolve(cs.keys())
        : Promise.resolve([OFFLINE_CACHE_NAME]);
    return keysP
      .then((names) =>
        Promise.all([
          ...names.map((n) =>
            Promise.resolve(cs.open(n)).then((c) =>
              Promise.all([c.delete(SOVE_CACHE_URL), c.delete('/__vf-today')]),
            ),
          ),
          Promise.resolve(cs.open(SHELL_CACHE_NAME)).then((c) =>
            c.delete('/so-ve'),
          ),
        ]),
      )
      .then(
        () => undefined,
        () => undefined,
      );
  } catch {
    return Promise.resolve();
  }
}

export function loadOfflineCache(): SoveCachePayload | null {
  const s = getStorage();
  if (!s) return null;
  try {
    const raw = s.getItem(SOVE_CACHE_KEY) ?? s.getItem(MINE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
      settlements:
        parsed.settlements && typeof parsed.settlements === 'object'
          ? parsed.settlements
          : {},
      cachedAt:
        typeof parsed.cachedAt === 'number' ? parsed.cachedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

// biome-ignore lint/suspicious/noExplicitAny: generic queue payload normalization
function unwrapOutboxPayloads(payload: unknown): any[] {
  if (
    payload &&
    typeof payload === 'object' &&
    Array.isArray((payload as { items?: unknown }).items)
  ) {
    return (payload as { items: unknown[] }).items;
  }
  return Array.isArray(payload) ? payload : [payload];
}

export function getOutboxTickets(): Ticket[] {
  const items = getOutbox();
  const tickets: Ticket[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    if (item.type === 'buy' || item.type === 'buyMany') {
      const payloads = unwrapOutboxPayloads(item.payload);
      for (let idx = 0; idx < payloads.length; idx++) {
        const p = payloads[idx];
        if (!p || typeof p !== 'object') continue;
        const game: GameCode = p.game ?? 'mega645';
        // a corrupt createdAt must not throw (toISOString on an invalid date): this runs offline, inside render
        const createdMs = new Date(item.createdAt).getTime() || Date.now();
        const drawDate =
          p.draw_date ??
          p.slot?.date ??
          // the draw date is a Vietnam calendar day: a UTC date is yesterday for tickets made before 07:00
          vnDate(createdMs);
        const drawKey =
          p.draw_key ??
          p.slot?.key ??
          `${game}_${p.draw_id ?? p.slot?.expectedId ?? 'unknown'}`;
        const drawId = p.draw_id ?? p.slot?.expectedId ?? null;
        const drawTi = p.draw_ti ?? p.slot?.ti ?? 0;
        const drawAt =
          p.draw_at ??
          new Date(
            (p.slot?.drawAt ? new Date(p.slot.drawAt).getTime() : 0) ||
              createdMs,
          ).toISOString();
        const pick =
          p.pick ??
          (game === 'power655'
            ? { nums: [3, 14, 23, 37, 43, 52] }
            : { nums: [4, 12, 19, 25, 38, 44] });
        const stake = p.stake ?? 10_000;
        const fee = p.fee ?? 0;
        const note = p.note ?? null;
        const id =
          p.id ?? (payloads.length > 1 ? `${item.id}_${idx}` : item.id);

        tickets.push({
          id,
          game,
          draw_key: drawKey,
          draw_date: drawDate,
          draw_ti: drawTi,
          draw_id: drawId,
          draw_at: drawAt,
          pick,
          method: p.method ?? 'Chọn sẵn',
          stake,
          fee,
          confirmed_at: new Date(createdMs).toISOString(),
          actual_won: null,
          note,
        });
      }
    }
  }
  return tickets;
}

export function computeClaimWarning(
  ticket: Ticket,
  settlement?: Settlement,
  now: number | string = Date.now(),
): ClaimWarning | null {
  const hasSettlementWin =
    settlement &&
    (settlement.status === 'settled' || settlement.status === 'provisional') &&
    settlement.prize_label != null &&
    !/không trúng/i.test(settlement.prize_label) &&
    settlement.prize_rule !== 0;
  const hasActualWin = ticket.actual_won != null && ticket.actual_won > 0;

  if (!hasSettlementWin && !hasActualWin) return null;

  const todayStr =
    typeof now === 'string'
      ? now
      : vnDate(typeof now === 'number' ? now : Date.now());
  const deadlineStr = addDays(ticket.draw_date, 60);
  const daysLeft = Math.round(
    (Date.parse(deadlineStr) - Date.parse(todayStr)) / 86400_000,
  );

  if (daysLeft < 0) {
    return {
      daysLeft,
      isUrgent: true,
      isExpired: true,
      badgeText: 'Hạn lĩnh: đã quá hạn 60 ngày',
      badgeCls:
        'tag danger is-urgent claim-deadline claim-expire-badge claim-warning-badge',
    };
  }

  if (daysLeft === 0) {
    return {
      daysLeft,
      isUrgent: true,
      isExpired: false,
      badgeText: 'Hạn lĩnh: hôm nay là ngày cuối!',
      badgeCls:
        'tag danger is-urgent claim-deadline claim-expire-badge claim-warning-badge',
    };
  }

  if (daysLeft <= 14) {
    return {
      daysLeft,
      isUrgent: true,
      isExpired: false,
      badgeText: `Hạn lĩnh: còn ${daysLeft} ngày`,
      badgeCls:
        'tag danger is-urgent is-danger claim-deadline claim-expire-badge claim-warning-badge urgent',
    };
  }

  if (daysLeft <= 30) {
    return {
      daysLeft,
      isUrgent: false,
      isExpired: false,
      badgeText: `Hạn lĩnh: còn ${daysLeft} ngày`,
      badgeCls:
        'tag warning claim-deadline claim-expire-badge claim-warning-badge',
    };
  }

  // Days left > 30: displays standard claim deadline badge (without is-urgent or claim-warning-badge)
  return {
    daysLeft,
    isUrgent: false,
    isExpired: false,
    badgeText: `Hạn lĩnh: còn ${daysLeft} ngày`,
    badgeCls: 'tag claim-deadline claim-expire-badge',
  };
}

let activeFlushPromise: Promise<{ synced: number; remaining: number }> | null =
  null;

async function runFlushOutbox(
  // biome-ignore lint/suspicious/noExplicitAny: Supabase client
  supabaseClient: any,
  onItemSynced?: (item: OutboxItem) => void,
): Promise<{ synced: number; remaining: number }> {
  const items = getOutbox();
  if (items.length === 0) return { synced: 0, remaining: 0 };

  const remaining: OutboxItem[] = [];
  let synced = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || typeof item !== 'object') continue;
    try {
      if (item.type === 'buy' || item.type === 'buyMany') {
        const payload = unwrapOutboxPayloads(item.payload);
        // Format if items are BuyItems with slot
        // biome-ignore lint/suspicious/noExplicitAny: BuyItem or raw Ticket
        const rows = payload.map((p: any) => {
          if (p?.slot) {
            const game = p.game;
            const slot = p.slot;
            const owner = item.userId;
            const stake = Math.max(
              10000,
              Math.round((p.stake ?? 10000) / 10000) * 10000,
            );
            return {
              id: p.id ?? `${game}_${slot.key}_${owner}`,
              game,
              draw_key: slot.key,
              draw_date: slot.date,
              draw_ti: slot.ti,
              draw_id: slot.expectedId ?? null,
              draw_at: new Date(slot.drawAt).toISOString(),
              pick: p.pick,
              method: p.method ?? 'Tự chọn',
              stake,
              fee: p.fee ?? 0,
              note: p.note?.trim() || null,
            };
          }
          return p;
        });

        const { error } = await supabaseClient
          .from('vietlott_tickets')
          .insert(rows);
        if (error) {
          const isDuplicate =
            error.code === '23505' ||
            error.status === 409 ||
            /23505|duplicate/i.test(error.message ?? '') ||
            /23505|duplicate/i.test(String(error));
          if (!isDuplicate) throw error;
        }
      } else if (item.type === 'updateTicket') {
        const { id, patch } = item.payload;
        const { error } = await supabaseClient
          .from('vietlott_tickets')
          .update(patch)
          .eq('id', id);
        if (error) throw error;
      }
      synced++;
      onItemSynced?.(item);
    } catch (err: unknown) {
      // biome-ignore lint/suspicious/noExplicitAny: error extraction
      const errMsg = (err as any)?.message ?? String(err);
      // biome-ignore lint/suspicious/noExplicitAny: name check
      const errName = (err as any)?.name ?? '';
      const isNet =
        errName === 'AbortError' ||
        /failed to fetch|network|offline|abort|connection|timeout/i.test(
          errMsg,
        );
      if (isNet) {
        // Network cut mid-flush: retain current item and all remaining items in queue
        remaining.push(...items.slice(i));
        break;
      }
      // Non-network fatal errors: discard to prevent poison pill
      console.warn('Discarding non-retryable outbox item:', err);
    }
  }

  const s = getStorage();
  if (s) {
    try {
      if (remaining.length === 0) {
        s.removeItem(OUTBOX_QUEUE_KEY);
      } else {
        s.setItem(OUTBOX_QUEUE_KEY, JSON.stringify(remaining));
      }
    } catch {}
  }

  return { synced, remaining: remaining.length };
}

export async function flushOutbox(
  // biome-ignore lint/suspicious/noExplicitAny: Supabase client
  supabaseClient: any,
  onItemSynced?: (item: OutboxItem) => void,
): Promise<{ synced: number; remaining: number }> {
  if (activeFlushPromise) {
    return await activeFlushPromise;
  }
  activeFlushPromise = runFlushOutbox(supabaseClient, onItemSynced);
  try {
    return await activeFlushPromise;
  } finally {
    activeFlushPromise = null;
  }
}

export function registerOutboxAutoFlush(
  // biome-ignore lint/suspicious/noExplicitAny: Supabase client
  supabaseClient: any,
  onSynced?: () => void,
): () => void {
  if (typeof window === 'undefined') return () => {};

  let flushing = false;
  const handler = () => {
    if (flushing || navigator.onLine === false) return;
    flushing = true;
    void flushOutbox(supabaseClient)
      .then((res) => {
        if (res.synced > 0) onSynced?.();
      })
      .finally(() => {
        flushing = false;
      });
  };

  const onVisibility = () => {
    if (document.visibilityState === 'visible') handler();
  };

  window.addEventListener('online', handler);
  document.addEventListener('visibilitychange', onVisibility);

  if (navigator.onLine) {
    handler();
  }

  return () => {
    window.removeEventListener('online', handler);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
