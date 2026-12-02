import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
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
import { ensureRuntimeShellBuilt } from './assembler.js';

const currentDir = dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = resolve(currentDir, '../../../..');
const STUDIO_DIR = resolve(WORKSPACE_ROOT, 'apps/studio');
const DIST_RUNTIME_DIR = resolve(STUDIO_DIR, 'dist-runtime');
const CAMPAIGN_ASSETS_DIR = resolve(STUDIO_DIR, 'public/assets/campaigns');
const BRICKS_UI_DIR = resolve(WORKSPACE_ROOT, 'packages/bricks/src/ui');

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

const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
};

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
};

function escapeHtmlAttr(val: string): string {
  return String(val ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function escapeInlineScriptTag(code: string): string {
  return code.replace(/<\/script/gi, '<\\/script');
}

const SAFE_CAMPAIGN_FILE_RE = /^[a-zA-Z0-9._-]+$/;

function resolveSafeCampaignAssetPath(fileName: string): string | null {
  const clean = fileName.trim();
  if (!clean || !SAFE_CAMPAIGN_FILE_RE.test(clean) || clean.includes('..')) {
    return null;
  }
  const abs = resolve(CAMPAIGN_ASSETS_DIR, clean);
  if (!abs.startsWith(CAMPAIGN_ASSETS_DIR + sep)) {
    return null;
  }
  return abs;
}

async function readCampaignPhotoAsDataUrl(fileName: string): Promise<string> {
  const abs = resolveSafeCampaignAssetPath(fileName);
  if (!abs) return '';
  try {
    const buf = await readFile(abs);
    const mime = EXT_TO_MIME[extname(abs).toLowerCase()] ?? 'image/jpeg';
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return '';
  }
}

function toSiteDocInput(input: PageDocument | SiteDocument): SiteDocument {
  if (input.version === '2.0') {
    return normalizeSiteDocument(input);
  }
  return migratePageToSiteDocument(input);
}

/**
 * Builds a 100% offline, pixel-faithful single-file HTML export using the compiled
 * `apps/studio/dist-runtime` C-end shell, supporting both single-page PageDocument and
 * multi-page SiteDocument (with built-in Hash router `#/slug`).
 */
export async function buildUnifiedStandaloneHtml(docOrSite: PageDocument | SiteDocument): Promise<string> {
  await ensureRuntimeShellBuilt();
  const originalSite = toSiteDocInput(docOrSite);

  const assetById = new Map<string, string>();
  for (const a of originalSite.sharedAssets ?? []) {
    assetById.set(a.id, a.dataUrl);
  }
  for (const p of originalSite.pages) {
    for (const a of p.document.assets ?? []) {
      if (!assetById.has(a.id)) assetById.set(a.id, a.dataUrl);
    }
  }
  const artDataUrlCache = new Map<string, string>();

  const inlineArt = async (tokenOrPath: string): Promise<string> => {
    const fileName = tokenOrPath.startsWith('art://')
      ? ART_FILE_MAP[tokenOrPath] ?? 'hero-coffee.jpg'
      : tokenOrPath.replace(/^\/?assets\/campaigns\//, '');
    const cached = artDataUrlCache.get(fileName);
    if (cached !== undefined) return cached;
    const dataUrl = await readCampaignPhotoAsDataUrl(fileName);
    artDataUrlCache.set(fileName, dataUrl);
    return dataUrl;
  };

  const rewriteForOffline = async (val: unknown): Promise<unknown> => {
    if (typeof val === 'string') {
      if (val.startsWith('asset://')) {
        const resolved = assetById.get(val.slice('asset://'.length));
        if (resolved) return await rewriteForOffline(resolved);
        return await inlineArt('art://coffee-roast');
      }
      if (val.startsWith('art://') || val.startsWith('/assets/campaigns/')) {
        const inlined = await inlineArt(val);
        return inlined || val;
      }
      return val;
    }
    if (Array.isArray(val)) {
      return await Promise.all(val.map((item) => rewriteForOffline(item)));
    }
    if (val && typeof val === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        out[k] = await rewriteForOffline(v);
      }
      return out;
    }
    return val;
  };

  const offlineSite = (await rewriteForOffline(structuredClone(originalSite))) as SiteDocument;

  // Collect referenced custom bricks across all pages
  const allCustomBricks = await listCustomBricks();
  const customMap = new Map(allCustomBricks.map((b) => [b.name, b]));
  const usedTypes = new Set<string>();
  const lockedVersions: Record<string, string> = {};
  for (const page of offlineSite.pages) {
    Object.assign(lockedVersions, page.document.brickVersions ?? {});
    walkPageBlocks(page.document, (b) => usedTypes.add(b.type));
  }

  const usedCustomBricks: CustomBrickSpec[] = [];
  const inlineSandboxMap: Record<string, string> = {};
  const inlineExternalMap: Record<string, string> = {};
  let needsCore = false;
  let needsBaseUi = false;
  let needsMotion = false;

  for (const typeName of usedTypes) {
    const spec = customMap.get(typeName);
    if (!spec) continue;
    if (isCodeCustomBrick(spec) && spec.codeMeta) {
      needsCore = true;
      const lockedVer = lockedVersions[spec.name] || spec.codeMeta.activeVersion || '1.0.0';
      const [bundleCode, styleCss, manifestRaw] = await Promise.all([
        getCodeBrickArtifact(spec.name, lockedVer, 'bundle.mjs'),
        getCodeBrickArtifact(spec.name, lockedVer, 'style.css'),
        getCodeBrickArtifact(spec.name, lockedVer, 'manifest.json'),
      ]);
      if (!bundleCode) continue;

      const manifestObj = manifestRaw ? JSON.parse(manifestRaw) : null;
      const usesBaseUi = Boolean(manifestObj?.usesBaseUi ?? spec.codeMeta.usesBaseUi);
      const usesMotion = Boolean(manifestObj?.usesMotion ?? spec.codeMeta.usesMotion);
      if (usesBaseUi) needsBaseUi = true;
      if (usesMotion) needsMotion = true;

      const bundleKey = `inline://custom-bricks/${spec.name}@${lockedVer}/bundle.mjs`;
      const styleKey = `inline://custom-bricks/${spec.name}@${lockedVer}/style.css`;
      inlineSandboxMap[bundleKey] = bundleCode;
      inlineSandboxMap[styleKey] = styleCss ?? '';

      usedCustomBricks.push({
        ...spec,
        codeMeta: {
          ...spec.codeMeta,
          activeVersion: lockedVer,
          bundleUrl: bundleKey,
          styleUrl: styleKey,
          usesBaseUi,
          usesMotion,
          schemaSource: undefined,
          componentSource: undefined,
          versions: [],
        },
      });
    } else if (isExternalCustomBrick(spec) && spec.externalMeta) {
      const ext = spec.externalMeta;
      const pkgKey = encodePackageCacheKey(ext.packageName);
      const fileStem = ext.exportName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const [esmCode, styleCss] = await Promise.all([
        readExternalPoolArtifact(pkgKey, 'comp', `${fileStem}.mjs`),
        readExternalPoolArtifact(pkgKey, 'style'),
      ]);
      if (!esmCode) continue;
      const esmKey = `inline://external/${pkgKey}/comp/${fileStem}.mjs`;
      const styleKey = `inline://external/${pkgKey}/style.css`;
      inlineExternalMap[esmKey] = esmCode;
      if (styleCss) inlineExternalMap[styleKey] = styleCss;
      usedCustomBricks.push({
        ...spec,
        externalMeta: {
          ...ext,
          esmUrl: esmKey,
          styleUrl: styleCss ? styleKey : '',
        },
      });
    } else {
      usedCustomBricks.push(spec);
    }
  }

  if (needsCore) {
    inlineSandboxMap['inline://sandbox/core.js'] = await getSandboxRuntimeBundle({
      chunk: 'core',
      workspaceRoot: WORKSPACE_ROOT,
    });
    if (needsBaseUi) {
      inlineSandboxMap['inline://sandbox/base-ui.js'] = await getSandboxRuntimeBundle({
        chunk: 'base-ui',
        workspaceRoot: WORKSPACE_ROOT,
      });
    }
    if (needsMotion) {
      inlineSandboxMap['inline://sandbox/motion.js'] = await getSandboxRuntimeBundle({
        chunk: 'motion',
        workspaceRoot: WORKSPACE_ROOT,
      });
    }
  }

  const templateHtml = await readFile(resolve(DIST_RUNTIME_DIR, 'runtime.html'), 'utf8');
  const assetsDir = resolve(DIST_RUNTIME_DIR, 'assets');
  const assetFiles = await readdir(assetsDir);

  let inlinedCss = '';
  let inlinedEntryJs = '';
  for (const file of assetFiles) {
    if (file.endsWith('.css')) {
      inlinedCss += `${await readFile(resolve(assetsDir, file), 'utf8')}\n`;
    }
  }

  // Locate the main module script referenced by runtime.html
  const scriptMatch = templateHtml.match(/<script[^>]+src="([^"]+)"[^>]*><\/script>/i);
  if (scriptMatch?.[1]) {
    const relJs = scriptMatch[1].replace(/^\.\//, '');
    inlinedEntryJs = await readFile(resolve(DIST_RUNTIME_DIR, relJs), 'utf8');
  }

  // Sanitize private merchant credentials from offline export payload across all pages
  offlineSite.sharedAssets = [];
  for (const page of offlineSite.pages) {
    const pDoc = page.document;
    if (pDoc.dataSource) {
      pDoc.dataSource = { ...pDoc.dataSource, headers: [] };
    }
    pDoc.links = [];
    pDoc.assets = [];
    walkPageBlocks(pDoc, (block) => {
      if (block.type === 'LeadForm' && block.props && 'webhookUrl' in block.props) {
        block.props.webhookUrl = '';
      }
    });
  }
  const offlineDoc = getSiteHomePage(offlineSite).document;

  const cssVars = themeToCssVariables(offlineSite.sharedTheme);
  const cssVarsStr = Object.entries(cssVars)
    .map(([k, v]) => `${k}: ${v};`)
    .join('\n      ')
    .replace(/<\/style/gi, '<\\/style');

  const bootJson = JSON.stringify({
    site: offlineSite,
    doc: offlineDoc,
    customBricks: usedCustomBricks,
    sandboxRuntimeBase: 'inline://sandbox',
  })
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  const sandboxMapJson = JSON.stringify(inlineSandboxMap).replace(/</g, '\\u003c');
  const externalMapJson = JSON.stringify(inlineExternalMap).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlAttr(offlineSite.name || offlineDoc.title || '品牌营销活动页')}</title>
  <meta name="description" content="${escapeHtmlAttr(offlineDoc.description || offlineDoc.title)}" />
  <style id="brick-ssr-theme">
    :root {
      ${cssVarsStr}
    }
    body { background-color: var(--brick-surface); color: var(--brick-text); font-family: var(--brick-font-body); margin: 0; }
  </style>
  <style id="brick-runtime-css">${inlinedCss.replace(/<\/style/gi, '<\\/style')}</style>
  <script>
    window.__BRICK_ASSET_BASE__ = "./";
    window.__BRICK_INLINE_SANDBOX__ = ${sandboxMapJson};
    window.__BRICK_INLINE_EXTERNAL__ = ${externalMapJson};
    window.__BRICK_BOOT__ = ${bootJson};
  </script>
</head>
<body>
  <div id="root"></div>
  <script type="module">${escapeInlineScriptTag(inlinedEntryJs)}</script>
</body>
</html>`;
}

export interface ExportedProjectFile {
  path: string;
  contentBase64?: string;
  contentText?: string;
}

/**
 * Generates a real, runnable React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Base UI + Shadcn
 * project directory as a list of files ready to be zipped and downloaded (supporting both single-page
 * PageDocument and multi-page SiteDocument with `#/slug` Hash routing).
 */
export async function buildViteProjectFiles(docOrSite: PageDocument | SiteDocument): Promise<ExportedProjectFile[]> {
  const files: ExportedProjectFile[] = [];
  const originalSite = toSiteDocInput(docOrSite);
  const assetById = new Map<string, string>();
  for (const a of originalSite.sharedAssets ?? []) {
    assetById.set(a.id, a.dataUrl);
  }
  for (const p of originalSite.pages) {
    for (const a of p.document.assets ?? []) {
      if (!assetById.has(a.id)) assetById.set(a.id, a.dataUrl);
    }
  }
  const usedCampaignFiles = new Set<string>();
  const extractedMedia = new Map<string, string>();

  const rewriteMediaForVite = async (val: unknown): Promise<unknown> => {
    if (typeof val === 'string') {
      if (val.startsWith('asset://')) {
        const resolved = assetById.get(val.slice('asset://'.length));
        if (resolved) return await rewriteMediaForVite(resolved);
        usedCampaignFiles.add('hero-coffee.jpg');
        return './assets/campaigns/hero-coffee.jpg';
      }
      if (val.startsWith('data:image/')) {
        const existing = extractedMedia.get(val);
        if (existing) return existing;
        const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(val);
        if (!m) return val;
        const ext = MIME_TO_EXT[m[1]!.toLowerCase()] ?? 'png';
        const b64 = m[2]!;
        const hash = createHash('sha256').update(Buffer.from(b64, 'base64')).digest('hex').slice(0, 10);
        const rel = `./assets/media/${hash}.${ext}`;
        extractedMedia.set(val, rel);
        files.push({ path: `public/assets/media/${hash}.${ext}`, contentBase64: b64 });
        return rel;
      }
      if (val.startsWith('art://')) {
        const file = ART_FILE_MAP[val] ?? 'hero-coffee.jpg';
        usedCampaignFiles.add(file);
        return `./assets/campaigns/${file}`;
      }
      if (val.startsWith('/assets/campaigns/')) {
        const file = val.replace(/^\/assets\/campaigns\//, '');
        if (!resolveSafeCampaignAssetPath(file)) {
          return './assets/campaigns/hero-coffee.jpg';
        }
        usedCampaignFiles.add(file);
        return `./assets/campaigns/${file}`;
      }
      return val;
    }
    if (Array.isArray(val)) return await Promise.all(val.map(rewriteMediaForVite));
    if (val && typeof val === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        out[k] = await rewriteMediaForVite(v);
      }
      return out;
    }
    return val;
  };

  const projectSite = (await rewriteMediaForVite(structuredClone(originalSite))) as SiteDocument;
  const projectDoc = getSiteHomePage(projectSite).document;

  // Include referenced campaign photos in public/assets/campaigns/
  for (const file of usedCampaignFiles) {
    const abs = resolveSafeCampaignAssetPath(file);
    if (!abs) continue;
    try {
      const buf = await readFile(abs);
      files.push({ path: `public/assets/campaigns/${file}`, contentBase64: buf.toString('base64') });
    } catch {
      // Skip missing optional asset
    }
  }

  // Copy real Shadcn + Base UI primitives from packages/bricks/src/ui/
  try {
    const uiEntries = await readdir(BRICKS_UI_DIR);
    for (const fileName of uiEntries) {
      if (!fileName.endsWith('.ts') && !fileName.endsWith('.tsx')) continue;
      let src = await readFile(resolve(BRICKS_UI_DIR, fileName), 'utf8');
      // Rewrite internal BrandThemeProvider import in dialog.tsx to local ../theme
      src = src
        .replace(/from '\.\.\/theme\/BrandThemeProvider\.js'/g, "from '../theme'")
        .replace(/from '@brick\/spec'/g, "from '../theme'");
      files.push({ path: `src/ui/${fileName}`, contentText: src });
    }
  } catch {
    // Fallback handled if UI directory unavailable
  }

  // Include archived source files of any code-backed custom bricks used across all pages
  const allCustomBricks = await listCustomBricks();
  const customMap = new Map(allCustomBricks.map((b) => [b.name, b]));
  const usedTypes = new Set<string>();
  const lockedVersions: Record<string, string> = {};
  for (const page of projectSite.pages) {
    Object.assign(lockedVersions, page.document.brickVersions ?? {});
    walkPageBlocks(page.document, (b) => usedTypes.add(b.type));
  }

  const exportedCustomBricks: Array<{ name: string; label: string; kind: 'code' | 'declarative' }> = [];
  for (const typeName of usedTypes) {
    const spec = customMap.get(typeName);
    if (!spec) continue;
    if (isCodeCustomBrick(spec) && spec.codeMeta) {
      const lockedVer = lockedVersions[spec.name] || spec.codeMeta.activeVersion || '1.0.0';
      const [schemaSrc, compSrc] = await Promise.all([
        getCodeBrickArtifact(spec.name, lockedVer, 'schema.ts'),
        getCodeBrickArtifact(spec.name, lockedVer, 'index.tsx'),
      ]);
      if (schemaSrc && compSrc) {
        files.push({ path: `src/custom-bricks/${spec.name}/schema.ts`, contentText: schemaSrc });
        files.push({ path: `src/custom-bricks/${spec.name}/index.tsx`, contentText: compSrc });
        exportedCustomBricks.push({ name: spec.name, label: spec.label, kind: 'code' });
      }
    } else {
      exportedCustomBricks.push({ name: spec.name, label: spec.label, kind: 'declarative' });
    }
  }

  const cssVars = themeToCssVariables(projectDoc.theme);
  const cssVarsDecl = Object.entries(cssVars)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n');

  files.push({
    path: 'package.json',
    contentText: JSON.stringify(
      {
        name: 'brickloom-exported-campaign',
        private: true,
        version: '0.1.0',
        type: 'module',
        scripts: {
          dev: 'vite',
          build: 'tsc --noEmit && vite build',
          preview: 'vite preview',
        },
        dependencies: {
          '@base-ui/react': '^1.9.0',
          'class-variance-authority': '^0.7.1',
          clsx: '^2.1.1',
          'lucide-react': '^0.487.0',
          react: '^19.1.0',
          'react-dom': '^19.1.0',
          'tailwind-merge': '^3.7.1',
        },
        devDependencies: {
          '@tailwindcss/vite': '^4.1.4',
          '@types/react': '^19.1.0',
          '@types/react-dom': '^19.1.0',
          '@vitejs/plugin-react': '^4.4.0',
          tailwindcss: '^4.1.4',
          typescript: '^5.8.2',
          vite: '^6.2.5',
        },
      },
      null,
      2,
    ),
  });

  files.push({
    path: 'tsconfig.json',
    contentText: JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
          module: 'ESNext',
          moduleResolution: 'Bundler',
          jsx: 'react-jsx',
          strict: true,
          noEmit: true,
          resolveJsonModule: true,
          isolatedModules: true,
          skipLibCheck: true,
        },
        include: ['src'],
      },
      null,
      2,
    ),
  });

  files.push({
    path: 'vite.config.ts',
    contentText: `import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
});
`,
  });

  files.push({
    path: 'index.html',
    contentText: `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtmlAttr(projectDoc.title)}</title>
    <meta name="description" content="${escapeHtmlAttr(projectDoc.description || projectDoc.title)}" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
  });

  files.push({
    path: 'src/index.css',
    contentText: `@import "tailwindcss";

:root {
${cssVarsDecl}
}

body {
  margin: 0;
  background-color: var(--brick-surface);
  color: var(--brick-text);
  font-family: var(--brick-font-body);
  -webkit-font-smoothing: antialiased;
}
`,
  });

  files.push({
    path: 'src/theme.ts',
    contentText: `import React, { createContext, useContext } from 'react';
import pageData from './page.schema.json';

export type BrandThemeTokens = typeof pageData.theme;

const BrandThemeContext = createContext<BrandThemeTokens>(pageData.theme);
const PortalHostContext = createContext<HTMLElement | null>(null);

export const useBrandTheme = () => useContext(BrandThemeContext);
export const useBrandPortalContainer = () => useContext(PortalHostContext);

export function themeToCssVariables(theme: BrandThemeTokens): Record<string, string> {
  return {
    '--brick-primary': theme.primaryColor,
    '--brick-primary-hover': theme.primaryHover,
    '--brick-on-primary': theme.onPrimaryColor,
    '--brick-primary-tint': theme.primaryTint,
    '--brick-accent': theme.accentColor,
    '--brick-surface': theme.surfaceColor,
    '--brick-surface-elevated': theme.surfaceElevated,
    '--brick-text': theme.textPrimary,
    '--brick-text-muted': theme.textSecondary,
    '--brick-border': theme.borderColor,
    '--brick-radius': \`\${theme.radiusPx}px\`,
    '--brick-radius-lg': \`\${Math.min(28, theme.radiusPx + 6)}px\`,
    '--background': theme.surfaceColor,
    '--foreground': theme.textPrimary,
    '--card': theme.surfaceElevated,
    '--card-foreground': theme.textPrimary,
    '--primary': theme.primaryColor,
    '--primary-foreground': theme.onPrimaryColor,
    '--border': theme.borderColor,
    '--radius': \`\${theme.radiusPx}px\`,
  };
}

export const BrandThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [portalEl, setPortalEl] = React.useState<HTMLElement | null>(null);
  return React.createElement(
    BrandThemeContext.Provider,
    { value: pageData.theme },
    React.createElement(
      PortalHostContext.Provider,
      { value: portalEl },
      React.createElement(
        'div',
        { 'data-brick-root': 'true', className: 'min-h-screen w-full' },
        children,
        React.createElement('div', { ref: setPortalEl, 'data-brick-portal-host': 'true' }),
      ),
    ),
  );
};
`,
  });

  files.push({
    path: 'src/site.schema.json',
    contentText: JSON.stringify(projectSite, null, 2),
  });

  files.push({
    path: 'src/page.schema.json',
    contentText: JSON.stringify(projectDoc, null, 2),
  });

  files.push({
    path: 'src/components/BrickRenderer.tsx',
    contentText: generateExportedReactRendererSource(),
  });

  files.push({
    path: 'src/App.tsx',
    contentText: `import React, { useEffect, useMemo, useState } from 'react';
import siteData from './site.schema.json';
import { BrandThemeProvider } from './theme';
import { BrickPageRenderer } from './components/BrickRenderer';

export function App() {
  const [hash, setHash] = useState(() => (typeof window !== 'undefined' ? window.location.hash : ''));

  useEffect(() => {
    const onHash = () => {
      setHash(window.location.hash);
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const pages = siteData.pages as Array<{ id: string; slug: string; title: string; isHome?: boolean; document: any }>;
  const homePage = pages.find((p) => p.id === siteData.homePageId) ?? pages.find((p) => p.isHome) ?? pages[0]!;

  const activePage = useMemo(() => {
    const cleaned = hash.replace(/^#/, '').split('?')[0] ?? '';
    if (!cleaned || cleaned === '/') return homePage;
    const norm = cleaned.startsWith('/') ? cleaned : '/' + cleaned;
    return pages.find((p) => p.slug === norm || p.id === cleaned) ?? homePage;
  }, [hash, homePage, pages]);

  const handleNavigate = (href: string) => {
    if (href === 'page://__back__') {
      window.history.back();
      return;
    }
    if (href.startsWith('page://')) {
      const id = href.slice('page://'.length).trim();
      const target = pages.find((p) => p.id === id);
      if (target) {
        window.location.hash = target.slug === '/' ? '#/' : '#' + target.slug;
      }
      return;
    }
    if (href.startsWith('/')) {
      const target = pages.find((p) => p.slug === href);
      if (target) {
        window.location.hash = target.slug === '/' ? '#/' : '#' + target.slug;
      }
    }
  };

  return (
    <BrandThemeProvider>
      <BrickPageRenderer doc={activePage.document} pages={pages} activePageId={activePage.id} onNavigate={handleNavigate} />
    </BrandThemeProvider>
  );
}

export default App;
`,
  });

  files.push({
    path: 'src/main.tsx',
    contentText: `import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
`,
  });

  files.push({
    path: 'README.md',
    contentText: `# ${projectDoc.title}

由 **Brickloom Studio** 导出的 **React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Shadcn Blocks & Base UI** 真实源码工程。

## 目录结构
- \`src/page.schema.json\` — 完整页面协议（含主题 Token、区块配置、嵌套 \`zones\` 与数据源配置）
- \`src/ui/\` — 基于 \`@base-ui/react\` 与 Tailwind v4 构建的 Shadcn 基础原语（Button / Card / Dialog / Accordion / Field）
- \`src/components/BrickRenderer.tsx\` — 响应式营销区块渲染器（支持 \`SectionSplit\` 递归嵌套）
${exportedCustomBricks.length > 0 ? `- \`src/custom-bricks/\` — 页面引用的自定义组件源码（${exportedCustomBricks.map((c) => c.name).join(', ')}）\n` : ''}- \`public/assets/\` — 页面用到的高清摄影底图与商家上传素材

## 启动与构建

\`\`\`bash
pnpm install
pnpm dev      # 启动本地开发预览
pnpm build    # TypeScript 检查并打包生产静态站点至 dist/
\`\`\`
`,
  });

  return files;
}

function generateExportedReactRendererSource(): string {
  return `import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, Copy, MessageCircle } from 'lucide-react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldControl,
  FieldError,
  FieldLabel,
  Form,
  Textarea,
} from '../ui';

interface BrickNode {
  id: string;
  type: string;
  props: Record<string, any>;
}

interface PageDoc {
  title: string;
  theme: Record<string, any>;
  blocks: BrickNode[];
  zones?: Record<string, BrickNode[]>;
}

function visClass(v?: string): string {
  if (v === 'h5-only') return 'block md:hidden';
  if (v === 'pc-only') return 'hidden md:block';
  return 'block';
}

const CountdownBlock: React.FC<{ p: Record<string, any> }> = ({ p }) => {
  const [clock, setClock] = useState('17:59:59');
  useEffect(() => {
    const update = () => {
      const end = Date.parse(String(p.endTimeIso || ''));
      const now = Date.now();
      const diff = Number.isFinite(end) && end > now ? end - now : 0;
      if (diff <= 0 && Number.isFinite(end) && p.expiredBehavior === 'message') {
        setClock('00:00:00');
        return;
      }
      const ms = diff > 0 ? diff : 18 * 3600000 - (now % (18 * 3600000));
      const s = Math.floor(ms / 1000);
      const h = String(Math.floor((s % 86400) / 3600)).padStart(2, '0');
      const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
      const r = String(s % 60).padStart(2, '0');
      setClock(\`\${h}:\${m}:\${r}\`);
    };
    update();
    const t = window.setInterval(update, 1000);
    return () => window.clearInterval(t);
  }, [p.endTimeIso, p.expiredBehavior]);

  return (
    <section
      className={\`\${visClass(p.visibility)} py-3 text-sm font-semibold\`}
      style={{ backgroundColor: 'var(--brick-primary)', color: 'var(--brick-on-primary)' }}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 sm:px-8">
        <span>{p.title}</span>
        <div className="flex items-center gap-2.5">
          <span className="rounded-md bg-white/15 px-2.5 py-1 font-mono tabular-nums">{clock}</span>
          {p.ctaText && (
            <a
              href={p.ctaUrl || '#products'}
              className="rounded-full px-3 py-1 text-xs font-bold"
              style={{
                backgroundColor: p.buttonBgColor || 'var(--brick-on-primary)',
                color: p.buttonTextColor || 'var(--brick-primary)',
              }}
            >
              {p.ctaText} →
            </a>
          )}
        </div>
      </div>
    </section>
  );
};

const LeadFormBlock: React.FC<{ p: Record<string, any> }> = ({ p }) => {
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const onSubmit = async (values: Record<string, any>) => {
    const name = String(values.name || '').trim();
    const phone = String(values.phone || '').trim();
    if (!name || !/^1[3-9]\\d{9}$/.test(phone)) {
      setErrors({
        ...(name ? {} : { name: '请填写您的称呼' }),
        ...(/^1[3-9]\\d{9}$/.test(phone) ? {} : { phone: '请输入有效的 11 位手机号' }),
      });
      return;
    }
    setErrors({});
    if (p.webhookUrl && String(p.webhookUrl).startsWith('http')) {
      fetch(String(p.webhookUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone, note: values.note || '', submittedAt: new Date().toISOString() }),
      }).catch(() => {});
    }
    setOpen(true);
  };

  return (
    <section
      id="lead-form"
      className={\`\${visClass(p.visibility)} py-14 sm:py-20\`}
      style={{ backgroundColor: 'var(--brick-surface-elevated)', borderBottom: '1px solid var(--brick-border)' }}
    >
      <div className="mx-auto max-w-3xl px-5 sm:px-8">
        <Card>
          <CardContent className="p-6 sm:p-8">
            <h2 className="text-2xl font-bold tracking-tight">{p.title}</h2>
            {p.subtitle && (
              <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>
                {p.subtitle}
              </p>
            )}
            <Form errors={errors} onFormSubmit={onSubmit} className="mt-6 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field name="name">
                  <FieldLabel>您的称呼</FieldLabel>
                  <FieldControl required placeholder="林先生 / 陈女士" />
                  <FieldError />
                </Field>
                <Field name="phone">
                  <FieldLabel>手机号码</FieldLabel>
                  <FieldControl type="tel" required pattern="^1[3-9]\\d{9}$" maxLength={11} placeholder="11 位手机号" />
                  <FieldError />
                </Field>
              </div>
              <Field name="note">
                <FieldLabel>需求备注（选填）</FieldLabel>
                <Textarea name="note" rows={3} placeholder={p.notePlaceholder} />
              </Field>
              <Button
                type="submit"
                size="lg"
                className="w-full"
                style={{
                  backgroundColor: p.buttonBgColor || 'var(--brick-primary)',
                  color: p.buttonTextColor || 'var(--brick-on-primary)',
                }}
              >
                {p.submitText || '立即提交'}
              </Button>
            </Form>
          </CardContent>
        </Card>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent maxWidthClass="max-w-[380px]">
          <div className="flex flex-col items-center pt-2 text-center">
            <CheckCircle2 className="h-10 w-10" style={{ color: 'var(--brick-primary)' }} />
            <DialogHeader className="mt-3">
              <DialogTitle>提交成功</DialogTitle>
              <DialogDescription>{p.successMessage || '我们已收到您的预约信息。'}</DialogDescription>
            </DialogHeader>
          </div>
          <DialogFooter>
            <DialogClose render={<Button className="w-full" />}>我知道了</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
};

const FaqBlock: React.FC<{ p: Record<string, any> }> = ({ p }) => {
  const faqs: Array<{ question: string; answer: string }> = Array.isArray(p.faqs) ? p.faqs : [];
  return (
    <section id="faq" className={\`\${visClass(p.visibility)} py-14 sm:py-20\`}>
      <div className="mx-auto max-w-3xl px-5 sm:px-8">
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{p.title}</h2>
        {p.subtitle && (
          <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>
            {p.subtitle}
          </p>
        )}
        <Accordion defaultValue={['0']} className="mt-6">
          {faqs.map((f, idx) => (
            <AccordionItem key={\`\${f.question}-\${idx}\`} value={String(idx)}>
              <AccordionTrigger>{f.question}</AccordionTrigger>
              <AccordionContent>{f.answer}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
};

const StickyBarBlock: React.FC<{ p: Record<string, any> }> = ({ p }) => {
  const [open, setOpen] = useState(false);
  return (
    <div
      className={\`\${visClass(p.visibility)} sticky bottom-0 z-40 border-t px-4 py-3 backdrop-blur\`}
      style={{ backgroundColor: 'var(--brick-surface-elevated)', borderColor: 'var(--brick-border)' }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <div>
          <strong className="text-xl font-extrabold" style={{ color: p.numberColor || 'var(--brick-primary)' }}>
            {p.priceText}
          </strong>
          {p.originalPriceText && (
            <span className="ml-2 text-xs line-through" style={{ color: 'var(--brick-text-muted)' }}>
              {p.originalPriceText}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {p.supportButtonText && (
            <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
              <MessageCircle className="h-4 w-4" />
              <span>{p.supportButtonText}</span>
            </Button>
          )}
          <a
            href={p.ctaUrl || '#lead-form'}
            className="inline-flex h-10 items-center rounded-lg px-5 text-sm font-semibold"
            style={{
              backgroundColor: p.buttonBgColor || 'var(--brick-primary)',
              color: p.buttonTextColor || 'var(--brick-on-primary)',
            }}
          >
            {p.ctaText || '立即抢购'}
          </a>
        </div>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent maxWidthClass="max-w-[360px]">
          <DialogHeader>
            <DialogTitle>专属客服微信</DialogTitle>
            <DialogDescription>{p.supportNote || '添加客服获取专属优惠'}</DialogDescription>
          </DialogHeader>
          <div className="mt-4 flex items-center justify-between rounded-lg border px-3 py-2 text-sm font-mono">
            <span>{p.supportWechatId}</span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => navigator.clipboard?.writeText(String(p.supportWechatId || ''))}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
          <DialogFooter>
            <DialogClose render={<Button className="w-full" />}>关闭</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

const CouponStripBlock: React.FC<{ p: Record<string, any> }> = ({ p }) => {
  const [claimed, setClaimed] = useState<Record<string, boolean>>({});
  const coupons: any[] = Array.isArray(p.coupons) ? p.coupons : [];
  return (
    <section id="coupons" className={\`\${visClass(p.visibility)} py-14\`}>
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{p.title}</h2>
        <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{p.subtitle}</p>
        <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {coupons.map((c, idx) => (
            <Card key={\`\${c.code}-\${idx}\`} className="flex overflow-hidden">
              <div
                className="flex w-28 shrink-0 flex-col items-center justify-center border-r border-dashed p-3 text-center"
                style={{ backgroundColor: 'var(--brick-primary-tint)', borderColor: 'var(--brick-border)' }}
              >
                <div className="text-xl font-extrabold" style={{ color: p.numberColor || 'var(--brick-primary)' }}>
                  {c.discount}
                </div>
                <div className="mt-1 text-[11px]" style={{ color: 'var(--brick-text-muted)' }}>{c.condition}</div>
              </div>
              <div className="flex flex-1 flex-col justify-between gap-2 p-4">
                <div>
                  <div className="font-semibold">{c.title}</div>
                  <div className="text-xs" style={{ color: 'var(--brick-text-muted)' }}>券码：{c.code}</div>
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(String(c.code || '')).catch(() => {});
                    setClaimed((prev) => ({ ...prev, [c.code]: true }));
                  }}
                >
                  {claimed[c.code] ? <><Check className="h-3.5 w-3.5" /> 已领取</> : '立即领取'}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
};

function renderSingleBlock(block: BrickNode, doc: PageDoc): React.ReactNode {
  const p = block.props ?? {};
  switch (block.type) {
    case 'SiteNavbar': {
      const links: Array<{ label: string; linkUrl: string }> = Array.isArray(p.links) ? p.links : [];
      return (
        <header
          className={\`\${visClass(p.visibility)} \${p.sticky ? 'sticky top-0 z-40' : ''} border-b px-5 py-3 backdrop-blur-md\`}
          style={{ backgroundColor: 'var(--brick-surface)', borderColor: 'var(--brick-border)' }}
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <a href="#/" className="text-base font-bold tracking-tight">
              {p.brandText || doc.theme?.brandName || doc.title}
            </a>
            <nav className="hidden items-center gap-5 text-sm font-medium md:flex">
              {links.map((lk, idx) => (
                <a key={\`\${lk.label}-\${idx}\`} href={lk.linkUrl || '#/'} className="hover:opacity-80">
                  {lk.label}
                </a>
              ))}
            </nav>
            {p.ctaText && (
              <a
                href={p.ctaUrl || '#lead-form'}
                className="rounded-lg px-4 py-1.5 text-xs font-semibold"
                style={{
                  backgroundColor: p.buttonBgColor || 'var(--brick-primary)',
                  color: p.buttonTextColor || 'var(--brick-on-primary)',
                }}
              >
                {p.ctaText}
              </a>
            )}
          </div>
        </header>
      );
    }
    case 'CountdownBar':
      return <CountdownBlock p={p} />;
    case 'HeroPromo':
      return (
        <section id="hero" className={\`\${visClass(p.visibility)} py-14 sm:py-20\`}>
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-5 sm:px-8 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">{p.headline}</h1>
              <p className="mt-4 text-base leading-relaxed" style={{ color: 'var(--brick-text-muted)' }}>
                {p.subheadline}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a
                  href={p.ctaUrl || '#products'}
                  className="inline-flex h-11 items-center rounded-lg px-6 text-sm font-semibold"
                  style={{
                    backgroundColor: p.buttonBgColor || 'var(--brick-primary)',
                    color: p.buttonTextColor || 'var(--brick-on-primary)',
                  }}
                >
                  {p.ctaText || '立即抢购'}
                </a>
                {p.secondaryCtaText && (
                  <a
                    href={p.secondaryCtaUrl || '#coupons'}
                    className="inline-flex h-11 items-center rounded-lg border px-5 text-sm font-semibold"
                    style={{ borderColor: 'var(--brick-border)' }}
                  >
                    {p.secondaryCtaText}
                  </a>
                )}
              </div>
            </div>
            <div className="overflow-hidden rounded-2xl border lg:col-span-6" style={{ borderColor: 'var(--brick-border)' }}>
              <img src={p.imageUrl} alt={p.headline} className="aspect-[4/3] w-full object-cover" />
            </div>
          </div>
        </section>
      );
    case 'CouponStrip':
      return <CouponStripBlock p={p} />;
    case 'ProductShowcase': {
      const products: any[] = Array.isArray(p.products) ? p.products : [];
      return (
        <section id="products" className={\`\${visClass(p.visibility)} py-14\`}>
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{p.title}</h2>
            <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{p.subtitle}</p>
            <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((item, idx) => (
                <Card key={\`\${item.name}-\${idx}\`} className="overflow-hidden">
                  <img src={item.imageUrl} alt={item.name} className="aspect-[4/3] w-full object-cover" />
                  <CardContent className="p-5">
                    <h3 className="text-base font-bold">{item.name}</h3>
                    <p className="mt-1 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{item.subtitle}</p>
                    <div className="mt-4 flex items-center justify-between">
                      <div>
                        <strong className="text-xl font-extrabold" style={{ color: p.numberColor || 'var(--brick-primary)' }}>
                          {item.price}
                        </strong>
                        {item.originalPrice && (
                          <span className="ml-2 text-xs line-through" style={{ color: 'var(--brick-text-muted)' }}>
                            {item.originalPrice}
                          </span>
                        )}
                      </div>
                      <a
                        href={item.buyUrl || '#lead-form'}
                        className="rounded-lg px-3.5 py-2 text-xs font-semibold"
                        style={{
                          backgroundColor: p.buttonBgColor || 'var(--brick-primary)',
                          color: p.buttonTextColor || 'var(--brick-on-primary)',
                        }}
                      >
                        {item.buyButtonText || p.buyButtonText || '立即选购'}
                      </a>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>
      );
    }
    case 'FeatureBento': {
      const items: any[] = Array.isArray(p.items) ? p.items : [];
      return (
        <section id="features" className={\`\${visClass(p.visibility)} py-14\`}>
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{p.title}</h2>
            <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{p.subtitle}</p>
            <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((it, idx) => (
                <Card key={\`\${it.title}-\${idx}\`}>
                  <CardContent className="p-6">
                    <div className="text-2xl font-extrabold" style={{ color: p.numberColor || 'var(--brick-primary)' }}>
                      {it.metric}
                    </div>
                    <h3 className="mt-2 text-base font-bold">{it.title}</h3>
                    <p className="mt-1 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{it.description}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>
      );
    }
    case 'MarqueeReviews': {
      const reviews: any[] = Array.isArray(p.reviews) ? p.reviews : [];
      return (
        <section id="reviews" className={\`\${visClass(p.visibility)} py-14\`}>
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{p.title}</h2>
            <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{p.subtitle}</p>
            <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {reviews.map((r, idx) => (
                <Card key={\`\${r.author}-\${idx}\`}>
                  <CardContent className="p-5">
                    <p className="text-sm leading-relaxed">“{r.content}”</p>
                    <div className="mt-3 text-xs font-semibold">
                      {r.author} <span style={{ color: 'var(--brick-text-muted)' }}>· {r.role}</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>
      );
    }
    case 'PricingTiers': {
      const tiers: any[] = Array.isArray(p.tiers) ? p.tiers : [];
      return (
        <section id="pricing" className={\`\${visClass(p.visibility)} py-14\`}>
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{p.title}</h2>
            <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{p.subtitle}</p>
            <div className="mt-7 grid grid-cols-1 gap-5 lg:grid-cols-3">
              {tiers.map((t, idx) => (
                <Card key={\`\${t.name}-\${idx}\`}>
                  <CardContent className="flex h-full flex-col p-6">
                    <h3 className="text-lg font-bold">{t.name}</h3>
                    <p className="mt-1 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{t.description}</p>
                    <div className="mt-4 text-3xl font-extrabold" style={{ color: p.numberColor || 'var(--brick-primary)' }}>
                      {t.price}
                    </div>
                    <ul className="my-5 flex-1 space-y-2 text-sm">
                      {String(t.featuresText || '')
                        .split(/[|｜、\\n]/)
                        .filter(Boolean)
                        .map((feat, fi) => (
                          <li key={\`\${fi}\`}>✓ {feat}</li>
                        ))}
                    </ul>
                    <a
                      href={t.ctaUrl || '#lead-form'}
                      className="inline-flex h-10 w-full items-center justify-center rounded-lg text-sm font-semibold"
                      style={{
                        backgroundColor: t.highlighted ? p.buttonBgColor || 'var(--brick-primary)' : 'transparent',
                        color: t.highlighted ? p.buttonTextColor || 'var(--brick-on-primary)' : 'var(--brick-text)',
                        border: '1px solid var(--brick-border)',
                      }}
                    >
                      {t.ctaText}
                    </a>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>
      );
    }
    case 'LeadForm':
      return <LeadFormBlock p={p} />;
    case 'FaqAccordion':
      return <FaqBlock p={p} />;
    case 'StickyBottomCta':
      return <StickyBarBlock p={p} />;
    case 'SectionSplit': {
      const leftNodes: BrickNode[] = Array.isArray(p.leftSlot)
        ? p.leftSlot
        : doc.zones?.[\`\${block.id}:leftSlot\`] ?? [];
      const rightNodes: BrickNode[] = Array.isArray(p.rightSlot)
        ? p.rightSlot
        : doc.zones?.[\`\${block.id}:rightSlot\`] ?? [];
      const leftSpan = p.ratio === '60-40' ? 'lg:col-span-7' : p.ratio === '40-60' ? 'lg:col-span-5' : 'lg:col-span-6';
      const rightSpan = p.ratio === '60-40' ? 'lg:col-span-5' : p.ratio === '40-60' ? 'lg:col-span-7' : 'lg:col-span-6';
      return (
        <section className={\`\${visClass(p.visibility)} py-8\`}>
          <div
            className="mx-auto grid max-w-6xl grid-cols-1 px-5 sm:px-8 lg:grid-cols-12"
            style={{ gap: \`\${p.gapPx ?? 24}px\` }}
          >
            <div className={leftSpan}>
              {leftNodes.map((child, idx) => (
                <React.Fragment key={child.id || \`left-\${idx}\`}>{renderSingleBlock(child, doc)}</React.Fragment>
              ))}
            </div>
            <div className={rightSpan}>
              {rightNodes.map((child, idx) => (
                <React.Fragment key={child.id || \`right-\${idx}\`}>{renderSingleBlock(child, doc)}</React.Fragment>
              ))}
            </div>
          </div>
        </section>
      );
    }
    default:
      return p.headline ? (
        <section className={\`\${visClass(p.visibility)} py-12\`}>
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <Card>
              <CardContent className="grid grid-cols-1 items-center gap-6 p-6 lg:grid-cols-2">
                <div>
                  <h2 className="text-2xl font-bold">{p.headline}</h2>
                  {p.subheadline && (
                    <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{p.subheadline}</p>
                  )}
                </div>
                {p.imageUrl && <img src={p.imageUrl} alt={p.headline} className="aspect-[4/3] w-full rounded-xl object-cover" />}
              </CardContent>
            </Card>
          </div>
        </section>
      ) : null;
  }
}

export const BrickPageRenderer: React.FC<{
  doc: PageDoc;
  pages?: Array<{ id: string; slug: string; title: string }>;
  activePageId?: string;
  onNavigate?: (href: string) => void;
}> = ({ doc, onNavigate }) => {
  const handleClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target instanceof Element ? e.target.closest('a[href]') : null;
    if (!target) return;
    const href = target.getAttribute('href') || '';
    if (href.startsWith('page://') || (href.startsWith('/') && onNavigate)) {
      e.preventDefault();
      onNavigate?.(href);
    } else if (href.startsWith('#') && href.length > 1 && !href.startsWith('#/')) {
      const el = document.getElementById(href.slice(1));
      if (el) {
        e.preventDefault();
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  return (
    <main className="min-h-screen w-full" onClick={handleClick}>
      {(doc.blocks ?? []).map((block) => (
        <React.Fragment key={block.id}>{renderSingleBlock(block, doc)}</React.Fragment>
      ))}
    </main>
  );
};
`;
}
