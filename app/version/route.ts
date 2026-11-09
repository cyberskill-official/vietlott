// The commit this deployment was built from (Vercel system env), read by `maintain.py deploy-check` to catch a merge
// to main that Vercel never deployed (it happened twice, silently). Static: fixed at build time, like the deployment.
export const dynamic = 'force-static';
export function GET() {
  return Response.json({ commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null });
}
