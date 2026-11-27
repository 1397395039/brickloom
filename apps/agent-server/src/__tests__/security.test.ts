import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import {
  adminAuthMiddleware,
  createBodySizeLimitMiddleware,
  createRateLimitMiddleware,
} from '../security/middleware.js';
import {
  assertSafeOutboundUrl,
  isBlockedHostnameString,
  isPrivateOrReservedIp,
  safeFetch,
  SsrfBlockedError,
} from '../security/safe-fetch.js';
import { readJsonSafe, updateJsonAtomic } from '../store/atomic-json.js';

describe('P0-3 server security & atomic storage', () => {
  it('blocks loopback, RFC1918, Aliyun metadata, link-local, and IPv4-mapped IPv6 addresses', async () => {
    const privateIps = [
      '127.0.0.1',
      '127.255.255.254',
      '10.0.0.1',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '100.100.100.200',
      '0.0.0.0',
      '::1',
      'fe80::1',
      'fc00::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
    ];
    for (const ip of privateIps) {
      expect(isPrivateOrReservedIp(ip), `Expected ${ip} to be blocked`).toBe(true);
    }
    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);
    expect(isPrivateOrReservedIp('1.1.1.1')).toBe(false);

    expect(isBlockedHostnameString('localhost')).toBe(true);
    expect(isBlockedHostnameString('metadata.google.internal')).toBe(true);
    expect(isBlockedHostnameString('service.internal')).toBe(true);

    await expect(assertSafeOutboundUrl('http://127.0.0.1:8787/api/health')).rejects.toThrow(SsrfBlockedError);
    await expect(assertSafeOutboundUrl('http://100.100.100.200/latest/meta-data')).rejects.toThrow(SsrfBlockedError);
    await expect(assertSafeOutboundUrl('file:///etc/passwd')).rejects.toThrow(SsrfBlockedError);
  });

  it('blocks 302 redirects targeting private/metadata addresses in safeFetch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: 'http://169.254.169.254/latest/meta-data/' },
      }),
    );
    try {
      await expect(safeFetch('https://93.184.216.34/start', { resolveDns: false })).rejects.toThrow(
        SsrfBlockedError,
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('enforces optional BRICK_ADMIN_TOKEN auth, rate limiting, and payload size limits', async () => {
    const prevToken = process.env.BRICK_ADMIN_TOKEN;
    process.env.BRICK_ADMIN_TOKEN = 'test-secret-token';
    try {
      const testApp = new Hono();
      testApp.use('/api/*', adminAuthMiddleware());
      testApp.use('/api/limited', createRateLimitMiddleware({ windowMs: 60_000, maxRequests: 2, keyPrefix: 't' }));
      testApp.use('/api/sized', createBodySizeLimitMiddleware(64));
      testApp.get('/api/health', (c) => c.json({ ok: true }));
      testApp.get('/api/limited', (c) => c.json({ ok: true }));
      testApp.post('/api/sized', (c) => c.json({ ok: true }));

      // Public health passes without token
      expect((await testApp.request('/api/health')).status).toBe(200);
      // Protected route rejects without token
      expect((await testApp.request('/api/limited')).status).toBe(401);
      // Protected route passes with Bearer token and enforces rate limit on 3rd hit
      const hdr = { Authorization: 'Bearer test-secret-token' };
      expect((await testApp.request('/api/limited', { headers: hdr })).status).toBe(200);
      expect((await testApp.request('/api/limited', { headers: hdr })).status).toBe(200);
      expect((await testApp.request('/api/limited', { headers: hdr })).status).toBe(429);
      // Body size limit rejects oversized Content-Length
      expect(
        (
          await testApp.request('/api/sized', {
            method: 'POST',
            headers: { ...hdr, 'content-length': '200' },
            body: 'x'.repeat(200),
          })
        ).status,
      ).toBe(413);
    } finally {
      if (prevToken === undefined) delete process.env.BRICK_ADMIN_TOKEN;
      else process.env.BRICK_ADMIN_TOKEN = prevToken;
    }
  });

  it('serializes 50 concurrent atomic JSON updates without lost increments or corruption', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'brick-atomic-'));
    const file = join(dir, 'counter.json');
    try {
      await Promise.all(
        Array.from({ length: 50 }, () =>
          updateJsonAtomic<{ count: number }>(file, { count: 0 }, (curr) => ({
            count: curr.count + 1,
          })),
        ),
      );
      const finalData = await readJsonSafe<{ count: number }>(file, { count: -1 });
      expect(finalData.count).toBe(50);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
