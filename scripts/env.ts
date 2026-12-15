import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Auto-load `.env.local` then `.env` from the repository root without overriding existing non-empty env vars. */
export function loadDotenvFiles(): void {
  if (process.execArgv.includes('--test') || process.env.NODE_TEST_CONTEXT)
    return;
  const rootDir = fileURLToPath(new URL('../', import.meta.url));
  for (const name of ['.env.local', '.env']) {
    const p = `${rootDir}${name}`;
    if (!existsSync(p)) continue;
    const content = readFileSync(p, 'utf8');
    for (const raw of content.split(/\r?\n/)) {
      let line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      if (line.startsWith('export ')) line = line.slice(7).trim();
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const k = line.slice(0, eq).trim();
      let v = line.slice(eq + 1).trim();
      if (
        v.length >= 2 &&
        ((v.startsWith('"') && v.endsWith('"')) ||
          (v.startsWith("'") && v.endsWith("'")))
      ) {
        v = v.slice(1, -1);
      }
      if (k && !process.env[k]) {
        process.env[k] = v;
      }
    }
  }
}

/** Resolve Supabase URL and service key (or optional anon fallback for read-only CLI tools). */
export function resolveSupaEnv(opts?: { allowAnonRead?: boolean }): {
  url: string;
  key: string;
  isServiceKey: boolean;
} {
  loadDotenvFiles();
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const serviceKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    ''
  ).trim();
  if (serviceKey) {
    return { url, key: serviceKey, isServiceKey: true };
  }
  const anonKey = opts?.allowAnonRead
    ? (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim()
    : '';
  return { url, key: anonKey, isServiceKey: false };
}

/** Require Supabase credentials for CLI scripts; exits with code 1 and an actionable Vietnamese guide when missing. */
export function requireSupaEnv(
  cmdHint: string,
  opts?: { allowAnonRead?: boolean },
): { url: string; key: string; isServiceKey: boolean } {
  const res = resolveSupaEnv(opts);
  const missing: string[] = [];
  if (!res.url) missing.push('SUPABASE_URL (hoặc NEXT_PUBLIC_SUPABASE_URL)');
  if (!res.key) {
    missing.push(
      opts?.allowAnonRead
        ? 'SUPABASE_SERVICE_KEY (hoặc NEXT_PUBLIC_SUPABASE_ANON_KEY)'
        : 'SUPABASE_SERVICE_KEY',
    );
  }
  if (missing.length > 0) {
    console.error(
      `[Lỗi cấu hình] Thiếu biến môi trường: ${missing.join(', ')}.\n` +
        'Cách khắc phục:\n' +
        '  1. Chạy trực tiếp trên GitHub Actions (đã có sẵn Secrets): Actions → vietlott-maintenance → Run workflow.\n' +
        `  2. Hoặc thêm SUPABASE_URL và SUPABASE_SERVICE_KEY vào file .env.local ở thư mục gốc rồi chạy lại:\n     ${cmdHint}`,
    );
    process.exit(1);
  }
  return res;
}

/** Fetch wrapper with request timeout and bounded retries on 429/5xx/network errors. */
export async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  retries = 3,
  timeoutMs = 20_000,
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        signal: init.signal ?? AbortSignal.timeout(timeoutMs),
      });
      if (
        res.ok ||
        (res.status !== 429 && res.status < 500) ||
        attempt === retries - 1
      ) {
        return res;
      }
    } catch (err) {
      lastErr = err;
      if (attempt === retries - 1) throw err;
    }
    await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
  }
  throw lastErr ?? new Error(`Request failed: ${url}`);
}

/** Atomically merge keys into the latest vietlott_sync_runs row via RPC (falls back to PATCH on 404). */
export async function patchLatestSyncRun(
  supaBaseUrl: string,
  key: string,
  patch: Record<string, unknown>,
  opts?: {
    signalPatch?: Record<string, unknown> | null;
    signalStrip?: string[] | null;
    applyToSummary?: (prev: Record<string, unknown>) => Record<string, unknown>;
  },
): Promise<number | null> {
  const restUrl = `${supaBaseUrl.replace(/\/+$/, '')}/rest/v1/`;
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
  const rpcRes = await fetchWithRetry(
    `${restUrl}rpc/vietlott_patch_latest_sync_run`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        p_patch: patch,
        p_signal_patch: opts?.signalPatch ?? null,
        p_signal_strip: opts?.signalStrip ?? null,
      }),
    },
  );
  if (rpcRes.ok) {
    const id = (await rpcRes.json()) as number | null;
    return typeof id === 'number' ? id : null;
  }
  if (rpcRes.status !== 404) {
    throw new Error(
      `vietlott_patch_latest_sync_run: ${rpcRes.status} ${await rpcRes.text()}`,
    );
  }
  // Pre-migration fallback: re-read latest row right before patching to minimize race window
  const latestRes = await fetchWithRetry(
    `${restUrl}vietlott_sync_runs?select=id,summary&order=id.desc&limit=1`,
    { headers },
  );
  if (!latestRes.ok) {
    throw new Error(
      `sync_runs read: ${latestRes.status} ${await latestRes.text()}`,
    );
  }
  const rows = (await latestRes.json()) as {
    id: number;
    summary?: Record<string, unknown>;
  }[];
  const last = rows[0];
  if (!last) return null;
  const prevSummary = last.summary ?? {};
  const nextSummary = opts?.applyToSummary
    ? opts.applyToSummary(prevSummary)
    : { ...prevSummary, ...patch };
  const patchRes = await fetchWithRetry(
    `${restUrl}vietlott_sync_runs?id=eq.${last.id}`,
    {
      method: 'PATCH',
      headers: { ...headers, Prefer: 'return=minimal' },
      body: JSON.stringify({ summary: nextSummary }),
    },
  );
  if (!patchRes.ok) {
    throw new Error(
      `sync_runs patch: ${patchRes.status} ${await patchRes.text()}`,
    );
  }
  return last.id;
}
