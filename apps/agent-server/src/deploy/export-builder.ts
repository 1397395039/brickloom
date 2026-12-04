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
import {
  sanitizePageDocumentForPublic,
  sanitizeSiteDocumentForPublic,
} from './export-sanitizer.js';
import {
  generateExportedReactRendererSource,
  generateExportedViteAppSource,
} from './vite-renderer-template.js';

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

  // Sanitize private merchant credentials (dataSource headers, apiBinding headers, webhooks) across all pages
  const sanitizedOfflineSite = sanitizeSiteDocumentForPublic(offlineSite);
  const offlineDoc = sanitizePageDocumentForPublic(getSiteHomePage(sanitizedOfflineSite).document);

  const cssVars = themeToCssVariables(sanitizedOfflineSite.sharedTheme);
  const cssVarsStr = Object.entries(cssVars)
    .map(([k, v]) => `${k}: ${v};`)
    .join('\n      ')
    .replace(/<\/style/gi, '<\\/style');

  const bootJson = JSON.stringify({
    site: sanitizedOfflineSite,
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
  <title>${escapeHtmlAttr(sanitizedOfflineSite.name || offlineDoc.title || '品牌营销活动页')}</title>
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

  const sanitizedProjectSite = sanitizeSiteDocumentForPublic(projectSite);
  const sanitizedProjectDoc = sanitizePageDocumentForPublic(projectDoc);

  files.push({
    path: 'src/site.schema.json',
    contentText: JSON.stringify(sanitizedProjectSite, null, 2),
  });

  files.push({
    path: 'src/page.schema.json',
    contentText: JSON.stringify(sanitizedProjectDoc, null, 2),
  });

  const exportedCodeBricks = exportedCustomBricks
    .filter((b) => b.kind === 'code')
    .map((b) => ({ name: b.name, label: b.label }));

  files.push({
    path: 'src/components/BrickRenderer.tsx',
    contentText: generateExportedReactRendererSource(exportedCodeBricks),
  });

  files.push({
    path: 'src/App.tsx',
    contentText: generateExportedViteAppSource(),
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
