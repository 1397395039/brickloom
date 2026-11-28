import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  buildExternalComponentEsm,
  buildScopedPackageCss,
  introspectExternalPackage,
  toDiscoveredSummary,
  type IntrospectedComponentSchema,
} from '@brick/compiler';
import {
  ExternalPackageRecordSchema,
  isExternalCustomBrick,
  type CustomBrickSpec,
  type ExternalPackageRecord,
} from '@brick/spec';
import { readJsonSafe, withFileLock, writeJsonAtomic } from '../store/atomic-json.js';
import { deleteCustomBrick, listCustomBricks, saveCustomBrick } from '../store/custom-bricks.js';

const execFileAsync = promisify(execFile);
const currentDir = dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = resolve(currentDir, '../../../..');
export const NPM_POOL_ROOT = resolve(currentDir, '../../data/npm-pool');
export const NPM_POOL_WORKSPACE_DIR = resolve(NPM_POOL_ROOT, 'workspace');
const NPM_POOL_CACHE_DIR = resolve(NPM_POOL_ROOT, 'cache');
const NPM_POOL_REGISTRY_PATH = resolve(NPM_POOL_ROOT, 'registry.json');

const SAFE_PKG_NAME_RE = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;
const SAFE_VERSION_SPEC_RE = /^[a-zA-Z0-9._+-]{1,36}$/;
const SAFE_EXPORT_FILE_RE = /^[a-zA-Z0-9._-]+$/;

interface CachedPackageMeta {
  packageName: string;
  version: string;
  styleEntryPath: string | null;
  components: IntrospectedComponentSchema[];
}

export function assertValidNpmPackageName(packageName: string): void {
  if (!SAFE_PKG_NAME_RE.test(packageName) || packageName.length > 96 || packageName.includes('..')) {
    throw new Error(`非法的 npm 包名称: "${packageName}"`);
  }
}

export function encodePackageCacheKey(packageName: string, version?: string): string {
  const safePkg = packageName.replace(/^@/, 'scope_').replace(/\//g, '__');
  return version ? `${safePkg}@${version}` : safePkg;
}

function encodeExportFileStem(exportName: string): string {
  return exportName.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function ensurePoolStructure(): Promise<void> {
  await mkdir(NPM_POOL_WORKSPACE_DIR, { recursive: true });
  await mkdir(NPM_POOL_CACHE_DIR, { recursive: true });
  const pkgJsonPath = join(NPM_POOL_WORKSPACE_DIR, 'package.json');
  if (!existsSync(pkgJsonPath)) {
    await writeJsonAtomic(pkgJsonPath, {
      name: 'brick-external-npm-pool',
      private: true,
      version: '0.0.0',
      description: 'Isolated third-party UI component dependency pool for Brickloom Studio',
      dependencies: {},
    });
  }
}

export async function listExternalPackages(): Promise<ExternalPackageRecord[]> {
  const raw = await readJsonSafe<unknown[]>(NPM_POOL_REGISTRY_PATH, []);
  if (!Array.isArray(raw)) return [];
  const valid: ExternalPackageRecord[] = [];
  for (const item of raw) {
    const res = ExternalPackageRecordSchema.safeParse(item);
    if (res.success) valid.push(res.data);
  }
  return valid;
}

export async function getInstalledNpmPoolContext(): Promise<{
  extraAllowedPackages: ReadonlySet<string>;
  npmPoolWorkspaceDir: string | undefined;
}> {
  const pkgs = await listExternalPackages();
  if (pkgs.length === 0) {
    return { extraAllowedPackages: new Set(), npmPoolWorkspaceDir: undefined };
  }
  return {
    extraAllowedPackages: new Set(pkgs.map((p) => p.packageName)),
    npmPoolWorkspaceDir: NPM_POOL_WORKSPACE_DIR,
  };
}

async function resolveOrLinkLocalWorkspacePackage(packageName: string): Promise<string | null> {
  const poolCandidate = join(NPM_POOL_WORKSPACE_DIR, 'node_modules', ...packageName.split('/'));
  if (existsSync(join(poolCandidate, 'package.json'))) {
    return poolCandidate;
  }

  // Check if package already exists in monorepo workspaces (enables zero-network offline dev & testing)
  const localSearchRoots = [
    resolve(WORKSPACE_ROOT, 'packages/bricks/node_modules'),
    resolve(WORKSPACE_ROOT, 'apps/studio/node_modules'),
    resolve(WORKSPACE_ROOT, 'node_modules'),
  ];
  for (const root of localSearchRoots) {
    const candidate = join(root, ...packageName.split('/'));
    if (existsSync(join(candidate, 'package.json'))) {
      await mkdir(dirname(poolCandidate), { recursive: true });
      await symlink(candidate, poolCandidate, 'dir').catch(() => {});
      if (existsSync(join(poolCandidate, 'package.json'))) {
        return poolCandidate;
      }
      return candidate;
    }
  }
  return null;
}

/**
 * Installs an arbitrary npm React UI library into the isolated `data/npm-pool` workspace
 * with `--ignore-scripts` enforced, then runs TypeScript `.d.ts` export & theme introspection.
 */
export async function installExternalPackage(params: {
  packageName: string;
  version?: string;
  registry?: string;
}): Promise<ExternalPackageRecord> {
  const packageName = params.packageName.trim();
  assertValidNpmPackageName(packageName);

  const requestedVer = params.version?.trim() || 'latest';
  if (!SAFE_VERSION_SPEC_RE.test(requestedVer)) {
    throw new Error(`非法的版本标识符: "${requestedVer}"`);
  }

  let customRegistry: string | undefined;
  if (params.registry?.trim()) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(params.registry.trim());
    } catch {
      throw new Error('自定义镜像源地址必须为合法的 http/https URL');
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      throw new Error('自定义镜像源协议仅支持 http / https');
    }
    customRegistry = parsedUrl.toString().replace(/\/+$/, '');
  }

  await ensurePoolStructure();

  return await withFileLock(NPM_POOL_REGISTRY_PATH, async () => {
    let resolvedPkgDir: string | null = null;

    if (requestedVer === 'workspace' || requestedVer === 'local') {
      resolvedPkgDir = await resolveOrLinkLocalWorkspacePackage(packageName);
      if (!resolvedPkgDir) {
        throw new Error(`本地工作区未找到已安装的依赖包 "${packageName}"`);
      }
    } else {
      const spec = `${packageName}@${requestedVer}`;
      const args = [
        'add',
        spec,
        '--dir',
        NPM_POOL_WORKSPACE_DIR,
        '--ignore-scripts',
        '--no-lockfile',
      ];
      if (customRegistry) {
        args.push('--registry', customRegistry);
      }

      try {
        await execFileAsync('pnpm', args, {
          cwd: NPM_POOL_WORKSPACE_DIR,
          timeout: 90_000,
          env: {
            ...process.env,
            CI: 'true',
            COREPACK_ENABLE_DOWNLOAD_PROMPT: '0',
          },
        });
        const installedDir = join(NPM_POOL_WORKSPACE_DIR, 'node_modules', ...packageName.split('/'));
        if (existsSync(join(installedDir, 'package.json'))) {
          resolvedPkgDir = installedDir;
        }
      } catch (installErr: any) {
        // Offline / airgapped graceful fallback if the package is already cached locally
        const localFallback = await resolveOrLinkLocalWorkspacePackage(packageName);
        if (localFallback) {
          resolvedPkgDir = localFallback;
        } else {
          const detail = String(installErr?.stderr || installErr?.stdout || installErr?.message || installErr).slice(0, 320);
          throw new Error(`安装依赖包 "${spec}" 失败：${detail}`, { cause: installErr });
        }
      }
    }

    if (!resolvedPkgDir) {
      throw new Error(`安装包 "${packageName}" 后未能定位其目录`);
    }

    const pkgJson = JSON.parse(await readFile(join(resolvedPkgDir, 'package.json'), 'utf8')) as Record<string, any>;
    const resolvedVersion = String(pkgJson.version || '0.0.0');

    const introspected = introspectExternalPackage({
      packageDir: resolvedPkgDir,
      packageName,
      packageVersion: resolvedVersion,
    });

    const cssResult = await buildScopedPackageCss({
      styleEntryPath: introspected.styleEntryPath,
    });

    const pkgKey = encodePackageCacheKey(packageName);
    const cacheDir = resolve(NPM_POOL_CACHE_DIR, pkgKey);
    await mkdir(join(cacheDir, 'comp'), { recursive: true });

    const cachedMeta: CachedPackageMeta = {
      packageName,
      version: resolvedVersion,
      styleEntryPath: introspected.styleEntryPath,
      components: introspected.components,
    };

    await writeJsonAtomic(join(cacheDir, 'meta.json'), cachedMeta);
    await writeFile(join(cacheDir, 'style.scoped.css'), cssResult.scopedCss, 'utf8');

    const existingList = await listExternalPackages();
    const prev = existingList.find((p) => p.packageName === packageName);
    const now = new Date().toISOString();

    const styleUrl = cssResult.scopedCss
      ? `/api/npm-pool/${encodeURIComponent(pkgKey)}/style.css?v=${encodeURIComponent(resolvedVersion)}`
      : '';

    const record: ExternalPackageRecord = ExternalPackageRecordSchema.parse({
      packageName,
      version: resolvedVersion,
      registry: customRegistry ?? prev?.registry,
      installedAt: prev?.installedAt ?? now,
      updatedAt: now,
      styleUrl,
      detectedThemeVars: cssResult.detectedThemeVars,
      themeVarMapping:
        prev && Object.keys(prev.themeVarMapping).length > 0
          ? prev.themeVarMapping
          : cssResult.suggestedThemeVarMapping,
      discoveredComponents: introspected.components.map(toDiscoveredSummary),
      mountedExportNames: prev?.mountedExportNames ?? [],
    });

    const nextList = prev
      ? existingList.map((p) => (p.packageName === packageName ? record : p))
      : [record, ...existingList];

    await writeJsonAtomic(NPM_POOL_REGISTRY_PATH, nextList);
    return record;
  });
}

/**
 * Compiles selected components of an installed npm package into tree-shaken ESM chunks
 * and mounts/unmounts them directly into Brick Studio's CustomBrickSpec catalog (`kind: 'external'`).
 */
export async function mountExternalPackageComponents(params: {
  packageName: string;
  exportNames: string[];
  themeVarMapping?: Record<string, string>;
}): Promise<{
  packageRecord: ExternalPackageRecord;
  customBricks: CustomBrickSpec[];
}> {
  const packageName = params.packageName.trim();
  assertValidNpmPackageName(packageName);

  return await withFileLock(NPM_POOL_REGISTRY_PATH, async () => {
    const list = await listExternalPackages();
    const pkgIdx = list.findIndex((p) => p.packageName === packageName);
    if (pkgIdx < 0) {
      throw new Error(`未找到已安装的依赖包 "${packageName}"，请先执行安装`);
    }
    const pkgRec = list[pkgIdx]!;
    const pkgKey = encodePackageCacheKey(packageName);
    const cacheDir = resolve(NPM_POOL_CACHE_DIR, pkgKey);
    const meta = await readJsonSafe<CachedPackageMeta | null>(join(cacheDir, 'meta.json'), null);
    if (!meta) {
      throw new Error(`缺少依赖包 "${packageName}" 的类型反射元数据，请重新安装`);
    }

    const effectiveThemeMap = params.themeVarMapping ?? pkgRec.themeVarMapping ?? {};
    const wantedSet = new Set(params.exportNames);
    const compSchemaMap = new Map(meta.components.map((c) => [c.exportName, c]));

    const extraCssChunks: string[] = [];
    const mountedSpecs: CustomBrickSpec[] = [];
    const mountedNames: string[] = [];
    const now = new Date().toISOString();

    await mkdir(join(cacheDir, 'comp'), { recursive: true });

    for (const exportName of wantedSet) {
      const schemaInfo = compSchemaMap.get(exportName);
      if (!schemaInfo) continue;

      const buildRes = await buildExternalComponentEsm({
        packageName,
        exportName,
        npmPoolWorkspaceDir: NPM_POOL_WORKSPACE_DIR,
      });
      if (!buildRes.ok) {
        throw new Error(buildRes.errors.join('; '));
      }

      if (buildRes.extractedCss) {
        extraCssChunks.push(buildRes.extractedCss);
      }

      const fileStem = encodeExportFileStem(exportName);
      const compFilePath = join(cacheDir, 'comp', `${fileStem}.mjs`);
      await writeFile(compFilePath, buildRes.esmCode, 'utf8');

      mountedNames.push(exportName);
    }

    // Rebuild scoped CSS if individual components emitted CSS imports
    let styleUrl = pkgRec.styleUrl;
    if (extraCssChunks.length > 0) {
      const mergedCss = await buildScopedPackageCss({
        styleEntryPath: meta.styleEntryPath,
        inlineCssChunks: extraCssChunks,
      });
      if (mergedCss.scopedCss) {
        await writeFile(join(cacheDir, 'style.scoped.css'), mergedCss.scopedCss, 'utf8');
        styleUrl = `/api/npm-pool/${encodeURIComponent(pkgKey)}/style.css?v=${encodeURIComponent(pkgRec.version)}`;
      }
    }

    // Remove previously mounted components of THIS package that are no longer selected
    const allBricks = await listCustomBricks();
    for (const existingBrick of allBricks) {
      if (
        isExternalCustomBrick(existingBrick) &&
        existingBrick.externalMeta?.packageName === packageName &&
        !wantedSet.has(existingBrick.externalMeta.exportName)
      ) {
        await deleteCustomBrick(existingBrick.id);
      }
    }

    // Save/update all selected external components as `kind: 'external'` CustomBrickSpecs
    for (const exportName of mountedNames) {
      const schemaInfo = compSchemaMap.get(exportName)!;
      const fileStem = encodeExportFileStem(exportName);
      const esmUrl = `/api/npm-pool/${encodeURIComponent(pkgKey)}/comp/${encodeURIComponent(fileStem)}.mjs?v=${encodeURIComponent(pkgRec.version)}`;

      const spec: CustomBrickSpec = {
        id: `ext_${pkgKey}_${fileStem}`,
        kind: 'external',
        name: schemaInfo.brickName,
        label: schemaInfo.label,
        category: schemaInfo.slotFields.length > 0 ? 'layout' : 'info',
        description: schemaInfo.description,
        tags: [packageName, exportName, '外部组件库'],
        layout: 'card-showcase',
        supportedViewports: ['h5', 'pc'],
        isConversionBlock: /Button|Form/i.test(exportName),
        referenceImageUrl: '',
        designPrompt: '',
        defaultProps: schemaInfo.defaultProps,
        compliance: {
          passed: true,
          checks: [
            {
              rule: '外部组件包隔离构建',
              passed: true,
              detail: `已从 ${packageName}@${pkgRec.version} 按需 Tree-shake 预构建 ESM 并共享宿主 React 单例`,
            },
            {
              rule: 'TypeScript 协议与插槽自动反射',
              passed: true,
              detail: `已映射 ${schemaInfo.propCount} 项配置属性与 ${schemaInfo.slotFields.length} 个嵌套插槽`,
            },
          ],
        },
        externalMeta: {
          packageName,
          packageVersion: pkgRec.version,
          exportName,
          esmUrl,
          styleUrl,
          bundleSizeBytes: 0,
          propsJsonSchema: schemaInfo.propsJsonSchema,
          fieldHints: schemaInfo.fieldHints,
          slotFields: schemaInfo.slotFields,
          hasDualChildren: schemaInfo.hasDualChildren,
          actionPropNames: schemaInfo.actionPropNames,
          themeVarMapping: effectiveThemeMap,
        },
        createdAt: now,
        updatedAt: now,
      };

      mountedSpecs.push(spec);
      await saveCustomBrick(spec);
    }

    const updatedPkg: ExternalPackageRecord = ExternalPackageRecordSchema.parse({
      ...pkgRec,
      styleUrl,
      themeVarMapping: effectiveThemeMap,
      mountedExportNames: mountedNames,
      updatedAt: now,
    });

    list[pkgIdx] = updatedPkg;
    await writeJsonAtomic(NPM_POOL_REGISTRY_PATH, list);

    const latestBricks = await listCustomBricks();
    return {
      packageRecord: updatedPkg,
      customBricks: latestBricks,
    };
  });
}

/**
 * Generates editable Brick-Spec compliant `schema.ts` + `index.tsx` source files wrapping
 * an installed external component so developers can customize it inside the Code Workbench.
 */
export async function ejectExternalComponentToCode(params: {
  packageName: string;
  exportName: string;
}): Promise<{
  name: string;
  label: string;
  schemaSource: string;
  componentSource: string;
}> {
  const packageName = params.packageName.trim();
  assertValidNpmPackageName(packageName);

  const pkgKey = encodePackageCacheKey(packageName);
  const cacheDir = resolve(NPM_POOL_CACHE_DIR, pkgKey);
  const meta = await readJsonSafe<CachedPackageMeta | null>(join(cacheDir, 'meta.json'), null);
  const info = meta?.components.find((c) => c.exportName === params.exportName);

  const rootExport = params.exportName.split('.')[0]!;
  const subParts = params.exportName.split('.').slice(1);
  const targetExpr = subParts.length > 0 ? `${rootExport}.${subParts.join('.')}` : rootExport;
  const wrapperName = `${(info?.brickName ?? `Custom${rootExport}`).slice(0, 34)}Custom`;
  const camel = wrapperName.charAt(0).toLowerCase() + wrapperName.slice(1);

  const schemaSource = `import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const ${camel}Schema = baseBrickPropsSchema.extend({
  headline: z.string().default('${params.exportName} 定制区块').describe('模块标题'),
  subheadline: z.string().default('基于 ${packageName} 深度定制').describe('副标题说明'),
  contentText: z.string().default('立即体验').describe('内部展示文案'),
});

export type ${wrapperName}Props = z.infer<typeof ${camel}Schema>;

export const ${camel}CatalogEntry: BrickCatalogEntry<typeof ${camel}Schema> = {
  meta: {
    name: '${wrapperName}',
    label: '${params.exportName} 定制版',
    category: 'info',
    description: '基于外部组件库 ${packageName} (${params.exportName}) 二次封装的源码积木',
    tags: ['${packageName}', '${params.exportName}', '二次封装'],
    supportedViewports: ['h5', 'pc'],
  },
  propsSchema: ${camel}Schema,
  defaultProps: {
    visibility: 'all',
    headline: '${params.exportName} 定制区块',
    subheadline: '基于 ${packageName} 深度定制',
    contentText: '立即体验',
  },
};
`;

  const componentSource = `import React from 'react';
import { ${rootExport} } from '${packageName}';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import type { ${wrapperName}Props } from './schema';

export const ${wrapperName}: React.FC<${wrapperName}Props> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  headline,
  subheadline,
  contentText,
}) => {
  const colors = resolveBrickColors({ buttonBgColor, buttonTextColor, numberColor });
  const TargetComp: any = ${targetExpr};

  return (
    <section
      className={\`@container \${visibilityClassName(visibility)} px-5 py-8\`}
      style={{
        backgroundColor: 'var(--brick-surface)',
        color: 'var(--brick-text)',
        borderRadius: 'var(--brick-radius)',
      }}
    >
      <div className="mx-auto max-w-4xl space-y-4">
        {headline && (
          <div>
            <h3 className="text-lg font-semibold" style={{ color: 'var(--brick-text)' }}>
              {headline}
            </h3>
            {subheadline && (
              <p className="mt-1 text-xs" style={{ color: 'var(--brick-text-muted)' }}>
                {subheadline}
              </p>
            )}
          </div>
        )}
        <div style={{ color: colors.buttonBg ?? 'var(--brick-primary)' }}>
          <TargetComp>{contentText}</TargetComp>
        </div>
      </div>
    </section>
  );
};
`;

  return {
    name: wrapperName,
    label: `${params.exportName} 定制版`,
    schemaSource,
    componentSource,
  };
}

export async function uninstallExternalPackage(packageName: string): Promise<{
  packages: ExternalPackageRecord[];
  customBricks: CustomBrickSpec[];
}> {
  const clean = packageName.trim();
  assertValidNpmPackageName(clean);

  return await withFileLock(NPM_POOL_REGISTRY_PATH, async () => {
    const existing = await listExternalPackages();
    const next = existing.filter((p) => p.packageName !== clean);
    await writeJsonAtomic(NPM_POOL_REGISTRY_PATH, next);

    const allBricks = await listCustomBricks();
    for (const b of allBricks) {
      if (isExternalCustomBrick(b) && b.externalMeta?.packageName === clean) {
        await deleteCustomBrick(b.id);
      }
    }

    const pkgKey = encodePackageCacheKey(clean);
    const cacheDir = resolve(NPM_POOL_CACHE_DIR, pkgKey);
    if (cacheDir.startsWith(NPM_POOL_CACHE_DIR + sep)) {
      await rm(cacheDir, { recursive: true, force: true }).catch(() => {});
    }

    const remainingBricks = await listCustomBricks();
    return {
      packages: next,
      customBricks: remainingBricks,
    };
  });
}

export async function readExternalPoolArtifact(
  pkgKey: string,
  kind: 'comp' | 'style',
  compFile?: string,
): Promise<string | null> {
  if (!SAFE_EXPORT_FILE_RE.test(pkgKey)) return null;
  const cacheDir = resolve(NPM_POOL_CACHE_DIR, pkgKey);
  if (!cacheDir.startsWith(NPM_POOL_CACHE_DIR + sep)) return null;

  if (kind === 'style') {
    try {
      return await readFile(join(cacheDir, 'style.scoped.css'), 'utf8');
    } catch {
      return null;
    }
  }

  if (!compFile || !SAFE_EXPORT_FILE_RE.test(compFile) || !compFile.endsWith('.mjs')) {
    return null;
  }
  const absComp = resolve(cacheDir, 'comp', compFile);
  if (!absComp.startsWith(resolve(cacheDir, 'comp') + sep)) return null;

  try {
    return await readFile(absComp, 'utf8');
  } catch {
    return null;
  }
}
