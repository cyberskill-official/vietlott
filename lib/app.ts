// Browser-side data access (anon key + RLS) and the ticket ledger shared by the Today and Sổ vé pages.
import { createClient } from '@supabase/supabase-js';
import { derivePick, type GameCode, type Pick } from './picks.ts';
import { GAMES, GAME_ORDER, dataGameOf, expectedIdForSlot, pad, setBingoRefs, slotIndexOfDraw, slotOf, slotsBetween, vnDate, vnParts, type Slot } from './schedule.ts';
import type { PoolTicket } from './pool.ts';
import { DEFAULT_PLAN, expectedReturn, plannedSlots, settingsFor, type Jackpots, type Market, type PlanSettings, type SettingsHistory } from './planner.ts';

export const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

export type Settings = PlanSettings & { salt: string; avoidPopular: boolean; startDate: string | null; email: string | null; reminderMin: number };
export type Ticket = { id: string; game: GameCode; draw_key: string; draw_date: string; draw_ti: number; draw_id: number | null; draw_at: string; pick: Pick; method: string; stake: number; fee: number; confirmed_at: string; actual_won: number | null; pool_id: string | null };
export type Settlement = { ticket_id: string; status: 'open' | 'unverified' | 'provisional' | 'settled' | 'conflict'; prize_label: string | null; prize_rule: number | null; prize_after_tax: number | null };
export type LastDraw = { draw_id: number; draw_date: string };
export type DataGame = 'power655' | 'mega645' | 'lotto535' | 'max3d' | 'max3dpro' | 'bingo18';
export const DATA_GAMES: DataGame[] = ['power655', 'mega645', 'lotto535', 'max3d', 'max3dpro', 'bingo18'];

/** Signed-in, registered account; null for a guest (public dashboard only). */
export type User = { id: string; email: string };
export type Profile = { nickname: string | null; share_wins: boolean };
export type Pool = { id: string; name: string; invite_code: string; owner: string; tickets: PoolTicket[]; roster: { nickname: string; mine: boolean; joined_at: string }[] };
/** vietlott_community(date): aggregates only. Money fields are null until 3 people have bought. */
export type Covered = number[] | { nums: number[]; special: number[] };
export type Community = {
  members: number; players: number; active_today: number; tickets_today: number;
  lines_today: Partial<Record<GameCode, { lines: number; tickets: number; covered: Covered }>>;
  spent_total: number | null; spent_settled: number | null; returned_total: number | null; on_budget: { n: number; of: number } | null;
};
export type FeedItem = { key: string; kind: 'win' | 'draw'; nickname: string | null; game: GameCode; draw_id: number | null; prize_label: string | null; amount: number | null; at: string; numbers: any[] | null; cheers: number; mine: boolean };
export type Ctx = { user: User | null; profile: Profile; pools: Pool[]; community: Community; feed: FeedItem[]; settings: Settings; history: SettingsHistory; tickets: Ticket[]; settlements: Record<string, Settlement>; last: Partial<Record<DataGame, LastDraw>>; lastSync: string | null; signal: Signal; jackpotRuns: JackpotRun[] };
/** summary.jackpots of a crawl (see planner.ts Jackpots), ascending by time; empty until the crawler publishes them. */
export type JackpotRun = { at: number; jackpots: Jackpots; signal?: Signal | null; market?: Market | null; bingo?: { date: string; first_id: number } | null };
/** Published by scripts/methods.ts after each crawl. Max 3D+ follows Max 3D. null = no strategy passed, picks stay random. */
export type Signal = Record<'max3d' | 'max3dpro', { unit: number; weak: boolean; z: number; pooledZ: number | null; mean?: number } | null>
  & { lotto535?: { special: number; ratio: number } | null }; // least-picked Lotto 5/35 special number, used on split-draw tickets

async function q<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p; if (error) throw new Error(error.message); return data as T;
}

/** Auth is shared with other apps in the Supabase project, so "signed in" is not "registered here": registration = this tag in user_metadata. */
export const APP = 'vietlott';
const DEFAULT_SETTINGS: Settings = { salt: 'VF-2026', budget: 1_000_000, buyTime: '17:30', avoidPopular: true, startDate: null, email: null, reminderMin: 15, plan: DEFAULT_PLAN };

/** Everything a page needs, in one round of parallel requests. Guests (or accounts not registered here) get only the public part. */
export async function loadCtx(): Promise<Ctx> {
  const { data: { session } } = await supabase.auth.getSession();
  let user = null as null | { id: string; email?: string; user_metadata?: Record<string, unknown> };
  if (session) {
    ({ data: { user } } = await supabase.auth.getUser());
    if (!user) await supabase.auth.signOut(); // cached session of a deleted/revoked account: continue as a guest
  }
  const me = user?.user_metadata?.app === APP ? user : null;
  const today = vnDate(Date.now());
  const pub = Promise.all([
    q(supabase.from('vietlott_sync_runs').select('ran_at').order('id', { ascending: false }).limit(1)),
    q(supabase.from('vietlott_sync_runs').select('signal:summary->signal').not('summary->signal', 'is', null).order('id', { ascending: false }).limit(1)),
    // ponytail: last 1000 crawls with jackpots (≈ 11 months at 3/day); older released draws would show as "không chơi" again.
    q(supabase.from('vietlott_sync_runs').select('ran_at,jackpots:summary->jackpots,signal:summary->signal,market:summary->market,bingo:summary->bingo_ref').not('summary->jackpots', 'is', null).order('id', { ascending: false }).limit(1000)),
    q(supabase.rpc('vietlott_community', { p_date: today })),
    q(supabase.rpc('vietlott_feed', { p_limit: 6 })),
    Promise.all(DATA_GAMES.map((g) => q(supabase.from('vietlott_draws').select('draw_id,draw_date').eq('game', g).neq('status', 'conflict').order('draw_id', { ascending: false }).limit(1)))),
  ]);
  let srow: any = null;
  if (me) {
    srow = await q(supabase.from('vietlott_settings').select('*').maybeSingle());
    if (!srow) { // two pages (or React strict mode) can race here: DO NOTHING on conflict, then read whichever row won
      await q(supabase.from('vietlott_settings').upsert({ owner: me.id, email: me.email, start_date: today }, { onConflict: 'owner', ignoreDuplicates: true }));
      srow = await q(supabase.from('vietlott_settings').select('*').single());
    }
  }
  const mine = me ? Promise.all([
    q(supabase.from('vietlott_tickets').select('*').order('draw_at', { ascending: false })),
    q(supabase.from('vietlott_settlements').select('*')),
    q(supabase.from('vietlott_settings_history').select('effective_from,settings').order('effective_from')),
    q(supabase.from('vietlott_profiles').select('nickname,share_wins').maybeSingle()),
    // Pools with their contributed tickets and members (usually 0 or 1 pool: one rpc pair each).
    q(supabase.from('vietlott_pools').select('id,name,invite_code,owner').order('created_at')).then((ps) => Promise.all((ps as Pool[]).map(async (x) => ({
      ...x, tickets: await q(supabase.rpc('vietlott_pool_tickets', { p_pool: x.id })) as PoolTicket[],
      roster: await q(supabase.rpc('vietlott_pool_roster', { p_pool: x.id })) as Pool['roster'],
    })))),
  ]) : Promise.resolve([[], [], [], null, []] as const);
  const [[runs, sig, jruns, community, feed, lasts], [tickets, settlements, history, profile, pools]] = await Promise.all([pub, mine]);
  setBingoRefs((jruns as any[]).flatMap((r) => (r.bingo ? [{ date: r.bingo.date, firstId: r.bingo.first_id }] : [])));
  const s = srow as Record<string, any> | null;
  const settings = s ? { salt: s.salt, budget: s.budget, buyTime: String(s.buy_time).slice(0, 5), avoidPopular: s.avoid_popular, startDate: s.start_date, email: s.email, reminderMin: s.reminder_min, plan: s.plan } : DEFAULT_SETTINGS;
  let hist = history as SettingsHistory;
  if (me && !hist.length) { await saveHistory(settings, settings.startDate ?? today); hist = [{ effective_from: settings.startDate ?? today, settings: planPart(settings) }]; }
  return {
    user: me ? { id: me.id, email: me.email ?? '' } : null,
    profile: (profile as Profile | null) ?? { nickname: null, share_wins: false },
    pools: pools as Pool[], community: community as Community, feed: feed as FeedItem[],
    settings, history: hist,
    tickets: tickets as Ticket[],
    settlements: Object.fromEntries((settlements as Settlement[]).map((x) => [x.ticket_id, x])),
    last: Object.fromEntries(DATA_GAMES.map((g, i) => [g, (lasts[i] as LastDraw[])[0]]).filter(([, v]) => v)),
    lastSync: (runs as any[])[0]?.ran_at ?? null,
    signal: (sig as any[])[0]?.signal ?? { max3d: null, max3dpro: null },
    jackpotRuns: (jruns as any[]).map((r) => ({ at: Date.parse(r.ran_at), jackpots: r.jackpots as Jackpots, signal: r.signal ?? null, market: r.market ?? null })).reverse(),
  };
}

const planPart = (s: PlanSettings): PlanSettings => ({ budget: s.budget, buyTime: s.buyTime, plan: s.plan });
/** Month -> plan settings in force, from the saved history (past months never re-plan). */
export const planFor = (ctx: Ctx) => (y: number, m: number) => settingsFor(ctx.history, y, m, ctx.settings);
/** Jackpots in force at a moment: the latest crawl at or before it (for a future draw, the current ones); null before any crawl published them. */
/** With the units-digit signal on, the 3rd digit hits at the observed rate instead of 10%, so fixed prizes return mean / 10% more. */
const boostOf = (sg: Signal | null | undefined) => { const b = (x?: { mean?: number } | null) => (x?.mean ? x.mean / 0.1 : 1); return sg ? { max3d: b(sg.max3d), max3dplus: b(sg.max3d), max3dpro: b(sg.max3dpro) } : null; };
export const jackpotsAt = (ctx: Ctx) => (ms: number): Jackpots | null => { const r = ctx.jackpotRuns; for (let i = r.length - 1; i >= 0; i--) if (r[i].at <= ms) return { ...r[i].jackpots, at: r[i].at, market: r[i].market, boost: boostOf(r[i].signal) }; return null; };
/** Record the plan settings as in force from a date (upsert: one row per day). */
export async function saveHistory(s: PlanSettings, from: string) {
  const { error } = await supabase.from('vietlott_settings_history').upsert({ effective_from: from, settings: planPart(s) }, { onConflict: 'owner,effective_from' });
  if (error) throw new Error(error.message);
}

/** Next planned slot per game with its fixed pick, sorted by sale close (the Today list). */
export function todayRows(ctx: Ctx, now: number) {
  const rows: { game: GameCode; slot: Slot; pick: Pick; method: string; rtp: number; ticket: Ticket | null; jackpots: Jackpots | null }[] = [];
  const jk = jackpotsAt(ctx);
  for (const g of GAME_ORDER) {
    const all = plannedSlots(g, vnDate(now), vnDate(now + 45 * 86400_000), planFor(ctx), jk);
    // Keep a slot bought today on screen until its draw, so the purchase (and Hoàn tác before close) stays visible.
    const first = all.find((s) => s.drawAt > now && (s.closeAt > now || ticketFor(ctx, g, s.key)));
    if (!first) continue;
    for (const slot of all.filter((s) => s.drawAt === first.drawAt)) { // one row per ticket: a split draw has several
      if (g !== 'bingo18') slot.expectedId = expectedIdForSlot(g, slot.date, slot.ti, lastOf(ctx, g));
      const fam = g === 'max3d' || g === 'max3dplus' || g === 'max3dpro';
      const sg = fam ? ctx.signal[g === 'max3dpro' ? 'max3dpro' : 'max3d'] : null;
      const sp = slot.split ? ctx.signal.lotto535 ?? null : null; // split draw: prizes are shared, so the least-picked special number
      const pick = derivePick(g, slot.key, { salt: ctx.settings.salt, avoidPopular: ctx.settings.avoidPopular, hotUnit: sg?.unit ?? null, special: sp?.special ?? null });
      const method = sg ? `Đuôi ${sg.unit} theo tín hiệu chữ số hàng đơn vị${sg.weak ? ' (tín hiệu yếu)' : ''}`
        : g === 'bingo18' ? 'Cược “1 số”, cửa hoàn trả cao nhất của Bingo18'
        : sp ? `Kỳ chia giải: số đặc biệt ${pad(sp.special)} là số ít người đánh nhất (${fmtPct(sp.ratio)} mức trung bình), trúng thì được chia phần lớn hơn`
        : 'Ngẫu nhiên' + ((g === 'power655' || g === 'mega645') && ctx.settings.avoidPopular ? ', tránh bộ số phổ biến' : '');
      const rtp = expectedReturn(g, jk(slot.closeAt), slot.split);
      rows.push({ game: g, slot, pick, method, rtp, ticket: ticketFor(ctx, g, slot.key), jackpots: jk(slot.closeAt) });
    }
  }
  return rows.sort((a, b) => a.slot.closeAt - b.slot.closeAt);
}

const lastOf = (ctx: Ctx, g: GameCode) => { const l = ctx.last[dataGameOf(g) as DataGame]; return l ? { id: l.draw_id, date: l.draw_date } : null; };
export const ticketFor = (ctx: Ctx, game: GameCode, key: string) => ctx.tickets.find((t) => t.game === game && t.draw_key === key) ?? null;

/** Ticket ids carry the owner: `${game}_${key}` alone is a global primary key, so a second person could not buy the same draw. */
/** Paying through MoMo adds 3% to the ticket price; other ways to pay are taken as free. Chosen per purchase. */
export const MOMO_FEE_PCT = 3;
/** The payment choice to offer first: the one used for the latest purchase (MoMo when it carried a fee). */
export const lastPaidByMomo = (ctx: Ctx) => { const t = ctx.tickets.reduce<Ticket | null>((a, x) => (!a || x.confirmed_at > a.confirmed_at ? x : a), null); return !!t && (t.fee ?? 0) > 0; };
/** stake: ticket price (Max 3D family and Bingo18: any multiple of 10.000 đ); feePct: the fee of this purchase, stored per ticket. */
export async function buy(owner: string, game: GameCode, slot: Slot, pick: Pick, method: string, stake: number = GAMES[game].stake, feePct = 0) {
  return buyMany(owner, [{ game, slot, pick, method, stake }], feePct);
}
/** Several tickets in one insert (a split draw's lines): all are recorded or none. */
export async function buyMany(owner: string, items: { game: GameCode; slot: Slot; pick: Pick; method: string; stake?: number }[], feePct = 0) {
  const { error } = await supabase.from('vietlott_tickets').insert(items.map(({ game, slot, pick, method, stake = GAMES[game].stake }) => {
    stake = Math.max(10000, Math.round(stake / 10000) * 10000);
    return { id: `${game}_${slot.key}_${owner}`, game, draw_key: slot.key, draw_date: slot.date, draw_ti: slot.ti, draw_id: slot.expectedId ?? null,
      draw_at: new Date(slot.drawAt).toISOString(), pick, method, stake, fee: Math.round(stake * feePct / 100) };
  }));
  if (error) throw new Error(error.message);
}
/** Contribute a bought ticket to one of my pools (null = take it back). Postgres refuses after sale close. */
export async function setPool(id: string, pool: string | null) {
  const { error } = await supabase.from('vietlott_tickets').update({ pool_id: pool }).eq('id', id);
  if (error) throw new Error(error.message);
}
export async function cheer(key: string, on: boolean) {
  const { error } = on ? await supabase.from('vietlott_reactions').insert({ key }) : await supabase.from('vietlott_reactions').delete().eq('key', key);
  if (error) throw new Error(error.message);
}
export async function undoMany(ids: string[]) {
  const { error, count } = await supabase.from('vietlott_tickets').delete({ count: 'exact' }).in('id', ids);
  if (error) throw new Error(error.message);
  if (!count) throw new Error('Đã qua giờ khóa, không hoàn tác được.');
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
    cost += t.stake + (t.fee ?? 0); actual += got; n[status]++;
    rows.push({ kind: 'ticket', at, t, status, label: s?.prize_label ?? null, got });
  }
  const first = ctx.tickets.map((t) => t.confirmed_at).sort()[0];
  const from = ctx.settings.startDate ?? (first ? vnDate(Date.parse(first)) : vnDate(now));
  for (const g of GAME_ORDER) for (const slot of plannedSlots(g, from, vnDate(now), planFor(ctx), jackpotsAt(ctx))) {
    if (slot.closeAt > now || slot.released || ticketFor(ctx, g, slot.key)) continue;
    if (g !== 'bingo18') slot.expectedId = expectedIdForSlot(g, slot.date, slot.ti, lastOf(ctx, g));
    n.skipped++; rows.push({ kind: 'skipped', at: slot.drawAt, game: g, slot });
  }
  rows.sort((a, b) => b.at - a.at);
  return { rows, cost, actual, net: actual - cost, n };
}

// ---- formatting
export const fmtVN = (ms: number, sec = false) => { const p = vnParts(ms); return `${pad(p.d)}/${pad(p.m)}/${p.y} ${pad(p.h)}:${pad(p.mi)}${sec ? ':' + pad(p.s) : ''}`; };
export const fmtTime = (ms: number) => fmtVN(ms).slice(11);
export const fmtMoney = (v: number | null) => (v == null ? '—' : (v < 0 ? '−' : '') + Math.round(Math.abs(v)).toLocaleString('vi-VN') + '\u00a0đ'); // no-break space: "đ" never wraps alone
export const fmtId = (g: GameCode, id: number | null | undefined) => (id == null ? '?' : '#' + (g === 'bingo18' ? id : String(id).padStart(5, '0')));
export const fmtTy = (v: number) => (v / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' tỷ';
export const fmtPct = (r: number) => (r * 100).toFixed(1).replace('.', ',') + '%';
/** "Jackpot 45 tỷ" / "Jackpot 1: 45 tỷ, Jackpot 2: 3,2 tỷ", or null when no jackpot of the game is known. */
export function jackpotText(g: GameCode, jk: Jackpots | null | undefined) {
  if (g === 'power655' && jk?.power655) { const { jackpot1: a, jackpot2: b } = jk.power655; return a == null ? null : `Jackpot 1: ${fmtTy(a)}` + (b == null ? '' : `, Jackpot 2: ${fmtTy(b)}`); }
  const j = g === 'mega645' ? jk?.mega645?.jackpot : g === 'lotto535' ? jk?.lotto535?.jackpot : null;
  return j == null ? null : `Jackpot ${fmtTy(j)}`;
}
export function countdown(ms: number) {
  if (ms <= 0) return 'hết hạn';
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return `${d} ngày ${h} giờ ${m} phút`;
  if (h) return `${h} giờ ${m} phút ${s % 60} giây`;
  return `${m} phút ${s % 60} giây`;
}
export function pickText(p: Pick) {
  if ('nums' in p) return p.nums.map(pad).join(' ') + (p.special != null ? ` ĐB ${pad(p.special)}` : '');
  if ('num' in p) return p.num;
  if ('a' in p) return `${p.a} ${p.b}`;
  return `1 số: ${p.bet.num}`;
}
export const STATUS_WORD: Record<string, string> = {
  open: 'chờ quay', unverified: 'đã quay, chưa có kết quả', provisional: 'tạm tính', settled: 'đã có kết quả', conflict: 'đang xác minh kết quả', skipped: 'không chơi',
};

// ---- results (Kết quả) and manual entry
/** Canonical numbers (same format as vietlott_draws.numbers) from typed text, or null if malformed. Port of ui.js parseResult. */
export function parseResult(g: DataGame, text: string): (number | string)[] | null {
  const t = text.trim().split(/[\s,;-]+/).filter(Boolean); const v = t.map(Number);
  const uniq = (a: number[]) => new Set(a).size === a.length; const inR = (a: number[], lo: number, hi: number) => a.every((x) => Number.isInteger(x) && x >= lo && x <= hi);
  const asc = (a: number[]) => a.slice().sort((x, y) => x - y);
  if (g === 'power655') return v.length === 7 && uniq(v.slice(0, 6)) && inR(v, 1, 55) && !v.slice(0, 6).includes(v[6]) ? [...asc(v.slice(0, 6)), v[6]] : null;
  if (g === 'mega645') return v.length === 6 && uniq(v) && inR(v, 1, 45) ? asc(v) : null;
  if (g === 'lotto535') return v.length === 6 && uniq(v.slice(0, 5)) && inR(v.slice(0, 5), 1, 35) && inR([v[5]], 1, 12) ? [...asc(v.slice(0, 5)), v[5]] : null;
  if (g === 'bingo18') return v.length === 3 && inR(v, 1, 6) ? v : null;
  return t.length === 20 && t.every((x) => /^\d{3}$/.test(x)) ? t : null; // max3d / max3dpro: DB×2, Nhất×4, Nhì×6, Ba×8
}
export function resText(g: DataGame, r: any[]) {
  if (g === 'power655') return r.slice(0, 6).map(pad).join(' ') + ' và ' + pad(r[6]);
  if (g === 'mega645') return r.map(pad).join(' ');
  if (g === 'lotto535') return r.slice(0, 5).map(pad).join(' ') + ' và ĐB ' + pad(r[5]);
  if (g === 'bingo18') return `${r.join(' ')} (tổng ${r[0] + r[1] + r[2]})`;
  return `ĐB ${r.slice(0, 2).join(' ')}; Nhất ${r.slice(2, 6).join(' ')}; Nhì ${r.slice(6, 12).join(' ')}; Ba ${r.slice(12).join(' ')}`;
}
export const RESULT_HINT: Record<DataGame, string> = {
  power655: '6 số rồi số đặc biệt: 06 20 34 41 49 52 36', mega645: '6 số: 01 10 37 38 39 45', lotto535: '5 số rồi số đặc biệt (1 đến 12): 06 10 23 25 33 05',
  max3d: '20 bộ ba số theo thứ tự Đặc biệt (2), Nhất (4), Nhì (6), Ba (8); Max 3D+ dùng chung', max3dpro: '20 bộ ba số theo thứ tự Đặc biệt (2), Nhất (4), Nhì (6), Ba (8)', bingo18: '3 số từ 1 đến 6: 2 4 6',
};
export const MANUAL_SOURCES = ['official:vietlott.vn', 'official:vietlott-sms', 'manual', 'press'] as const;

/** Scheduled draws already drawn with no usable result, newest first (non-Bingo games). */
export function missingDraws(g: Exclude<DataGame, 'bingo18'>, last: LastDraw | undefined, now: number) {
  if (!last) return [];
  const lastAt = slotOf(g, last.draw_date, slotIndexOfDraw(g, last.draw_id)).drawAt; let id = last.draw_id;
  return slotsBetween(g, last.draw_date, vnDate(now)).filter((s) => s.drawAt > lastAt && s.drawAt <= now).map((s) => ({ ...s, expectedId: ++id })).reverse();
}

// ---- settings / backup / calendar
export function icsText(s: { buyTime: string; email: string | null }, reminderMin: number) {
  const [bh, bm] = s.buyTime.split(':').map(Number); const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vietlott Fortune//VI', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Vietlott Fortune', 'X-WR-TIMEZONE:Asia/Ho_Chi_Minh',
    'BEGIN:VEVENT', 'UID:vietlott-fortune-daily@vietlott-fortune', `DTSTAMP:${stamp}`, `DTSTART;TZID=Asia/Ho_Chi_Minh:20261108T${pad(bh)}${pad(bm)}00`, 'DURATION:PT15M', 'RRULE:FREQ=DAILY',
    'SUMMARY:Mua vé Vietlott (xem Vietlott Fortune)', 'DESCRIPTION:Mở Vietlott Fortune\\, mua đúng các vé trong kế hoạch hôm nay và bấm Đã mua. Các trò 18:00 khóa bán 17:45\; Lotto 5/35 21:00 khóa bán 20:30.',
    'URL:https://vietlott.cyberskill.world',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Mua vé Vietlott', `TRIGGER:-PT${reminderMin}M`, 'END:VALARM'];
  if (s.email) lines.push('BEGIN:VALARM', 'ACTION:EMAIL', 'SUMMARY:Mua vé Vietlott', 'DESCRIPTION:Mở Vietlott Fortune và mua các vé trong kế hoạch hôm nay.', `ATTENDEE:mailto:${s.email}`, `TRIGGER:-PT${reminderMin}M`, 'END:VALARM');
  lines.push('END:VEVENT', 'END:VCALENDAR'); return lines.join('\r\n');
}
export function download(name: string, text: string, type: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
