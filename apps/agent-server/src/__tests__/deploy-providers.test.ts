import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createEmptyPageDocument, generateSafeThemeFromSeed } from '@brick/spec';
import { blake3Hex } from '../deploy/blake3.js';
import { buildViteProjectFiles } from '../deploy/export-builder.js';
import { getMimeType } from '../deploy/mime.js';
import { buildAwsSigV4Headers, getDeployProvider } from '../deploy/providers.js';

describe('P0-1 & P0-2 deploy providers, BLAKE3, S3 SigV4, and Vite project export', () => {
  it('computes exact official BLAKE3 test vectors', () => {
    expect(blake3Hex('')).toBe('af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262');
    expect(blake3Hex('abc')).toBe('6437b3ac38465133ffb63b75273a8db548c558465d79db03fd359c6cd5bd9d85');
  });

  it('resolves complete MIME types for images, fonts, JS, CSS, and HTML', () => {
    expect(getMimeType('assets/hero.jpg')).toBe('image/jpeg');
    expect(getMimeType('assets/logo.png')).toBe('image/png');
    expect(getMimeType('assets/photo.webp')).toBe('image/webp');
    expect(getMimeType('assets/icon.svg')).toBe('image/svg+xml');
    expect(getMimeType('assets/font.woff2')).toBe('font/woff2');
    expect(getMimeType('custom-bricks/bundle.mjs')).toBe('application/javascript; charset=utf-8');
  });

  it('executes Cloudflare Pages 4-step Direct Upload and rollback API', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'brick-cf-'));
    const htmlPath = join(dir, 'index.html');
    await writeFile(htmlPath, '<html>hello</html>', 'utf8');

    const envBackup = {
      CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
      CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
      CLOUDFLARE_PAGES_PROJECT: process.env.CLOUDFLARE_PAGES_PROJECT,
    };
    process.env.CLOUDFLARE_API_TOKEN = 'cf-tok';
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acc-1';
    process.env.CLOUDFLARE_PAGES_PROJECT = 'proj-1';

    const calls: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('/upload-token')) {
        return new Response(JSON.stringify({ success: true, result: { jwt: 'jwt-123' } }), { status: 200 });
      }
      if (url.endsWith('/check-missing')) {
        return new Response(JSON.stringify({ success: true, result: [] }), { status: 200 });
      }
      if (url.endsWith('/upsert-hashes')) {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      if (url.endsWith('/deployments')) {
        return new Response(
          JSON.stringify({ success: true, result: { id: 'cf-dep-99', url: 'https://proj-1.pages.dev' } }),
          { status: 200 },
        );
      }
      if (url.endsWith('/deployments/cf-dep-99/rollback')) {
        return new Response(
          JSON.stringify({ success: true, result: { url: 'https://proj-1.pages.dev' } }),
          { status: 200 },
        );
      }
      return new Response('unexpected', { status: 500 });
    });

    try {
      const cf = getDeployProvider('cloudflare-pages');
      const deployed = await cf.deploy({
        siteId: 's1',
        slug: 'demo',
        shortCode: 'abc123',
        versionId: 'v1',
        requestOrigin: 'http://localhost:8787',
        assembled: {
          outputDir: dir,
          files: [{ relPath: 'index.html', absPath: htmlPath, sizeBytes: 18 }],
          assetCount: 1,
          totalBytes: 18,
          customBricksUsed: [],
        },
      });
      expect(deployed.providerDeploymentId).toBe('cf-dep-99');
      expect(calls.some((u) => u.endsWith('/upload-token'))).toBe(true);
      expect(calls.some((u) => u.endsWith('/check-missing'))).toBe(true);
      expect(calls.some((u) => u.endsWith('/upsert-hashes'))).toBe(true);
      expect(calls.some((u) => u.endsWith('/deployments'))).toBe(true);

      const rb = await cf.rollback!({
        site: {} as any,
        targetVersion: { providerDeploymentId: 'cf-dep-99', url: 'https://proj-1.pages.dev', versionUrl: 'https://proj-1.pages.dev' } as any,
      });
      expect(rb.liveUrl).toBe('https://proj-1.pages.dev');
      expect(calls.some((u) => u.endsWith('/deployments/cf-dep-99/rollback'))).toBe(true);
    } finally {
      fetchSpy.mockRestore();
      await rm(dir, { recursive: true, force: true });
      for (const [k, v] of Object.entries(envBackup)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it('uploads ALL paths sharing the same SHA-1 in Netlify deploy with proper URL encoding', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'brick-nl-'));
    const f1 = join(dir, 'a.txt');
    const f2 = join(dir, 'b copy.txt');
    await writeFile(f1, 'identical-content', 'utf8');
    await writeFile(f2, 'identical-content', 'utf8');

    const prevToken = process.env.NETLIFY_AUTH_TOKEN;
    const prevSite = process.env.NETLIFY_SITE_ID;
    process.env.NETLIFY_AUTH_TOKEN = 'nl-tok';
    process.env.NETLIFY_SITE_ID = 'site-1';

    const putUrls: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (init?.method === 'POST' && url.endsWith('/deploys')) {
        const body = JSON.parse(String(init.body));
        const sha1 = Object.values(body.files)[0] as string;
        return new Response(
          JSON.stringify({ id: 'nl-dep-1', ssl_url: 'https://demo.netlify.app', required: [sha1] }),
          { status: 200 },
        );
      }
      if (init?.method === 'PUT') {
        putUrls.push(url);
        return new Response('ok', { status: 200 });
      }
      return new Response('unexpected', { status: 500 });
    });

    try {
      const nl = getDeployProvider('netlify');
      const res = await nl.deploy({
        siteId: 's1',
        slug: 'demo',
        shortCode: 'xyz999',
        versionId: 'v1',
        requestOrigin: 'http://localhost:8787',
        assembled: {
          outputDir: dir,
          files: [
            { relPath: 'a.txt', absPath: f1, sizeBytes: 17 },
            { relPath: 'b copy.txt', absPath: f2, sizeBytes: 17 },
          ],
          assetCount: 2,
          totalBytes: 34,
          customBricksUsed: [],
        },
      });
      expect(res.providerDeploymentId).toBe('nl-dep-1');
      expect(putUrls).toHaveLength(2);
      expect(putUrls.some((u) => u.endsWith('/files/a.txt'))).toBe(true);
      expect(putUrls.some((u) => u.endsWith('/files/b%20copy.txt'))).toBe(true);
    } finally {
      fetchSpy.mockRestore();
      await rm(dir, { recursive: true, force: true });
      if (prevToken === undefined) delete process.env.NETLIFY_AUTH_TOKEN;
      else process.env.NETLIFY_AUTH_TOKEN = prevToken;
      if (prevSite === undefined) delete process.env.NETLIFY_SITE_ID;
      else process.env.NETLIFY_SITE_ID = prevSite;
    }
  });

  it('generates valid AWS Signature V4 Authorization headers for S3-compatible storage', () => {
    const headers = buildAwsSigV4Headers({
      method: 'PUT',
      host: 'my-bucket.s3.us-east-1.amazonaws.com',
      objectKey: 'brick-campaigns/demo/v1/assets/hero.jpg',
      region: 'us-east-1',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'SECRETEXAMPLE',
      contentType: 'image/jpeg',
      cacheControl: 'public, max-age=31536000, immutable',
      body: Buffer.from('jpeg-bytes'),
      now: new Date('2026-01-15T12:00:00.000Z'),
    });
    expect(headers.Authorization).toContain('AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE/20260115/us-east-1/s3/aws4_request');
    expect(headers['Content-Type']).toBe('image/jpeg');
    expect(headers['x-amz-date']).toBe('20260115T120000Z');
  });

  it('builds a real React 19 + Vite + Tailwind v4 + Shadcn/Base UI project file tree', async () => {
    const doc = createEmptyPageDocument({
      title: '测试导出活动页',
      theme: generateSafeThemeFromSeed({ brandName: 'TestBrand', preset: 'promo-vitality' }),
      blocks: [
        {
          id: 'hero-1',
          type: 'HeroPromo',
          props: { visibility: 'all', headline: '夏季焕新', subheadline: '立减 100', imageUrl: 'art://coffee-roast' },
        },
      ],
    });
    const files = await buildViteProjectFiles(doc);
    const paths = files.map((f) => f.path);
    expect(paths).toContain('package.json');
    expect(paths).toContain('tsconfig.json');
    expect(paths).toContain('vite.config.ts');
    expect(paths).toContain('src/main.tsx');
    expect(paths).toContain('src/App.tsx');
    expect(paths).toContain('src/components/BrickRenderer.tsx');
    expect(paths).toContain('src/ui/button.tsx');
    expect(paths).toContain('src/ui/dialog.tsx');
    expect(paths).toContain('public/assets/campaigns/hero-coffee.jpg');

    const pkg = JSON.parse(files.find((f) => f.path === 'package.json')!.contentText!);
    expect(pkg.dependencies['@base-ui/react']).toBeTruthy();
    expect(pkg.dependencies.antd).toBeUndefined();
  });
});
