// "Nếu 2 năm qua chơi theo từng kiểu": replay each strategy on the real draws (lib/backtest.ts) and merge the result into the
// latest vietlott_sync_runs row as summary.backtest (Phương pháp reads the newest one). Weekly in maintenance.yml.
// Env: SUPABASE_URL, SUPABASE_SERVICE_KEY.  Run: node scripts/backtest.ts [--dry-run]
import { type BtDraw, backtest } from '../lib/backtest.ts';
import { vnParts } from '../lib/schedule.ts';
import { requireSupaEnv } from './env.ts';

const isDryRun = process.argv.includes('--dry-run');
const supa = requireSupaEnv('node scripts/backtest.ts', {
  allowAnonRead: isDryRun,
});
const url = `${supa.url}/rest/v1/`;
const key = supa.key;
const h = {
  apikey: key,
  Authorization: `Bearer ${key}`,
  'Content-Type': 'application/json',
};
async function get(path: string) {
  const r = await fetch(url + path, { headers: h });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
}

// The last 24 complete months (Bingo18 data starts on 2022-09-10, so every month from 2022-10 is complete).
const p = vnParts(Date.now()),
  months: [number, number][] = [],
  ym = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;
for (let y = p.y, m = p.m, i = 0; i < 24; i++) {
  if (--m === 0) {
    y--;
    m = 12;
  }
  if (ym(y, m) < '2022-10') break;
  months.unshift([y, m]);
}
const from = `${months[0][0]}-${String(months[0][1]).padStart(2, '0')}-01`;
const toLast = months[months.length - 1],
  to = `${toLast[0]}-${String(toLast[1]).padStart(2, '0')}`;

/** A game's usable draws (jackpot games from 2021-01-01 so causal pre-month market fits have ~600 prior draws;
 *  fixed games from 7 days before the window), ascending; keyset pages of 1000. */
async function draws(game: string): Promise<BtDraw[]> {
  const isJackpotGame =
    game === 'power655' || game === 'mega645' || game === 'lotto535';
  const since = isJackpotGame
    ? '2021-01-01'
    : new Date(Date.parse(from) - 7 * 86400_000).toISOString().slice(0, 10);
  const out: BtDraw[] = [];
  for (let after = 0; ; ) {
    const page = await get(
      `vietlott_draws?select=draw_id,draw_date,draw_at,numbers,jackpot,prizes&game=eq.${game}&status=neq.conflict&draw_date=gte.${since}&draw_id=gt.${after}&order=draw_id&limit=1000`,
    );
    for (const r of page) out.push({ ...r, draw_at: Date.parse(r.draw_at) });
    if (page.length < 1000) return out.sort((a, b) => a.draw_at - b.draw_at);
    after = page[page.length - 1].draw_id;
  }
}

const t0 = Date.now();
const games = [
  'power655',
  'mega645',
  'lotto535',
  'max3d',
  'max3dpro',
  'bingo18',
] as const;
const all: Record<string, BtDraw[]> = Object.fromEntries(
  await Promise.all(games.map(async (g) => [g, await draws(g)])),
);
const [last] = await get(
  'vietlott_sync_runs?select=id,summary&order=id.desc&limit=1',
);
const budget = 1_000_000,
  buyTime = '17:30';
const r = backtest(
  all,
  months,
  ['return', 'steady', 'jackpot'],
  budget,
  buyTime,
  null,
  null,
  0,
  { causal: true, salts: 200 },
);
const out = {
  from,
  to,
  months: months.length,
  budget,
  buyTime,
  ...r,
  computedAt: new Date().toISOString(),
};
console.log(
  `${months.length} months ${from} → ${to}, ${Object.values(all).reduce((a, x) => a + x.length, 0)} draws, ${r.splitDays} split days, ${r.salts} salts, ${((Date.now() - t0) / 1000).toFixed(1)} s`,
);
for (const [s, x] of Object.entries(r.results))
  console.log(
    s,
    `${x.tickets} vé, chi ${x.spent.toLocaleString('vi-VN')}, trung vị ${x.median.toLocaleString('vi-VN')} (${((x.median / x.spent) * 100).toFixed(1)}%, P5–P95 ${((x.p5 / x.spent) * 100).toFixed(1)}%–${((x.p95 / x.spent) * 100).toFixed(1)}%, kỳ vọng ${((x.expected / x.spent) * 100).toFixed(1)}%), lớn nhất ${x.best ? `${x.best.label} ${x.best.game} ${x.best.date} ${x.best.amount.toLocaleString('vi-VN')}` : '—'}`,
  );

if (!process.argv.includes('--dry-run') && last) {
  const res = await fetch(`${url}vietlott_sync_runs?id=eq.${last.id}`, {
    method: 'PATCH',
    headers: { ...h, Prefer: 'return=minimal' },
    body: JSON.stringify({ summary: { ...last.summary, backtest: out } }),
  });
  if (!res.ok)
    throw new Error(`sync_runs patch: ${res.status} ${await res.text()}`);
  console.log(`merged into sync_runs #${last.id}`);
}
