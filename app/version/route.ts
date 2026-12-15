// The commit this deployment was built from (Vercel system env), read by `maintain.py deploy-check` to catch a merge
// to main that Vercel never deployed (it happened twice, silently). Static: fixed at build time, like the deployment.
import { APP_NAME, APP_VERSION, WAVE_NAME } from '../../lib/version.ts';

export const dynamic = 'force-static';
export function GET() {
  return Response.json({
    version: APP_VERSION,
    commit:
      process.env.VERCEL_GIT_COMMIT_SHA ||
      process.env.NEXT_PUBLIC_BUILD_SHA ||
      null,
    name: APP_NAME,
    wave: WAVE_NAME,
  });
}
