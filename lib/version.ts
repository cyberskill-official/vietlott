export const APP_VERSION = '7.1.0';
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
