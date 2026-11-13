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
  const serviceKey = (process.env.SUPABASE_SERVICE_KEY || '').trim();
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
