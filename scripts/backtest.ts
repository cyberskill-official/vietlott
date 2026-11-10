// "Nếu 2 năm qua chơi theo từng kiểu": replay each strategy on the real draws (lib/backtest.ts) and merge the result into the
// latest vietlott_sync_runs row as summary.backtest (Phương pháp reads the newest one). Weekly in maintenance.yml.
// Env: SUPABASE_URL, SUPABASE_SERVICE_KEY.  Run: node scripts/backtest.ts [--dry-run]
import { backtest, type BtDraw } from '../lib/backtest.ts';
import { vnParts } from '../lib/schedule.ts';

const url = process.env.SUPABASE_URL + '/rest/v1/'; const key = process.env.SUPABASE_SERVICE_KEY!;
const h = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
async function get(path: string) { const r = await fetch(url + path, { headers: h }); if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`); return r.json(); }

// The last 24 complete months, from the first full month of Bingo18 data (2025-01: the data starts on 2024-12-03).
const p = vnParts(Date.now()), months: [number, number][] = [], ym = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;
for (let y = p.y, m = p.m, i = 0; i < 24; i++) { if (--m === 0) { y--; m = 12; } if (ym(y, m) < '2025-01') break; months.unshift([y, m]); }
const from = `${months[0][0]}-${String(months[0][1]).padStart(2, '0')}-01`;
const toLast = months[months.length - 1], to = `${toLast[0]}-${String(toLast[1]).padStart(2, '0')}`;

/** A game's usable draws from a week before the period (jackpot lookups), ascending; keyset pages of 1000. */
async function draws(game: string): Promise<BtDraw[]> {
  const out: BtDraw[] = [], since = new Date(Date.parse(from) - 7 * 86400_000).toISOString().slice(0, 10);
  for (let after = 0; ; ) {
    const page = await get(`vietlott_draws?select=draw_id,draw_date,draw_at,numbers,jackpot,prizes&game=eq.${game}&status=neq.conflict&draw_date=gte.${since}&draw_id=gt.${after}&order=draw_id&limit=1000`);
    for (const r of page) out.push({ ...r, draw_at: Date.parse(r.draw_at) });
    if (page.length < 1000) return out.sort((a, b) => a.draw_at - b.draw_at);
    after = page[page.length - 1].draw_id;
  }
}

const t0 = Date.now();
const games = ['power655', 'mega645', 'lotto535', 'max3d', 'max3dpro', 'bingo18'] as const;
const all: Record<string, BtDraw[]> = Object.fromEntries(await Promise.all(games.map(async (g) => [g, await draws(g)])));
const [last] = await get('vietlott_sync_runs?select=id,summary&order=id.desc&limit=1');
const market = last.summary.market ?? null, special = last.summary.signal?.lotto535?.special ?? null;
const budget = 1_000_000, buyTime = '17:30';
const r = backtest(all, months, ['return', 'steady', 'jackpot'], budget, buyTime, market, special);
const out = { from, to, months: months.length, budget, buyTime, ...r, computedAt: new Date().toISOString() };
console.log(`${months.length} months ${from} → ${to}, ${Object.values(all).reduce((a, x) => a + x.length, 0)} draws, ${r.splitDays} split days, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
for (const [s, x] of Object.entries(r.results)) console.log(s, `${x.tickets} vé, chi ${x.spent.toLocaleString('vi-VN')}, nhận ${x.got.toLocaleString('vi-VN')} (${(x.got / x.spent * 100).toFixed(1)}%, kỳ vọng ${(x.expected / x.spent * 100).toFixed(1)}%), lớn nhất ${x.best ? `${x.best.label} ${x.best.game} ${x.best.date} ${x.best.amount.toLocaleString('vi-VN')}` : '—'}`);

if (!process.argv.includes('--dry-run')) {
  const res = await fetch(`${url}vietlott_sync_runs?id=eq.${last.id}`, { method: 'PATCH', headers: { ...h, Prefer: 'return=minimal' }, body: JSON.stringify({ summary: { ...last.summary, backtest: out } }) });
  if (!res.ok) throw new Error(`sync_runs patch: ${res.status} ${await res.text()}`);
  console.log(`merged into sync_runs #${last.id}`);
}
