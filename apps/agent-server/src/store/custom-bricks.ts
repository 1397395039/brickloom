import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRICK_CATALOG, BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import type { CompileBrickResult } from '@brick/compiler';
import {
  customBrickToCatalogEntry,
  CustomBrickSpecSchema,
  CustomBrickVersionMetaSchema,
  isCodeCustomBrick,
  type BrickCatalogEntry,
  type CustomBrickSpec,
  type CustomBrickVersionMeta,
} from '@brick/spec';
import { withFileLock, writeJsonAtomic } from './atomic-json.js';

const currentDir = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = resolve(currentDir, '../../data');
const LEGACY_STORE_PATH = resolve(DATA_DIR, 'custom-bricks.json');
const BRICKS_DIR = resolve(DATA_DIR, 'custom-bricks');
const REGISTRY_PATH = resolve(BRICKS_DIR, 'registry.json');

const SAFE_NAME_RE = /^[A-Z][a-zA-Z0-9]{2,40}$/;
const SAFE_SEMVER_RE = /^\d+\.\d+\.\d+$/;

function assertSafeName(name: string) {
  if (!SAFE_NAME_RE.test(name)) {
    throw new Error(`非法组件名: ${name}`);
  }
  if (BRICK_CATALOG_MAP.has(name)) {
    throw new Error(`组件名 "${name}" 与内置积木重名，请更换其他名称`);
  }
}

function assertSafeVersion(version: string) {
  if (!SAFE_SEMVER_RE.test(version)) {
    throw new Error(`非法版本号: ${version}`);
  }
}

function bumpPatchVersion(current?: string): string {
  if (!current || !SAFE_SEMVER_RE.test(current)) return '1.0.0';
  const [major, minor, patch] = current.split('.').map(Number);
  return `${major ?? 1}.${minor ?? 0}.${(patch ?? 0) + 1}`;
}

async function ensureBricksDir() {
  await mkdir(BRICKS_DIR, { recursive: true });
}

async function readJsonFile<T>(filePath: string): Promise<T | null> {
  let raw: string;
  try {
    raw = await readFile(filePath, 'utf8');
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      return null;
    }
    throw err;
  }

  try {
    return JSON.parse(raw) as T;
  } catch (parseErr) {
    await copyFile(filePath, `${filePath}.corrupt.${Date.now()}`).catch(() => {});
    throw parseErr;
  }
}

async function writeRegistryUnlocked(items: CustomBrickSpec[]) {
  await ensureBricksDir();
  await writeJsonAtomic(REGISTRY_PATH, items);
  // Keep legacy custom-bricks.json synchronized atomically for backward compatibility
  await writeJsonAtomic(LEGACY_STORE_PATH, items);
}

export async function listCustomBricks(): Promise<CustomBrickSpec[]> {
  let raw = await readJsonFile<unknown>(REGISTRY_PATH);
  if (!Array.isArray(raw)) {
    // Auto-migrate Phase 1 legacy `data/custom-bricks.json`
    const legacy = await readJsonFile<unknown>(LEGACY_STORE_PATH);
    if (Array.isArray(legacy)) {
      raw = legacy;
      const migrated: CustomBrickSpec[] = [];
      for (const item of legacy) {
        const res = CustomBrickSpecSchema.safeParse(item);
        if (res.success) migrated.push(res.data);
      }
      if (migrated.length > 0) {
        await withFileLock(REGISTRY_PATH, () => writeRegistryUnlocked(migrated));
      }
      return migrated;
    }
    return [];
  }

  const valid: CustomBrickSpec[] = [];
  for (const item of raw) {
    const res = CustomBrickSpecSchema.safeParse(item);
    if (res.success) valid.push(res.data);
  }
  return valid;
}

export async function saveCustomBrick(spec: CustomBrickSpec): Promise<CustomBrickSpec[]> {
  assertSafeName(spec.name);
  return await withFileLock(REGISTRY_PATH, async () => {
    const existing = await listCustomBricks();
    const idx = existing.findIndex((b) => b.id === spec.id || b.name === spec.name);
    const next = idx >= 0 ? existing.map((b, i) => (i === idx ? spec : b)) : [spec, ...existing];
    await writeRegistryUnlocked(next);
    return next;
  });
}

export async function deleteCustomBrick(id: string): Promise<CustomBrickSpec[]> {
  return await withFileLock(REGISTRY_PATH, async () => {
    const existing = await listCustomBricks();
    const target = existing.find((b) => b.id === id || b.name === id);
    const next = existing.filter((b) => b.id !== id && b.name !== id);
    await writeRegistryUnlocked(next);

    if (target && isCodeCustomBrick(target) && SAFE_NAME_RE.test(target.name)) {
      await rm(resolve(BRICKS_DIR, target.name), { recursive: true, force: true }).catch(() => {});
    }
    return next;
  });
}

export interface StoredCodeBrickManifest {
  version: string;
  changelog: string;
  sourceOrigin: 'studio' | 'mcp' | 'ai' | 'upload';
  meta: NonNullable<CompileBrickResult['meta']>;
  propsJsonSchema: Record<string, unknown>;
  defaultProps: Record<string, unknown>;
  fieldHints: Record<string, unknown>;
  compliance: CompileBrickResult['compliance'];
  integritySha256: string;
  bundleSha256: string;
  bundleSizeBytes: number;
  usesBaseUi: boolean;
  usesMotion: boolean;
  createdAt: string;
}

export async function publishCodeBrickVersion(params: {
  compileResult: CompileBrickResult;
  schemaSource: string;
  componentSource: string;
  version?: string;
  changelog?: string;
  sourceOrigin?: 'studio' | 'mcp' | 'ai' | 'upload';
}): Promise<{ saved: CustomBrickSpec; version: string; items: CustomBrickSpec[] }> {
  const { compileResult, schemaSource, componentSource } = params;
  if (
    !compileResult.ok ||
    !compileResult.meta ||
    !compileResult.bundleCode ||
    !compileResult.defaultProps ||
    !compileResult.integritySha256
  ) {
    throw new Error('编译产物不完整，无法发布新版本');
  }

  const name = compileResult.meta.name;
  assertSafeName(name);

  const existingList = await listCustomBricks();
  const prevSpec = existingList.find((b) => b.name === name);
  const prevVersions = prevSpec?.codeMeta?.versions ?? [];

  let version = params.version?.trim() || '';
  if (!version) {
    const latestVer = prevSpec?.codeMeta?.activeVersion ?? prevVersions[0]?.version;
    version = prevSpec ? bumpPatchVersion(latestVer) : '1.0.0';
  }
  assertSafeVersion(version);
  if (prevVersions.some((v) => v.version === version)) {
    version = bumpPatchVersion(prevVersions[0]?.version ?? version);
  }

  const now = new Date().toISOString();
  const sourceOrigin = params.sourceOrigin ?? 'studio';
  const changelog = params.changelog?.trim() || (prevSpec ? `更新至 v${version}` : '首次编译发布');

  const compDir = resolve(BRICKS_DIR, name);
  const verDir = resolve(compDir, version);
  await mkdir(verDir, { recursive: true });

  const bundleUrl = `/api/custom-bricks/code/${encodeURIComponent(name)}/versions/${encodeURIComponent(version)}/bundle.js`;
  const styleUrl = `/api/custom-bricks/code/${encodeURIComponent(name)}/versions/${encodeURIComponent(version)}/style.css`;

  const manifest: StoredCodeBrickManifest = {
    version,
    changelog,
    sourceOrigin,
    meta: compileResult.meta,
    propsJsonSchema: compileResult.propsJsonSchema ?? {},
    defaultProps: compileResult.defaultProps,
    fieldHints: (compileResult.fieldHints ?? {}) as Record<string, unknown>,
    compliance: compileResult.compliance,
    integritySha256: compileResult.integritySha256,
    bundleSha256: compileResult.bundleSha256 ?? '',
    bundleSizeBytes: compileResult.bundleSizeBytes,
    usesBaseUi: compileResult.usesBaseUi,
    usesMotion: compileResult.usesMotion,
    createdAt: now,
  };

  await Promise.all([
    writeFile(resolve(verDir, 'schema.ts'), schemaSource, 'utf8'),
    writeFile(resolve(verDir, 'index.tsx'), componentSource, 'utf8'),
    writeFile(resolve(verDir, 'bundle.mjs'), compileResult.bundleCode, 'utf8'),
    writeFile(resolve(verDir, 'style.css'), compileResult.styleCss ?? '', 'utf8'),
    writeJsonAtomic(resolve(verDir, 'manifest.json'), manifest),
  ]);

  const versionMeta: CustomBrickVersionMeta = CustomBrickVersionMetaSchema.parse({
    version,
    changelog,
    sourceOrigin,
    integritySha256: compileResult.integritySha256,
    bundleSha256: compileResult.bundleSha256 ?? '',
    bundleUrl,
    styleUrl,
    bundleSizeBytes: compileResult.bundleSizeBytes,
    usesBaseUi: compileResult.usesBaseUi,
    usesMotion: compileResult.usesMotion,
    createdAt: now,
  });

  const nextVersions = [versionMeta, ...prevVersions.filter((v) => v.version !== version)];
  await writeJsonAtomic(resolve(compDir, 'versions.json'), nextVersions);

  const savedSpec: CustomBrickSpec = CustomBrickSpecSchema.parse({
    id: prevSpec?.id ?? `code-${name.toLowerCase()}-${Date.now()}`,
    kind: 'code',
    name,
    label: compileResult.meta.label,
    category: compileResult.meta.category,
    description: compileResult.meta.description,
    tags: compileResult.meta.tags,
    layout: prevSpec?.layout ?? 'media-split',
    supportedViewports: compileResult.meta.supportedViewports,
    isConversionBlock: Boolean(compileResult.meta.isConversionBlock),
    referenceImageUrl: '',
    designPrompt: changelog,
    defaultProps: compileResult.defaultProps,
    compliance: compileResult.compliance,
    codeMeta: {
      activeVersion: version,
      bundleUrl,
      styleUrl,
      integritySha256: compileResult.integritySha256,
      bundleSha256: compileResult.bundleSha256 ?? '',
      bundleSizeBytes: compileResult.bundleSizeBytes,
      usesBaseUi: compileResult.usesBaseUi,
      usesMotion: compileResult.usesMotion,
      propsJsonSchema: compileResult.propsJsonSchema,
      fieldHints: compileResult.fieldHints,
      schemaSource,
      componentSource,
      versions: nextVersions,
    },
    createdAt: prevSpec?.createdAt ?? now,
    updatedAt: now,
  });

  const items = await saveCustomBrick(savedSpec);
  return { saved: savedSpec, version, items };
}

export async function rollbackCodeBrickVersion(
  name: string,
  targetVersion: string,
): Promise<{ rolledBack: CustomBrickSpec; items: CustomBrickSpec[] }> {
  assertSafeName(name);
  assertSafeVersion(targetVersion);

  const existingList = await listCustomBricks();
  const prevSpec = existingList.find((b) => b.name === name);
  if (!prevSpec || !isCodeCustomBrick(prevSpec)) {
    throw new Error(`未找到源码型自定义组件: ${name}`);
  }

  const verDir = resolve(BRICKS_DIR, name, targetVersion);
  const manifest = await readJsonFile<StoredCodeBrickManifest>(resolve(verDir, 'manifest.json'));
  if (!manifest) {
    throw new Error(`未找到组件 ${name} 的版本 v${targetVersion}`);
  }

  const [schemaSource, componentSource] = await Promise.all([
    readFile(resolve(verDir, 'schema.ts'), 'utf8').catch(() => ''),
    readFile(resolve(verDir, 'index.tsx'), 'utf8').catch(() => ''),
  ]);

  const bundleUrl = `/api/custom-bricks/code/${encodeURIComponent(name)}/versions/${encodeURIComponent(targetVersion)}/bundle.js`;
  const styleUrl = `/api/custom-bricks/code/${encodeURIComponent(name)}/versions/${encodeURIComponent(targetVersion)}/style.css`;

  const rolledBack: CustomBrickSpec = CustomBrickSpecSchema.parse({
    ...prevSpec,
    label: manifest.meta.label,
    category: manifest.meta.category,
    description: manifest.meta.description,
    tags: manifest.meta.tags,
    supportedViewports: manifest.meta.supportedViewports,
    isConversionBlock: Boolean(manifest.meta.isConversionBlock),
    defaultProps: manifest.defaultProps,
    compliance: manifest.compliance,
    codeMeta: {
      activeVersion: targetVersion,
      bundleUrl,
      styleUrl,
      integritySha256: manifest.integritySha256,
      bundleSha256: manifest.bundleSha256 ?? '',
      bundleSizeBytes: manifest.bundleSizeBytes,
      usesBaseUi: Boolean(manifest.usesBaseUi),
      usesMotion: manifest.usesMotion,
      propsJsonSchema: manifest.propsJsonSchema,
      fieldHints: manifest.fieldHints,
      schemaSource,
      componentSource,
      versions: prevSpec.codeMeta?.versions ?? [],
    },
    updatedAt: new Date().toISOString(),
  });

  const items = await saveCustomBrick(rolledBack);
  return { rolledBack, items };
}

export async function getCodeBrickArtifact(
  name: string,
  version: string,
  fileName: 'bundle.mjs' | 'style.css' | 'schema.ts' | 'index.tsx' | 'manifest.json',
): Promise<string | null> {
  if (!SAFE_NAME_RE.test(name) || !SAFE_SEMVER_RE.test(version)) return null;
  try {
    return await readFile(resolve(BRICKS_DIR, name, version, fileName), 'utf8');
  } catch {
    return null;
  }
}

export async function getCodeBrickVersions(name: string): Promise<{
  name: string;
  activeVersion: string;
  versions: CustomBrickVersionMeta[];
} | null> {
  if (!SAFE_NAME_RE.test(name)) return null;
  const list = await listCustomBricks();
  const found = list.find((b) => b.name === name);
  if (!found || !found.codeMeta) return null;
  return {
    name: found.name,
    activeVersion: found.codeMeta.activeVersion,
    versions: found.codeMeta.versions,
  };
}

export async function getMergedCatalog(): Promise<{
  entries: BrickCatalogEntry[];
  map: Map<string, BrickCatalogEntry>;
  customSpecs: CustomBrickSpec[];
}> {
  const customSpecs = await listCustomBricks();
  const entries: BrickCatalogEntry[] = [...BRICK_CATALOG];
  const map = new Map<string, BrickCatalogEntry>(BRICK_CATALOG_MAP);

  for (const spec of customSpecs) {
    const entry = customBrickToCatalogEntry(spec);
    entries.push(entry);
    map.set(spec.name, entry);
  }

  return { entries, map, customSpecs };
}
