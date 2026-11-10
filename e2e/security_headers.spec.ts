import { expect, test } from '@playwright/test';

test.describe('HTTP Security Headers and Powered-By Removal', () => {
  const assertSecurityHeaders = (headers: Record<string, string>) => {
    // Framework banner must be omitted
    expect(headers['x-powered-by']).toBeUndefined();

    // Transport security
    expect(headers['strict-transport-security']).toBe(
      'max-age=63072000; includeSubDomains; preload',
    );

    // Frame protection, MIME sniffing, and referrer policy
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');

    // Permissions policy
    expect(headers['permissions-policy']).toContain('camera=()');
    expect(headers['permissions-policy']).toContain('microphone=()');
    expect(headers['permissions-policy']).toContain('geolocation=()');

    // Content Security Policy
    const csp = headers['content-security-policy'];
    expect(csp).toBeDefined();
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain(
      "script-src 'self' 'sha256-CSE4chrbv6aqj+RQj36xJ+zIoZjIMm/GDJ38G/1inhc='",
    );
    expect(csp).toContain(
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
    );
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  };

  test('Page routes deliver defensive security headers and omit X-Powered-By', async ({
    request,
  }) => {
    const response = await request.get('/');
    expect(response.status()).toBe(200);
    assertSecurityHeaders(response.headers());
  });

  test('Static route handler /version delivers defensive security headers and omits X-Powered-By', async ({
    request,
  }) => {
    const response = await request.get('/version');
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body).toHaveProperty('commit');
    assertSecurityHeaders(response.headers());
  });

  test('Dynamic calendar route /lich/[token] delivers defensive security headers and omits X-Powered-By', async ({
    request,
  }) => {
    const response = await request.get('/lich/invalid-token');
    // Invalid token returns 404 from route handler
    expect(response.status()).toBe(404);
    assertSecurityHeaders(response.headers());
  });

  test('Browser navigates to application cleanly under strict CSP', async ({
    page,
  }) => {
    const response = await page.goto('/chinh-sach-rieng-tu');
    expect(response).not.toBeNull();
    if (response) {
      assertSecurityHeaders(response.headers());
    }

    await expect(
      page.getByRole('heading', { name: 'Chính sách quyền riêng tư' }),
    ).toBeVisible();
    await page.screenshot({ path: '/tmp/security_headers_verification.png' });
  });
});
