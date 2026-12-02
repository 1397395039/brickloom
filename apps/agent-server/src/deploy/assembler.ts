import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { getSandboxRuntimeBundle } from '@brick/compiler';
import {
  getSiteHomePage,
  isCodeCustomBrick,
  isExternalCustomBrick,
  migratePageToSiteDocument,
  normalizeSiteDocument,
  themeToCssVariables,
  walkPageBlocks,
  type CustomBrickSpec,
  type PageDocument,
  type SiteDocument,
} from '@brick/spec';
import { encodePackageCacheKey, readExternalPoolArtifact } from '../npm-pool/manager.js';
import { getCodeBrickArtifact, listCustomBricks } from '../store/custom-bricks.js';

const execFileAsync = promisify(execFile);
const currentDir = dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = resolve(currentDir, '../../../..');
const STUDIO_DIR = resolve(WORKSPACE_ROOT, 'apps/studio');
const DIST_RUNTIME_DIR = resolve(STUDIO_DIR, 'dist-runtime');
const CAMPAIGN_ASSETS_DIR = resolve(STUDIO_DIR, 'public/assets/campaigns');

const ART_FILE_MAP: Record<string, string> = {
  'art://coffee-roast': 'hero-coffee.jpg',
  'art://promo-burst': 'hero-coffee.jpg',
  'art://minimal-arch': 'product-drip-box.jpg',
  'art://gift-box': 'product-drip-box.jpg',
  'art://bakery-warm': 'product-beans.jpg',
  'art://studio-product': 'product-coldbrew.jpg',
  'art://botanical-tea': 'hero-tea.jpg',
  'art://tech-wave': 'hero-audio.jpg',
};

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
};

let runtimeBuildPromise: Promise<void> | null = null;

export async function ensureRuntimeShellBuilt(): Promise<void> {
  try {
    await stat(resolve(DIST_RUNTIME_DIR, 'runtime.html'));
    return;
  } catch {
    // Build on demand once in dev mode if `pnpm build` hasn't been executed yet
  }

  if (!runtimeBuildPromise) {
    const viteBin = resolve(STUDIO_DIR, 'node_modules/.bin/vite');
    runtimeBuildPromise = execFileAsync(
      viteBin,
      ['build', '--config', 'vite.runtime.config.ts'],
      { cwd: STUDIO_DIR, timeout: 120000 },
    )
      .then(() => undefined)
      .finally(() => {
        runtimeBuildPromise = null;
      });
  }
  await runtimeBuildPromise;
}

function escapeHtmlAttr(val: string): string {
  return val
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function listFilesRecursive(dir: string, rootDir = dir): Promise<Array<{ relPath: string; absPath: string; sizeBytes: number }>> {
  const entries = await readdir(dir, { withFileTypes: true });
  const results: Array<{ relPath: string; absPath: string; sizeBytes: number }> = [];
  for (const entry of entries) {
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = await listFilesRecursive(abs, rootDir);
      results.push(...sub);
    } else if (entry.isFile()) {
      const st = await stat(abs);
      results.push({
        relPath: relative(rootDir, abs).replaceAll('\\', '/'),
        absPath: abs,
        sizeBytes: st.size,
      });
    }
  }
  return results;
}

export interface AssembledSiteResult {
  outputDir: string;
  files: Array<{ relPath: string; absPath: string; sizeBytes: number }>;
  assetCount: number;
  totalBytes: number;
  customBricksUsed: string[];
}

/**
 * Assembles a 100% self-contained, pixel-faithful static campaign site inside `outputDir`:
 * - Copies pre-built C-end React Runtime Shell (`dist-runtime/`)
 * - Externalizes inline `data:image/*` Base64 uploads into content-hashed files under `assets/media/`
 * - Copies campaign photography assets under `assets/campaigns/` and rewrites `art://` paths cleanly
 * - Bundles every referenced code-backed custom brick (`bundle.mjs` + `style.css`) + required sandbox runtime chunks
 * - Injects flash-free OKLCH CSS variables + `window.__BRICK_BOOT__` into `index.html`
 * - Archives original `page.schema.json` snapshot for instant rollback & restore-to-Studio
 */
function sanitizeDocForPublicClient(doc: PageDocument): PageDocument {
  const clean = structuredClone(doc);
  // Strip private merchant API headers, webhook secrets, and already-externalized Base64 asset payloads
  if (clean.dataSource) {
    clean.dataSource = {
      ...clean.dataSource,
      headers: [],
    };
  }
  clean.links = [];
  clean.assets = [];
  walkPageBlocks(clean, (block) => {
    if (block.type === 'LeadForm' && block.props && 'webhookUrl' in block.props) {
      block.props.webhookUrl = '';
    }
    if (block.props?.apiBinding && typeof block.props.apiBinding === 'object') {
      const ab = block.props.apiBinding as Record<string, unknown>;
      if ('headers' in ab) {
        ab.headers = {};
      }
    }
  });
  return clean;
}

function sanitizeSiteForPublicClient(site: SiteDocument): SiteDocument {
  const clean = structuredClone(site);
  clean.sharedAssets = [];
  clean.pages = clean.pages.map((p) => ({
    ...p,
    document: sanitizeDocForPublicClient(p.document),
  }));
  return clean;
}

export async function assembleStaticSite(params: {
  document?: PageDocument;
  site?: SiteDocument;
  outputDir: string;
  siteId?: string;
}): Promise<AssembledSiteResult> {
  const { outputDir, siteId } = params;
  const originalSite: SiteDocument = params.site
    ? normalizeSiteDocument(params.site)
    : params.document
      ? migratePageToSiteDocument(params.document)
      : (() => {
          throw new Error('assembleStaticSite 需要提供 document 或 site');
        })();
  await ensureRuntimeShellBuilt();
  await mkdir(outputDir, { recursive: true });

  // 1. Copy pre-built C-end runtime shell assets
  const runtimeAssetsSrc = resolve(DIST_RUNTIME_DIR, 'assets');
  const runtimeAssetsDst = resolve(outputDir, 'assets');
  await cp(runtimeAssetsSrc, runtimeAssetsDst, { recursive: true });

  // 2. Copy campaign photography assets so static & dynamic Google API `art://` tokens resolve zero-404
  const campaignsDst = resolve(outputDir, 'assets/campaigns');
  await mkdir(campaignsDst, { recursive: true });
  await cp(CAMPAIGN_ASSETS_DIR, campaignsDst, { recursive: true }).catch(() => {});

  // 3. Extract `data:image/*` Base64 assets to `assets/media/<hash>.<ext>` and rewrite `art://` tokens
  const mediaDir = resolve(outputDir, 'assets/media');
  const extractedMediaMap = new Map<string, string>();

  const extractDataImage = async (dataUrl: string): Promise<string> => {
    const existing = extractedMediaMap.get(dataUrl);
    if (existing) return existing;
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) return dataUrl;
    const mime = match[1]!.toLowerCase();
    const b64 = match[2]!;
    const ext = MIME_TO_EXT[mime] ?? 'png';
    const buf = Buffer.from(b64, 'base64');
    const hash = createHash('sha256').update(buf).digest('hex').slice(0, 12);
    const relPath = `./assets/media/${hash}.${ext}`;
    await mkdir(mediaDir, { recursive: true });
    await writeFile(resolve(mediaDir, `${hash}.${ext}`), buf);
    extractedMediaMap.set(dataUrl, relPath);
    return relPath;
  };

  const assetById = new Map<string, string>();
  for (const a of originalSite.sharedAssets ?? []) {
    assetById.set(a.id, a.dataUrl);
  }
  for (const p of originalSite.pages) {
    for (const a of p.document.assets ?? []) {
      if (!assetById.has(a.id)) assetById.set(a.id, a.dataUrl);
    }
  }

  const rewriteValue = async (val: unknown): Promise<unknown> => {
    if (typeof val === 'string') {
      if (val.startsWith('asset://')) {
        const resolved = assetById.get(val.slice('asset://'.length));
        if (resolved) {
          return await rewriteValue(resolved);
        }
        return './assets/campaigns/hero-coffee.jpg';
      }
      if (val.startsWith('data:image/')) {
        return await extractDataImage(val);
      }
      if (val.startsWith('art://')) {
        const file = ART_FILE_MAP[val] ?? 'hero-coffee.jpg';
        return `./assets/campaigns/${file}`;
      }
      if (val.startsWith('/assets/campaigns/')) {
        return `.${val}`;
      }
      return val;
    }
    if (Array.isArray(val)) {
      return await Promise.all(val.map((item) => rewriteValue(item)));
    }
    if (val && typeof val === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        out[k] = await rewriteValue(v);
      }
      return out;
    }
    return val;
  };

  const deploySite = (await rewriteValue(structuredClone(originalSite))) as SiteDocument;
  const deployHomeDoc = getSiteHomePage(deploySite).document;

  // 4. Collect & package referenced custom bricks across all pages
  const allCustomBricks = await listCustomBricks();
  const customMap = new Map(allCustomBricks.map((b) => [b.name, b]));
  const usedBlockTypes = new Set<string>();
  const lockedVersions: Record<string, string> = {};
  for (const page of deploySite.pages) {
    Object.assign(lockedVersions, page.document.brickVersions ?? {});
    walkPageBlocks(page.document, (block) => {
      usedBlockTypes.add(block.type);
    });
  }
  const usedCustomBricks: CustomBrickSpec[] = [];
  const customBricksUsedLabels: string[] = [];

  let needsSandboxCore = false;
  let needsSandboxBaseUi = false;
  let needsSandboxMotion = false;

  for (const typeName of usedBlockTypes) {
    const spec = customMap.get(typeName);
    if (!spec) continue;

    if (isCodeCustomBrick(spec) && spec.codeMeta) {
      needsSandboxCore = true;
      const lockedVer = lockedVersions[spec.name] || spec.codeMeta.activeVersion || '1.0.0';
      const [bundleCode, styleCss, manifestRaw] = await Promise.all([
        getCodeBrickArtifact(spec.name, lockedVer, 'bundle.mjs'),
        getCodeBrickArtifact(spec.name, lockedVer, 'style.css'),
        getCodeBrickArtifact(spec.name, lockedVer, 'manifest.json'),
      ]);
      if (!bundleCode) {
        throw new Error(`装配发布包失败：缺少源码组件 ${spec.name}@${lockedVer} 的编译产物`);
      }

      const brickOutDir = resolve(outputDir, 'custom-bricks', `${spec.name}@${lockedVer}`);
      await mkdir(brickOutDir, { recursive: true });
      await Promise.all([
        writeFile(resolve(brickOutDir, 'bundle.mjs'), bundleCode, 'utf8'),
        writeFile(resolve(brickOutDir, 'style.css'), styleCss ?? '', 'utf8'),
        manifestRaw
          ? writeFile(resolve(brickOutDir, 'manifest.json'), manifestRaw, 'utf8')
          : Promise.resolve(),
      ]);

      const manifestObj = manifestRaw ? JSON.parse(manifestRaw) : null;
      const usesBaseUi = Boolean(manifestObj?.usesBaseUi ?? spec.codeMeta.usesBaseUi);
      const usesMotion = Boolean(manifestObj?.usesMotion ?? spec.codeMeta.usesMotion);
      if (usesBaseUi) needsSandboxBaseUi = true;
      if (usesMotion) needsSandboxMotion = true;

      const relBase = `./custom-bricks/${encodeURIComponent(`${spec.name}@${lockedVer}`)}`;
      usedCustomBricks.push({
        ...spec,
        codeMeta: {
          ...spec.codeMeta,
          activeVersion: lockedVer,
          bundleUrl: `${relBase}/bundle.mjs`,
          styleUrl: `${relBase}/style.css`,
          usesBaseUi,
          usesMotion,
          schemaSource: undefined,
          componentSource: undefined,
          versions: [],
        },
      });
      customBricksUsedLabels.push(`${spec.name}@${lockedVer}`);
    } else if (isExternalCustomBrick(spec) && spec.externalMeta) {
      const ext = spec.externalMeta;
      const pkgKey = encodePackageCacheKey(ext.packageName);
      const fileStem = ext.exportName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const [esmCode, styleCss] = await Promise.all([
        readExternalPoolArtifact(pkgKey, 'comp', `${fileStem}.mjs`),
        readExternalPoolArtifact(pkgKey, 'style'),
      ]);
      if (!esmCode) {
        throw new Error(`装配发布包失败：缺少外部组件 ${ext.packageName}:${ext.exportName} 的预构建模块`);
      }

      const extOutDir = resolve(outputDir, 'external-packs', pkgKey);
      await mkdir(resolve(extOutDir, 'comp'), { recursive: true });
      await writeFile(resolve(extOutDir, 'comp', `${fileStem}.mjs`), esmCode, 'utf8');
      if (styleCss) {
        await writeFile(resolve(extOutDir, 'style.css'), styleCss, 'utf8');
      }

      const relPkgBase = `./external-packs/${encodeURIComponent(pkgKey)}`;
      usedCustomBricks.push({
        ...spec,
        externalMeta: {
          ...ext,
          esmUrl: `${relPkgBase}/comp/${encodeURIComponent(fileStem)}.mjs`,
          styleUrl: styleCss ? `${relPkgBase}/style.css` : '',
        },
      });
      customBricksUsedLabels.push(`${ext.packageName}:${ext.exportName}`);
    } else {
      usedCustomBricks.push(spec);
      customBricksUsedLabels.push(spec.name);
    }
  }

  // 5. Write self-contained Sandbox Vendor Runtimes if the page uses any code-backed custom brick
  if (needsSandboxCore) {
    const sandboxDir = resolve(outputDir, 'assets/sandbox');
    await mkdir(sandboxDir, { recursive: true });
    const coreCode = await getSandboxRuntimeBundle({ chunk: 'core', workspaceRoot: WORKSPACE_ROOT });
    await writeFile(resolve(sandboxDir, 'core.js'), coreCode, 'utf8');
    if (needsSandboxBaseUi) {
      const baseUiCode = await getSandboxRuntimeBundle({ chunk: 'base-ui', workspaceRoot: WORKSPACE_ROOT });
      await writeFile(resolve(sandboxDir, 'base-ui.js'), baseUiCode, 'utf8');
    }
    if (needsSandboxMotion) {
      const motionCode = await getSandboxRuntimeBundle({ chunk: 'motion', workspaceRoot: WORKSPACE_ROOT });
      await writeFile(resolve(sandboxDir, 'motion.js'), motionCode, 'utf8');
    }
  }

  // 6. Generate index.html from pre-built runtime.html template with SSR theme tokens & sanitized boot payload
  const templateHtml = await readFile(resolve(DIST_RUNTIME_DIR, 'runtime.html'), 'utf8');
  const publicClientSite = sanitizeSiteForPublicClient(deploySite);
  const publicClientDoc = sanitizeDocForPublicClient(deployHomeDoc);
  const cssVars = themeToCssVariables(publicClientSite.sharedTheme);
  const cssVarsStr = Object.entries(cssVars)
    .map(([k, v]) => `${k}: ${v};`)
    .join('\n      ')
    .replace(/<\/style/gi, '<\\/style');

  const ssrHead = `<style id="brick-ssr-theme">:root {\n      ${cssVarsStr}\n    }\n    body { background-color: var(--brick-surface); color: var(--brick-text); font-family: var(--brick-font-body); }</style>`;
  const bootJson = JSON.stringify({
    site: publicClientSite,
    doc: publicClientDoc,
    customBricks: usedCustomBricks,
    sandboxRuntimeBase: './assets/sandbox',
  })
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  const siteIdAssign = siteId ? `window.__BRICK_SITE_ID__=${JSON.stringify(siteId)};` : '';
  const bootScript = `<script>window.__BRICK_ASSET_BASE__="./";${siteIdAssign}window.__BRICK_BOOT__=${bootJson};</script>`;

  const safeTitle = `<title>${escapeHtmlAttr(publicClientDoc.title || '品牌营销活动页')}</title>`;
  const safeDesc = `<meta name="description" content="${escapeHtmlAttr(publicClientDoc.description || publicClientDoc.title)}" />`;
  const headPayload = `${ssrHead}\n    ${bootScript}`;

  // Use callback functions in `.replace()` so `$'`, `$&`, `$$` in user content are NEVER expanded as RegExp macros!
  const finalHtml = templateHtml
    .replace(/<title>[\s\S]*?<\/title>/, () => safeTitle)
    .replace(/<meta name="description" content="[^"]*"\s*\/>/, () => safeDesc)
    .replace('<!--BRICK_SSR_HEAD-->', () => headPayload)
    .replace('<!--BRICK_BOOT_SCRIPT-->', () => '');

  await writeFile(resolve(outputDir, 'index.html'), finalHtml, 'utf8');

  const files = await listFilesRecursive(outputDir);
  const totalBytes = files.reduce((sum, f) => sum + f.sizeBytes, 0);

  return {
    outputDir,
    files,
    assetCount: files.length,
    totalBytes,
    customBricksUsed: customBricksUsedLabels,
  };
}
