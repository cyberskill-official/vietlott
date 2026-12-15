import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';

process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://localhost:54321';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'public-anon-placeholder';

const require = createRequire(import.meta.url);
const babel = require('next/dist/compiled/babel/core');
const { NextRequest } = require('next/server') as typeof import('next/server');

const ROOT = path.resolve(import.meta.dirname, '..');
const tsCache = new Map<string, Record<string, unknown>>();

function resolveTsFile(baseDir: string, spec: string): string | null {
  let candidate: string | null = null;
  if (spec.startsWith('@/')) {
    candidate = path.join(ROOT, spec.slice(2));
  } else if (spec.startsWith('.')) {
    candidate = path.resolve(baseDir, spec);
  }
  if (!candidate) return null;
  for (const ext of ['', '.ts', '.tsx']) {
    const p = `${candidate}${ext}`;
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  return null;
}

function loadTsRoute<T = Record<string, unknown>>(relPath: string): T {
  const absPath = path.isAbsolute(relPath) ? relPath : path.join(ROOT, relPath);
  const cached = tsCache.get(absPath);
  if (cached) return cached as T;

  const code = fs.readFileSync(absPath, 'utf8');
  const transformed = babel.transformSync(code, {
    filename: absPath,
    presets: [
      [
        require.resolve('next/dist/compiled/babel/preset-typescript'),
        { isTSX: absPath.endsWith('.tsx'), allExtensions: true },
      ],
    ],
    plugins: [
      require.resolve(
        'next/dist/compiled/babel/plugin-transform-modules-commonjs',
      ),
    ],
  });

  const mod = { exports: {} as Record<string, unknown> };
  tsCache.set(absPath, mod.exports);
  const dir = path.dirname(absPath);
  const customRequire = (spec: string) => {
    const localFile = resolveTsFile(dir, spec);
    if (localFile) return loadTsRoute(localFile);
    return require(spec);
  };
  const fn = new Function(
    'require',
    'exports',
    'module',
    '__filename',
    '__dirname',
    transformed.code,
  );
  fn(customRequire, mod.exports, mod, absPath, dir);
  tsCache.set(absPath, mod.exports);
  return mod.exports as T;
}

test('/api/admin-stats: enforces fail-closed config, JSON object check, rate limiting, cookie auth, and no-store', async () => {
  const prevEnv = { ...process.env };
  try {
    delete process.env.ADMIN_STATS_PASSWORD;
    delete process.env.ADMIN_STATS_SECRET;
    delete process.env.SNOOZE_SECRET;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SERVICE_KEY;

    const { GET, POST } = loadTsRoute<{
      GET: (req: Request) => Promise<Response>;
      POST: (req: Request) => Promise<Response>;
    }>('app/api/admin-stats/route.ts');

    const lockedRes = await GET(
      new NextRequest('http://localhost/api/admin-stats'),
    );
    assert.equal(lockedRes.status, 401);
    assert.equal(lockedRes.headers.get('cache-control'), 'no-store');

    const unconfiguredRes = await POST(
      new NextRequest('http://localhost/api/admin-stats', {
        method: 'POST',
        body: JSON.stringify({ password: 'secret' }),
        headers: { 'content-type': 'application/json' },
      }),
    );
    assert.equal(unconfiguredRes.status, 503);
    assert.equal(unconfiguredRes.headers.get('cache-control'), 'no-store');

    process.env.ADMIN_STATS_PASSWORD = 'test-admin-password';
    process.env.ADMIN_STATS_SECRET = 'test-admin-secret-0123456789abcdef';

    const nullBodyRes = await POST(
      new NextRequest('http://localhost/api/admin-stats', {
        method: 'POST',
        body: 'null',
        headers: {
          'content-type': 'application/json',
          'x-real-ip': '203.0.113.10',
        },
      }),
    );
    assert.equal(nullBodyRes.status, 400);

    const arrBodyRes = await POST(
      new NextRequest('http://localhost/api/admin-stats', {
        method: 'POST',
        body: '["x"]',
        headers: {
          'content-type': 'application/json',
          'x-real-ip': '203.0.113.10',
        },
      }),
    );
    assert.equal(arrBodyRes.status, 400);

    // Rate limit after MAX_FAILED_ATTEMPTS (8) failed attempts from a distinct IP
    for (let i = 0; i < 8; i++) {
      const bad = await POST(
        new NextRequest('http://localhost/api/admin-stats', {
          method: 'POST',
          body: JSON.stringify({ password: 'wrong' }),
          headers: {
            'content-type': 'application/json',
            'x-real-ip': '203.0.113.99',
          },
        }),
      );
      assert.equal(bad.status, 401);
    }
    const throttled = await POST(
      new NextRequest('http://localhost/api/admin-stats', {
        method: 'POST',
        body: JSON.stringify({ password: 'wrong' }),
        headers: {
          'content-type': 'application/json',
          'x-real-ip': '203.0.113.99',
        },
      }),
    );
    assert.equal(throttled.status, 429);

    // Valid password unlocks and sets HttpOnly cookie
    const okRes = await POST(
      new NextRequest('http://localhost/api/admin-stats', {
        method: 'POST',
        body: JSON.stringify({ password: 'test-admin-password' }),
        headers: {
          'content-type': 'application/json',
          'x-real-ip': '203.0.113.50',
        },
      }),
    );
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('cache-control'), 'no-store');
    assert.ok(okRes.headers.get('set-cookie')?.includes('vf_admin_stats='));

    const delRes = await POST(
      new NextRequest('http://localhost/api/admin-stats', {
        method: 'POST',
        body: JSON.stringify({ action: 'logout' }),
        headers: { 'content-type': 'application/json' },
      }),
    );
    assert.equal(delRes.status, 200);
    assert.equal(delRes.headers.get('cache-control'), 'no-store');
    assert.ok(delRes.headers.get('set-cookie')?.includes('vf_admin_stats='));
  } finally {
    process.env = prevEnv;
  }
});

test('/api/snooze: GET does not mutate state and POST rejects invalid/non-object payloads', async () => {
  const { GET, POST } = loadTsRoute<{
    GET: (req: Request) => Promise<Response>;
    POST: (req: Request) => Promise<Response>;
  }>('app/api/snooze/route.ts');

  const getRes = await GET(new NextRequest('http://localhost/api/snooze'));
  assert.equal(getRes.status, 302);
  assert.equal(getRes.headers.get('cache-control'), 'no-store');
  assert.ok(getRes.headers.get('location')?.includes('quick_pause=1d'));

  const getWithFakeToken = await GET(
    new NextRequest('http://localhost/api/snooze?token=bad.token&days=7'),
  );
  assert.equal(getWithFakeToken.status, 302);
  assert.ok(
    getWithFakeToken.headers.get('location')?.includes('quick_pause=7d'),
  );

  const postNull = await POST(
    new NextRequest('http://localhost/api/snooze', {
      method: 'POST',
      body: 'null',
      headers: { 'content-type': 'application/json' },
    }),
  );
  assert.equal(postNull.status, 400);
  assert.equal(postNull.headers.get('cache-control'), 'no-store');

  const postBadToken = await POST(
    new NextRequest('http://localhost/api/snooze', {
      method: 'POST',
      body: JSON.stringify({ token: 'tampered.token.value' }),
      headers: { 'content-type': 'application/json' },
    }),
  );
  assert.ok(postBadToken.status === 401 || postBadToken.status === 500);
  assert.equal(postBadToken.headers.get('cache-control'), 'no-store');
});

test('/api/sync-latest: blocks cross-site Sec-Fetch-Site requests and disables caching', async () => {
  const { POST } = loadTsRoute<{
    POST: (req: Request) => Promise<Response>;
  }>('app/api/sync-latest/route.ts');

  const blocked = await POST(
    new NextRequest('http://localhost/api/sync-latest', {
      method: 'POST',
      headers: { 'sec-fetch-site': 'cross-site' },
    }),
  );
  assert.equal(blocked.status, 403);
  assert.equal(blocked.headers.get('cache-control'), 'no-store');
});

test('/api/tts: enforces same-site, length cap, and upstream audio content-type', async () => {
  const origFetch = globalThis.fetch;
  try {
    const { GET } = loadTsRoute<{
      GET: (req: Request) => Promise<Response>;
    }>('app/api/tts/route.ts');

    const crossSite = await GET(
      new NextRequest('http://localhost/api/tts?q=xin%20chao', {
        headers: { 'sec-fetch-site': 'cross-site' },
      }),
    );
    assert.equal(crossSite.status, 403);

    const tooLong = await GET(
      new NextRequest(`http://localhost/api/tts?q=${'a'.repeat(805)}`),
    );
    assert.equal(tooLong.status, 400);

    globalThis.fetch = async () =>
      new Response('<html>CAPTCHA</html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    const htmlUpstream = await GET(
      new NextRequest('http://localhost/api/tts?q=01%2002'),
    );
    assert.equal(htmlUpstream.status, 502);
    assert.equal(htmlUpstream.headers.get('cache-control'), 'no-store');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('/lich/[token] & /version: reject non-UUID tokens and prioritize VERCEL_GIT_COMMIT_SHA', async () => {
  const { GET: getLich } = loadTsRoute<{
    GET: (
      req: Request,
      ctx: { params: Promise<{ token: string }> },
    ) => Promise<Response>;
  }>('app/lich/[token]/route.ts');

  const badToken = await getLich(
    new NextRequest('http://localhost/lich/not-a-uuid.ics'),
    { params: Promise.resolve({ token: 'not-a-uuid.ics' }) },
  );
  assert.equal(badToken.status, 404);

  const prevVercel = process.env.VERCEL_GIT_COMMIT_SHA;
  const prevBuild = process.env.NEXT_PUBLIC_BUILD_SHA;
  try {
    process.env.VERCEL_GIT_COMMIT_SHA = 'deadbeef1234567890';
    process.env.NEXT_PUBLIC_BUILD_SHA = 'fallback999';
    const { GET: getVersion } = loadTsRoute<{
      GET: () => Response | Promise<Response>;
    }>('app/version/route.ts');
    const verRes = await getVersion();
    assert.equal(verRes.status, 200);
    const body = (await verRes.json()) as {
      version: string;
      commit: string | null;
      name: string;
      wave: string;
    };
    assert.equal(body.commit, 'deadbeef1234567890');
    assert.equal(typeof body.version, 'string');
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA;
    else process.env.VERCEL_GIT_COMMIT_SHA = prevVercel;
    if (prevBuild === undefined) delete process.env.NEXT_PUBLIC_BUILD_SHA;
    else process.env.NEXT_PUBLIC_BUILD_SHA = prevBuild;
  }
});
