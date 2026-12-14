export const APP_VERSION = '7.6.0';
export const APP_NAME = 'Vietlott Fortune';
export const WAVE_NAME = 'Wave UX v7';
export const APP_BUILD_SHA: string | null =
  (
    process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.NEXT_PUBLIC_BUILD_SHA ||
    ''
  )
    .trim()
    .slice(0, 7) || null;

export type BuildStamp = { version: string; commit: string | null };

// True when /version (the deployment the server serves now) is not the build this open page runs. Commits decide
// when both sides know theirs (a redeploy of the same version still counts); otherwise the version string does. A
// malformed or empty answer is never a new build, so a flaky network cannot nag the user.
export function isNewBuild(local: BuildStamp, remote: unknown): boolean {
  if (!remote || typeof remote !== 'object') return false;
  const r = remote as { version?: unknown; commit?: unknown };
  if (typeof r.version !== 'string' || !r.version) return false;
  const lc = (local.commit ?? '').trim().slice(0, 7);
  const rc = (typeof r.commit === 'string' ? r.commit : '').trim().slice(0, 7);
  if (lc && rc) return lc !== rc;
  return r.version !== local.version;
}
