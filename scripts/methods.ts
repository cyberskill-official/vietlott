// Recompute the strategy audit table and signal after each crawl; merge them into the latest vietlott_sync_runs row
// (summary.methods, summary.signal, summary.market). Env: SUPABASE_URL, SUPABASE_SERVICE_KEY.  Run: node scripts/methods.ts [--dry-run]
import {
  evalBingo,
  evalLotto,
  evalMarket,
  evalMax3dFamily,
  type PrizeDraw,
  signalOf,
} from '../lib/methods.ts';
import { breakEven, DEFAULT_PLAN, returnFloor } from '../lib/planner.ts';
import { fetchWithRetry, patchLatestSyncRun, requireSupaEnv } from './env.ts';

const isDryRun = process.argv.includes('--dry-run');
const supa = requireSupaEnv('node scripts/methods.ts', {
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
  const r = await fetchWithRetry(url + path, { headers: h });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
}

/** All usable draws of a game in id order (keyset pages; PostgREST caps responses at 1000 rows). */
async function draws(game: string): Promise<PrizeDraw[]> {
  const out: PrizeDraw[] = [];
  for (let after = 0; ; ) {
    const page = await get(
      `vietlott_draws?select=draw_id,numbers,draw_date,draw_time,prizes&game=eq.${game}&status=neq.conflict&draw_id=gt.${after}&order=draw_id&limit=1000`,
    );
    for (const r of page)
      out.push({
        id: r.draw_id,
        res: r.numbers,
        date: r.draw_date,
        time: r.draw_time,
        prizes: r.prizes,
      });
    if (page.length < 1000) return out;
    after = page[page.length - 1].draw_id;
  }
}

const [power655, mega645, lotto535, max3d, max3dpro, bingo18] =
  await Promise.all(
    ['power655', 'mega645', 'lotto535', 'max3d', 'max3dpro', 'bingo18'].map(
      draws,
    ),
  );
const fam = evalMax3dFamily({ max3d, max3dpro });
const methods = {
  power655: evalLotto('power655', power655),
  mega645: evalLotto('mega645', mega645),
  lotto535: evalLotto('lotto535', lotto535),
  ...fam,
  bingo18: evalBingo(bingo18),
  computedAt: new Date().toISOString(),
};
const { market, special, specials, crowd, crowdWeights } = evalMarket({
  power655,
  mega645,
  lotto535,
});
const signal = {
  ...signalOf(fam),
  lotto535: special,
  lotto535Specials: specials,
  ...(crowd.calibrated ? { crowdWeights } : {}),
};
console.log('market', JSON.stringify(market));
console.log(
  'crowd',
  `nDraws=${crowd.nDraws} calibrated=${crowd.calibrated} oosCorr=${crowd.oosCorr} oosRed=${crowd.oosReductionPct}%`,
  JSON.stringify(crowdWeights),
);
for (const [g, r] of Object.entries(methods))
  if (typeof r === 'object')
    console.log(
      g,
      `T=${r.T}`,
      'audit deviation:',
      r.active ? `${r.active.name} z=${r.active.z.toFixed(2)}` : '—',
      r.pooled ? `pooled z=${r.pooled.z.toFixed(2)}` : '',
    );
console.log('signal', JSON.stringify(signal));

const rows = (await get(
  'vietlott_sync_runs?select=id,summary&order=id.desc&limit=1',
)) as { id: number; summary?: Record<string, unknown> }[];
const last = rows[0];
if (!last?.summary) {
  console.log('no sync_runs row yet; skipping methods worth/patch');
  process.exit(0);
}
// worth: the smallest Power / Mega jackpot worth buying now (default plan's floor); the next crawl emails players whose
// plan has that game once its jackpot passes it.
const jackpotsSummary = (last.summary.jackpots ?? {}) as Record<
  string,
  { status?: string; fetched_at?: string; [k: string]: unknown }
>;
const J = { ...jackpotsSummary, market },
  floor = returnFloor({ budget: 0, buyTime: '', plan: DEFAULT_PLAN }, J);

// Verify telemetry age and status before computing break-even thresholds (fail-closed on missing/unparseable fetched_at).
const computeWorth = (g: 'power655' | 'mega645'): number | null => {
  const entry = jackpotsSummary[g];
  if (!entry) return null;
  if (entry.status === 'conflict') {
    console.warn(
      `[warning] ${g} jackpot has source discrepancy (${entry.status}). Halting recommendation triggers.`,
    );
    return null;
  }
  const fetchedMs = entry.fetched_at
    ? Date.parse(entry.fetched_at)
    : Number.NaN;
  if (!Number.isFinite(fetchedMs)) {
    console.warn(
      `[warning] ${g} jackpot missing/invalid fetched_at (${String(entry.fetched_at ?? 'unset')}). Halting recommendation triggers.`,
    );
    return null;
  }
  const ageHours = (Date.now() - fetchedMs) / 3600_000;
  if (ageHours > 24) {
    console.warn(
      `[warning] ${g} jackpot telemetry is stale (${ageHours.toFixed(1)}h > 24h). Halting recommendation triggers.`,
    );
    return null;
  }
  return breakEven(g, J, floor);
};

const worth = {
  power655: computeWorth('power655'),
  mega645: computeWorth('mega645'),
};
console.log('worth', JSON.stringify(worth));

if (!process.argv.includes('--dry-run')) {
  const mergedId = await patchLatestSyncRun(
    supa.url,
    key,
    {
      methods: { ...methods, market, special, crowd },
      market,
      worth,
    },
    {
      signalPatch: signal as unknown as Record<string, unknown>,
      signalStrip: crowd.calibrated ? null : ['crowdWeights'],
      applyToSummary: (prev) => ({
        ...prev,
        methods: { ...methods, market, special, crowd },
        signal,
        market,
        worth,
      }),
    },
  );
  if (mergedId != null) {
    console.log(`merged into sync_runs #${mergedId}`);
  }
}
