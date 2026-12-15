// Standalone empirical audit & calibration of Vietnamese lottery player crowding (`crowdScore` weights)
// from sales-invariant tier-winner ratios in `vietlott_draws.prizes`.
// Run read-only (works with NEXT_PUBLIC_SUPABASE_ANON_KEY or SUPABASE_SERVICE_KEY):
//   npm run audit:crowd
//   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/crowd_audit.ts [--dry-run | --write]
import { evalCrowdModel, type PrizeDraw } from '../lib/methods.ts';
import { fetchWithRetry, patchLatestSyncRun, requireSupaEnv } from './env.ts';

const shouldWrite = process.argv.includes('--write');
const supa = requireSupaEnv('npm run audit:crowd', {
  allowAnonRead: !shouldWrite,
});
const url = `${supa.url}/rest/v1/`;
const headers = {
  apikey: supa.key,
  Authorization: `Bearer ${supa.key}`,
  'Content-Type': 'application/json',
};

async function get(path: string) {
  const r = await fetchWithRetry(url + path, { headers });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
}

async function draws(game: string): Promise<PrizeDraw[]> {
  const out: PrizeDraw[] = [];
  for (let after = 0; ; ) {
    const page = await get(
      `vietlott_draws?select=draw_id,numbers,draw_date,draw_time,prizes&game=eq.${game}&status=neq.conflict&draw_id=gt.${after}&order=draw_id&limit=1000`,
    );
    for (const r of page) {
      out.push({
        id: r.draw_id,
        res: r.numbers,
        date: r.draw_date,
        time: r.draw_time,
        prizes: r.prizes,
      });
    }
    if (page.length < 1000) return out;
    after = page[page.length - 1].draw_id;
  }
}

const t0 = Date.now();
const [power655, mega645, lotto535] = await Promise.all([
  draws('power655'),
  draws('mega645'),
  draws('lotto535'),
]);
const report = evalCrowdModel({ power655, mega645, lotto535 });

console.log(
  `Crowd audit completed in ${((Date.now() - t0) / 1000).toFixed(2)}s — nDraws=${report.nDraws} (Power=${report.byGame.power655}, Mega=${report.byGame.mega645}, Lotto535=${report.byGame.lotto535}), calibrated=${report.calibrated}`,
);
console.log(
  `Walk-forward OOS (n=${report.oosN}): corr=${report.oosCorr.toFixed(3)}, z=${report.oosZ.toFixed(2)}, low-vs-high quartile co-winner reduction=${report.oosReductionPct.toFixed(1)}%`,
);
console.log(
  'Feature'.padEnd(40),
  'beta'.padStart(9),
  'SE'.padStart(9),
  'z'.padStart(7),
  'BH q'.padStart(7),
  'weight'.padStart(8),
);
for (const f of report.features) {
  console.log(
    f.name.padEnd(40),
    f.beta.toFixed(4).padStart(9),
    f.se.toFixed(4).padStart(9),
    f.z.toFixed(2).padStart(7),
    f.q.toFixed(3).padStart(7),
    `${f.priorWeight} -> ${f.calibratedWeight.toFixed(2)}`.padStart(8),
  );
}
console.log('calibrated crowdWeights:', JSON.stringify(report.weights));

if (shouldWrite) {
  const rows = (await get(
    'vietlott_sync_runs?select=id,summary&order=id.desc&limit=1',
  )) as { id: number; summary?: Record<string, unknown> }[];
  const last = rows[0];
  if (last) {
    const mergedId = await patchLatestSyncRun(
      supa.url,
      supa.key,
      {
        methods: {
          ...((last.summary?.methods as Record<string, unknown>) ?? {}),
          crowd: report,
        },
      },
      {
        signalPatch: report.calibrated
          ? { crowdWeights: report.weights }
          : null,
        signalStrip: report.calibrated ? null : ['crowdWeights'],
        applyToSummary: (prev) => {
          const nextSig: Record<string, unknown> = {
            ...((prev.signal as Record<string, unknown>) ?? {}),
          };
          if (report.calibrated) {
            nextSig.crowdWeights = report.weights;
          } else {
            delete nextSig.crowdWeights;
          }
          return {
            ...prev,
            methods: {
              ...((prev.methods as Record<string, unknown>) ?? {}),
              crowd: report,
            },
            signal: nextSig,
          };
        },
      },
    );
    if (mergedId != null) {
      console.log(`merged crowd audit into sync_runs #${mergedId}`);
    } else {
      console.log('no sync_runs row yet; skipping patch');
    }
  } else {
    console.log('no sync_runs row yet; skipping patch');
  }
}
