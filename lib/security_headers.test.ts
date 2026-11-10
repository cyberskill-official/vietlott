import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { GET as getVersion } from '../app/version/route.ts';
import nextConfig from '../next.config.ts';

test('next.config.ts: poweredByHeader is explicitly disabled', () => {
  assert.equal(
    nextConfig.poweredByHeader,
    false,
    'poweredByHeader must be false to omit X-Powered-By',
  );
});

test('next.config.ts: headers() defines protective headers for all routes (/:path*)', async () => {
  assert.equal(
    typeof nextConfig.headers,
    'function',
    'nextConfig must export an async headers function',
  );
  assert.ok(nextConfig.headers);
  const headerRules = await nextConfig.headers();
  assert.ok(
    Array.isArray(headerRules),
    'headers() must return an array of header rules',
  );

  const globalRule = headerRules.find((r) => r.source === '/:path*');
  assert.ok(
    globalRule,
    'Header rules must include a global rule matching /:path*',
  );

  const headers = Object.fromEntries(
    globalRule.headers.map((h) => [h.key.toLowerCase(), h.value]),
  );

  // Strict-Transport-Security
  assert.equal(
    headers['strict-transport-security'],
    'max-age=63072000; includeSubDomains; preload',
    'Strict-Transport-Security must enforce 2-year HSTS with subdomains and preload',
  );

  // Frame protection, MIME sniffing, and Referrer policy
  assert.equal(
    headers['x-frame-options'],
    'DENY',
    'X-Frame-Options must be DENY',
  );
  assert.equal(
    headers['x-content-type-options'],
    'nosniff',
    'X-Content-Type-Options must be nosniff',
  );
  assert.equal(
    headers['referrer-policy'],
    'strict-origin-when-cross-origin',
    'Referrer-Policy must be strict-origin-when-cross-origin',
  );

  // Permissions-Policy
  assert.ok(
    headers['permissions-policy'],
    'Permissions-Policy header must be defined',
  );
  const permissions = headers['permissions-policy'];
  assert.ok(
    permissions.includes('camera=()'),
    'Permissions-Policy must restrict camera',
  );
  assert.ok(
    permissions.includes('microphone=()'),
    'Permissions-Policy must restrict microphone',
  );
  assert.ok(
    permissions.includes('geolocation=()'),
    'Permissions-Policy must restrict geolocation',
  );

  // Verify server headers omit X-Powered-By
  assert.equal(
    headers['x-powered-by'],
    undefined,
    'Headers config must not set X-Powered-By',
  );
});

test('next.config.ts: Content-Security-Policy enforces strict directives and inline theme script hash', async () => {
  assert.ok(nextConfig.headers);
  const headerRules = await nextConfig.headers();
  const globalRule = headerRules.find((r) => r.source === '/:path*');
  assert.ok(globalRule);
  const headers = Object.fromEntries(
    globalRule.headers.map((h) => [h.key.toLowerCase(), h.value]),
  );

  const csp = headers['content-security-policy'];
  assert.ok(csp, 'Content-Security-Policy must be configured');

  // Parse CSP directives into a map
  const directives = new Map<string, string[]>();
  for (const part of csp.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [name, ...values] = trimmed.split(/\s+/);
    directives.set(name, values);
  }

  // Base directives
  assert.ok(
    directives.get('default-src')?.includes("'self'"),
    "default-src must include 'self'",
  );
  assert.ok(
    directives.get('object-src')?.includes("'none'"),
    "object-src must be 'none'",
  );
  assert.ok(
    directives.get('frame-ancestors')?.includes("'none'"),
    "frame-ancestors must be 'none'",
  );

  // script-src theme script hash
  const scriptSrc = directives.get('script-src') ?? [];
  assert.ok(scriptSrc.includes("'self'"), "script-src must include 'self'");
  const expectedScriptHash =
    "'sha256-CSE4chrbv6aqj+RQj36xJ+zIoZjIMm/GDJ38G/1inhc='";
  assert.ok(
    scriptSrc.includes(expectedScriptHash),
    `script-src must include inline theme script hash ${expectedScriptHash}`,
  );

  // Verify that hash matches the actual bootTheme script content in app/layout.tsx
  const layoutSource = fs.readFileSync(path.resolve('app/layout.tsx'), 'utf-8');
  const match = layoutSource.match(/const bootTheme = `([^`]+)`;/);
  assert.ok(match, 'bootTheme definition must exist in app/layout.tsx');
  const computedHash = `'sha256-${crypto.createHash('sha256').update(match[1]).digest('base64')}'`;
  assert.equal(
    computedHash,
    expectedScriptHash,
    'Computed hash from app/layout.tsx must match CSP script-src hash',
  );

  // connect-src for Supabase HTTP and WebSocket endpoints
  const connectSrc = directives.get('connect-src') ?? [];
  assert.ok(connectSrc.includes("'self'"), "connect-src must include 'self'");
  assert.ok(
    connectSrc.includes('https://*.supabase.co'),
    'connect-src must allow https://*.supabase.co',
  );
  assert.ok(
    connectSrc.includes('wss://*.supabase.co'),
    'connect-src must allow wss://*.supabase.co',
  );
});

test('route handlers: security headers apply and omit X-Powered-By', async () => {
  // Test /version route handler
  const versionResponse = getVersion();
  assert.equal(versionResponse.status, 200);
  const versionData = await versionResponse.json();
  assert.ok('commit' in versionData, '/version must return commit info');
  assert.equal(
    versionResponse.headers.get('x-powered-by'),
    null,
    '/version response must not have X-Powered-By',
  );

  // Test /lich/[token] route handler file existence and handler export
  const lichRoutePath = path.resolve('app/lich/[token]/route.ts');
  assert.ok(
    fs.existsSync(lichRoutePath),
    'Calendar route app/lich/[token]/route.ts must exist',
  );
  const lichSource = fs.readFileSync(lichRoutePath, 'utf-8');
  assert.ok(
    lichSource.includes('export async function GET'),
    'app/lich/[token]/route.ts must export GET handler',
  );

  // Verify headers configuration covers route patterns
  assert.ok(nextConfig.headers);
  const headerRules = await nextConfig.headers();
  const globalRule = headerRules.find((r) => r.source === '/:path*');
  assert.ok(
    globalRule,
    'Global rule /:path* covers /, /version, and /lich/[token]',
  );

  // Verify that none of the configured headers include X-Powered-By
  const poweredByHeader = globalRule.headers.find(
    (h) => h.key.toLowerCase() === 'x-powered-by',
  );
  assert.equal(
    poweredByHeader,
    undefined,
    'Global headers must never inject X-Powered-By',
  );
});
