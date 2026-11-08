// Browser-side data access (anon key + RLS) and the ticket ledger shared by the Today and Sổ vé pages.
import { createClient } from '@supabase/supabase-js';
import { derivePick, type GameCode, type Pick } from './picks.ts';
import { GAMES, GAME_ORDER, dataGameOf, expectedIdForSlot, pad, slotIndexOfDraw, slotOf, slotsBetween, vnDate, vnParts, type Slot } from './schedule.ts';
import { plannedSlots, type PlanSettings } from './planner.ts';

export const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

export type Settings = PlanSettings & { salt: string; avoidPopular: boolean; startDate: string | null; email: string | null };
export type Ticket = { id: string; game: GameCode; draw_key: string; draw_date: string; draw_ti: number; draw_id: number | null; draw_at: string; pick: Pick; method: string; stake: number; confirmed_at: string; actual_won: number | null };
export type Settlement = { ticket_id: string; status: 'open' | 'unverified' | 'provisional' | 'settled' | 'conflict'; prize_label: string | null; prize_rule: number | null; prize_after_tax: number | null };
export type LastDraw = { draw_id: number; draw_date: string };
type DataGame = 'power655' | 'mega645' | 'lotto535' | 'max3d' | 'max3dpro' | 'bingo18';
const DATA_GAMES: DataGame[] = ['power655', 'mega645', 'lotto535', 'max3d', 'max3dpro', 'bingo18'];

export type Ctx = { settings: Settings; tickets: Ticket[]; settlements: Record<string, Settlement>; last: Partial<Record<DataGame, LastDraw>>; conflicts: Record<string, number>; lastSync: string | null; hotUnit: number | null };

async function q<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p; if (error) throw new Error(error.message); return data as T;
}

/** Everything a page needs, in one round of parallel requests. Creates the settings row on first sign-in. */
export async function loadCtx(): Promise<Ctx> {
  const { data: { user } } = await supabase.auth.getUser();
  let srow = await q(supabase.from('vietlott_settings').select('*').maybeSingle());
  if (!srow) srow = await q(supabase.from('vietlott_settings').insert({ email: user?.email, start_date: vnDate(Date.now()) }).select().single());
  const [tickets, settlements, conflicts, runs, ...lasts] = await Promise.all([
    q(supabase.from('vietlott_tickets').select('*').order('draw_at', { ascending: false })),
    q(supabase.from('vietlott_settlements').select('*')),
    q(supabase.from('vietlott_draws').select('game').eq('status', 'conflict')),
    q(supabase.from('vietlott_sync_runs').select('ran_at,summary').order('id', { ascending: false }).limit(1)),
    ...DATA_GAMES.map((g) => q(supabase.from('vietlott_draws').select('draw_id,draw_date').eq('game', g).neq('status', 'conflict').order('draw_id', { ascending: false }).limit(1))),
  ]);
  const s = srow as unknown as Record<string, any>;
  const signal = (runs as any[])[0]?.summary?.signal;
  return {
    settings: { salt: s.salt, budget: s.budget, buyTime: String(s.buy_time).slice(0, 5), avoidPopular: s.avoid_popular, startDate: s.start_date, email: s.email, plan: s.plan },
    tickets: tickets as Ticket[],
    settlements: Object.fromEntries((settlements as Settlement[]).map((x) => [x.ticket_id, x])),
    last: Object.fromEntries(DATA_GAMES.map((g, i) => [g, (lasts[i] as LastDraw[])[0]]).filter(([, v]) => v)),
    conflicts: (conflicts as { game: string }[]).reduce<Record<string, number>>((a, r) => ((a[r.game] = (a[r.game] ?? 0) + 1), a), {}),
    lastSync: (runs as any[])[0]?.ran_at ?? null,
    // ponytail: until the crawler publishes summary.signal (M4), use the 2026-11-07 backtest result: units digit 6 is active for the Max 3D family.
    hotUnit: signal ? (signal.max3d_units ?? null) : 6,
  };
}

/** Next planned slot per game with its fixed pick, sorted by sale close (the Today list). */
export function todayRows(ctx: Ctx, now: number) {
  const rows: { game: GameCode; slot: Slot; pick: Pick; method: string; ticket: Ticket | null }[] = [];
  for (const g of GAME_ORDER) {
    const all = plannedSlots(g, vnDate(now), vnDate(now + 45 * 86400_000), ctx.settings);
    // Keep a slot bought today on screen until its draw, so the purchase (and Hoàn tác before close) stays visible.
    const slot = all.find((s) => s.drawAt > now && (s.closeAt > now || ticketFor(ctx, g, s.key)));
    if (!slot) continue;
    if (g !== 'bingo18') slot.expectedId = expectedIdForSlot(g, slot.date, slot.ti, lastOf(ctx, g));
    const fam = g === 'max3d' || g === 'max3dplus' || g === 'max3dpro';
    const pick = derivePick(g, slot.key, { salt: ctx.settings.salt, avoidPopular: ctx.settings.avoidPopular, hotUnit: fam ? ctx.hotUnit : null });
    const method = fam && ctx.hotUnit != null ? `Đuôi ${ctx.hotUnit} theo tín hiệu chữ số hàng đơn vị${g === 'max3dpro' ? '' : ' (tín hiệu yếu)'}`
      : g === 'bingo18' ? 'Cược “1 số” (hoàn trả cao nhất)'
      : 'Ngẫu nhiên có mã kiểm tra' + ((g === 'power655' || g === 'mega645') && ctx.settings.avoidPopular ? ', tránh bộ số phổ biến' : '');
    rows.push({ game: g, slot, pick, method, ticket: ticketFor(ctx, g, slot.key) });
  }
  return rows.sort((a, b) => a.slot.closeAt - b.slot.closeAt);
}

const lastOf = (ctx: Ctx, g: GameCode) => { const l = ctx.last[dataGameOf(g) as DataGame]; return l ? { id: l.draw_id, date: l.draw_date } : null; };
export const ticketFor = (ctx: Ctx, game: GameCode, key: string) => ctx.tickets.find((t) => t.game === game && t.draw_key === key) ?? null;

export async function buy(game: GameCode, slot: Slot, pick: Pick, method: string) {
  const { error } = await supabase.from('vietlott_tickets').insert({
    id: `${game}_${slot.key}`, game, draw_key: slot.key, draw_date: slot.date, draw_ti: slot.ti, draw_id: slot.expectedId ?? null,
    draw_at: new Date(slot.drawAt).toISOString(), pick, method, stake: GAMES[game].stake,
  });
  if (error) throw new Error(error.message);
}
export async function undo(id: string) {
  const { error, count } = await supabase.from('vietlott_tickets').delete({ count: 'exact' }).eq('id', id);
  if (error) throw new Error(error.message);
  if (!count) throw new Error('Đã qua giờ khóa, không hoàn tác được.');
}

export type LedgerRow =
  | { kind: 'ticket'; at: number; t: Ticket; status: Settlement['status']; label: string | null; got: number }
  | { kind: 'skipped'; at: number; game: GameCode; slot: Slot };

/** Purchases with their settlement, plus planned slots that closed without a purchase ("không chơi", derived, cost 0). */
export function ledger(ctx: Ctx, now: number) {
  const rows: LedgerRow[] = []; let cost = 0, actual = 0;
  const n = { open: 0, unverified: 0, provisional: 0, settled: 0, conflict: 0, skipped: 0 };
  for (const t of ctx.tickets) {
    const s = ctx.settlements[t.id]; const at = Date.parse(t.draw_at);
    const status = s?.status ?? (at > now ? 'open' : 'unverified');
    let got = 0;
    if (s && (status === 'settled' || status === 'provisional')) got = s.prize_rule == null ? t.actual_won ?? 0 : t.actual_won ?? s.prize_after_tax ?? 0;
    cost += t.stake; actual += got; n[status]++;
    rows.push({ kind: 'ticket', at, t, status, label: s?.prize_label ?? null, got });
  }
  const first = ctx.tickets.map((t) => t.confirmed_at).sort()[0];
  const from = ctx.settings.startDate ?? (first ? vnDate(Date.parse(first)) : vnDate(now));
  for (const g of GAME_ORDER) for (const slot of plannedSlots(g, from, vnDate(now), ctx.settings)) {
    if (slot.closeAt > now || ticketFor(ctx, g, slot.key)) continue;
    if (g !== 'bingo18') slot.expectedId = expectedIdForSlot(g, slot.date, slot.ti, lastOf(ctx, g));
    n.skipped++; rows.push({ kind: 'skipped', at: slot.drawAt, game: g, slot });
  }
  rows.sort((a, b) => b.at - a.at);
  return { rows, cost, actual, net: actual - cost, n };
}

/** Per data game: last known draw and how many scheduled draws since then still have no result (handoff §4.5). */
export function syncState(ctx: Ctx, now: number) {
  return DATA_GAMES.map((g) => {
    const l = ctx.last[g]; let missing = 0;
    if (l && g !== 'bingo18') {
      const lastAt = slotOf(g, l.draw_date, slotIndexOfDraw(g, l.draw_id)).drawAt;
      missing = slotsBetween(g, l.draw_date, vnDate(now)).filter((s) => s.drawAt > lastAt && s.drawAt <= now).length;
    }
    return { game: g, last: l, missing, conflicts: ctx.conflicts[g] ?? 0 };
  });
}

// ---- formatting
export const fmtVN = (ms: number, sec = false) => { const p = vnParts(ms); return `${pad(p.d)}/${pad(p.m)}/${p.y} ${pad(p.h)}:${pad(p.mi)}${sec ? ':' + pad(p.s) : ''}`; };
export const fmtTime = (ms: number) => fmtVN(ms).slice(11);
export const fmtMoney = (v: number | null) => (v == null ? '—' : (v < 0 ? '−' : '') + Math.round(Math.abs(v)).toLocaleString('vi-VN') + ' đ');
export const fmtId = (g: GameCode, id: number | null | undefined) => (id == null ? '?' : '#' + (g === 'bingo18' ? id : String(id).padStart(5, '0')));
export function countdown(ms: number) {
  if (ms <= 0) return 'hết hạn';
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return `${d} ngày ${h} giờ`;
  if (h) return `${h} giờ ${pad(m)} phút`;
  return `${m}:${pad(s % 60)}`;
}
export function pickText(p: Pick) {
  if ('nums' in p) return p.nums.map(pad).join(' ') + (p.special != null ? ` ĐB ${pad(p.special)}` : '');
  if ('num' in p) return p.num;
  if ('a' in p) return `${p.a} ${p.b}`;
  return `1 số: ${p.bet.num}`;
}
export const STATUS_WORD: Record<string, string> = {
  open: 'chờ quay', unverified: 'đã quay, chưa có kết quả', provisional: 'tạm tính (1 nguồn)', settled: 'đã quyết toán', conflict: 'nguồn mâu thuẫn', skipped: 'không chơi',
};
