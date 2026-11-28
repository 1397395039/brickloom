import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createEmptyPageDocument, generateSafeThemeFromSeed } from '@brick/spec';
import { assembleStaticSite } from '../deploy/assembler.js';
import { buildUnifiedStandaloneHtml, buildViteProjectFiles } from '../deploy/export-builder.js';
import { createAgentApp } from '../index.js';
import { NPM_POOL_WORKSPACE_DIR } from '../npm-pool/manager.js';
import { csvEscape } from '../routes/leads.js';
import { isPrivateOrReservedIp } from '../security/safe-fetch.js';
import { updateJsonAtomic } from '../store/atomic-json.js';

describe('P0 security fixes & dynamic npm-pool end-to-end integration', () => {
  it('blocks /assets/campaigns/ LFI path traversal in standalone HTML and Vite ZIP exporters', async () => {
    const maliciousDoc = createEmptyPageDocument({
      title: 'Traversal Test',
      theme: generateSafeThemeFromSeed({ brandName: 'SecTest' }),
      blocks: [
        {
          id: 'hero-1',
          type: 'HeroPromo',
          props: {
            visibility: 'all',
            headline: '/assets/campaigns/../../../../../package.json',
            imageUrl: '/assets/campaigns/../../../../apps/agent-server/.env.example',
          },
        },
      ],
    });

    const html = await buildUnifiedStandaloneHtml(maliciousDoc);
    // Must NOT leak base64 contents of root package.json ("brickloom")
    const leakedRootPkg = Buffer.from('"name": "brickloom"').toString('base64').slice(0, 16);
    expect(html).not.toContain(leakedRootPkg);

    const viteFiles = await buildViteProjectFiles(maliciousDoc);
    expect(viteFiles.every((f) => !f.path.includes('..'))).toBe(true);
  });

  it('omits public page.schema.json, strips webhook/header secrets, and prevents RegExp $ macro XSS in assembleStaticSite', async () => {
    const outDir = await mkdtemp(join(tmpdir(), 'brick-assemble-sec-'));
    try {
      const doc = createEmptyPageDocument({
        title: "Price $99 $'<script>window.__XSS__=1</script>",
        theme: generateSafeThemeFromSeed({ brandName: 'SecBrand' }),
        dataSource: {
          enabled: true,
          endpoint: 'https://api.example.com/v1/campaign',
          method: 'GET',
          refreshIntervalSec: 0,
          allowRemoteRules: false,
          headers: [{ key: 'Authorization', value: 'Bearer SUPER_SECRET_API_KEY' }],
          requestBody: '',
          responseProtocol: 'google-json',
          fieldBindings: [],
          localRules: [],
        },
        blocks: [
          {
            id: 'lead-1',
            type: 'LeadForm',
            props: {
              visibility: 'all',
              headline: "预约享 $' 特惠",
              webhookUrl: 'https://open.feishu.cn/open-apis/bot/v2/hook/PRIVATE_SECRET_HOOK',
            },
          },
        ],
      });

      const assembled = await assembleStaticSite({
        document: doc,
        outputDir: outDir,
        siteId: 'site_sec_test',
      });

      // 1. Public outputDir must NOT include raw page.schema.json
      expect(existsSync(resolve(outDir, 'page.schema.json'))).toBe(false);
      expect(assembled.files.some((f) => f.relPath.endsWith('page.schema.json'))).toBe(false);

      // 2. index.html must strip secrets & never expand `$'` into unescaped HTML outside JSON
      const { readFile } = await import('node:fs/promises');
      const indexHtml = await readFile(resolve(outDir, 'index.html'), 'utf8');
      expect(indexHtml).not.toContain('SUPER_SECRET_API_KEY');
      expect(indexHtml).not.toContain('PRIVATE_SECRET_HOOK');
      expect(indexHtml).toContain('window.__BRICK_SITE_ID__="site_sec_test"');
      expect(indexHtml).not.toContain('<script>window.__XSS__=1</script>');
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  });

  it('blocks expanded IPv6, NAT64, 6to4, Teredo SSRF vectors, neutralizes CSV formula injection, and refuses to wipe corrupted JSON', async () => {
    expect(isPrivateOrReservedIp('0:0:0:0:0:0:0:1')).toBe(true);
    expect(isPrivateOrReservedIp('0:0:0:0:0:ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('64:ff9b::169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('2002:7f00:0001::')).toBe(true);
    expect(isPrivateOrReservedIp('2001:0000:4136:e378:8000:63bf:3fff:fdd2')).toBe(true);
    expect(isPrivateOrReservedIp('2606:4700:4700::1111')).toBe(false);

    expect(csvEscape('=HYPERLINK("https://evil.com","click")')).toBe(
      '"\'=HYPERLINK(""https://evil.com"",""click"")"',
    );
    expect(csvEscape('+13800138000')).toBe("'+13800138000");

    // Corrupted JSON must backup & throw rather than overwriting with fallback `[]`
    const dir = await mkdtemp(join(tmpdir(), 'brick-corrupt-json-'));
    const target = join(dir, 'leads.json');
    try {
      await writeFile(target, '{"broken_json": [1, 2', 'utf8');
      await expect(
        updateJsonAtomic<string[]>(target, [], (curr) => [...curr, 'new-item']),
      ).rejects.toThrow();
      const { readFile } = await import('node:fs/promises');
      const preserved = await readFile(target, 'utf8');
      expect(preserved).toBe('{"broken_json": [1, 2');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(
    'dynamically installs an external UI package, mounts components to catalog, serves ESM, ejects to TSX, and compiles with import',
    async () => {
    const app = createAgentApp();
    const pkgName = '@test-ext/mini-kit';
    const pkgDir = join(NPM_POOL_WORKSPACE_DIR, 'node_modules', '@test-ext', 'mini-kit');

    try {
      await mkdir(pkgDir, { recursive: true });
      await writeFile(
        join(pkgDir, 'package.json'),
        JSON.stringify({
          name: pkgName,
          version: '1.2.3',
          module: './index.js',
          types: './index.d.ts',
          style: './style.css',
        }),
        'utf8',
      );
      await writeFile(
        join(pkgDir, 'index.d.ts'),
        `import * as React from 'react';
export interface PromoBadgeProps {
  text?: string;
  variant?: 'gold' | 'crimson';
  children?: React.ReactNode;
}
export declare const PromoBadge: React.FC<PromoBadgeProps>;
`,
        'utf8',
      );
      await writeFile(
        join(pkgDir, 'index.js'),
        `import React from 'react';
export const PromoBadge = ({ text, children }) => React.createElement('span', { className: 'ext-badge' }, text, children);
`,
        'utf8',
      );
      await writeFile(
        join(pkgDir, 'style.css'),
        `:root { --adm-color-primary: #ff4d4f; }\n.ext-badge { display: inline-flex; }`,
        'utf8',
      );

      // 1. Install & introspect via REST API (`version: "workspace"` uses local workspace resolution)
      const installRes = await app.request('/api/npm-pool/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packageName: pkgName, version: 'workspace' }),
      });
      expect(installRes.status).toBe(200);
      const installJson = (await installRes.json()) as any;
      expect(installJson.package.packageName).toBe(pkgName);
      expect(installJson.package.discoveredComponents.some((c: any) => c.exportName === 'PromoBadge')).toBe(true);

      // 2. Mount `PromoBadge` onto Studio component sidebar
      const mountRes = await app.request('/api/npm-pool/mount', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packageName: pkgName,
          exportNames: ['PromoBadge'],
        }),
      });
      expect(mountRes.status).toBe(200);
      const mountJson = (await mountRes.json()) as any;
      const mountedSpec = mountJson.customBricks.find((b: any) => b.externalMeta?.packageName === pkgName);
      expect(mountedSpec).toBeDefined();
      expect(mountedSpec.kind).toBe('external');

      // 3. Fetch compiled ESM bundle via public static route
      const esmRes = await app.request(mountedSpec.externalMeta.esmUrl);
      expect(esmRes.status).toBe(200);
      const esmCode = await esmRes.text();
      expect(esmCode).toContain('__BRICK_HOST_REACT__');

      // 4. Eject external component into editable TSX source and compile via `/api/custom-bricks/compile`
      const ejectRes = await app.request('/api/npm-pool/eject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packageName: pkgName, exportName: 'PromoBadge' }),
      });
      expect(ejectRes.status).toBe(200);
      const ejected = (await ejectRes.json()) as any;
      expect(ejected.componentSource).toContain(`from '${pkgName}'`);

      const compileRes = await app.request('/api/custom-bricks/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schemaSource: ejected.schemaSource,
          componentSource: ejected.componentSource,
        }),
      });
      expect(compileRes.status).toBe(200);
      const compileJson = (await compileRes.json()) as any;
      expect(compileJson.ok).toBe(true);
    } finally {
      await app.request(`/api/npm-pool/packages/${encodeURIComponent(pkgName)}`, {
        method: 'DELETE',
      });
      await rm(pkgDir, { recursive: true, force: true }).catch(() => {});
    }
  },
  20_000,
  );
});
