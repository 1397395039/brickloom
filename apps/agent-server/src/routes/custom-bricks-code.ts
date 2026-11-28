import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  compileBrickComponent,
  getSandboxRuntimeBundle,
  scaffoldBrickComponent,
  type SandboxRuntimeChunk,
} from '@brick/compiler';
import { BrickCategorySchema } from '@brick/spec';
import { getInstalledNpmPoolContext } from '../npm-pool/manager.js';
import {
  getCodeBrickArtifact,
  getCodeBrickVersions,
  publishCodeBrickVersion,
  rollbackCodeBrickVersion,
} from '../store/custom-bricks.js';

const currentDir = dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = resolve(currentDir, '../../../..');

export const customBrickCodeRoutes = new Hono();

const compileReqSchema = z.object({
  schemaSource: z.string().min(10, '请提供有效的 schema.ts 源码'),
  componentSource: z.string().min(10, '请提供有效的 index.tsx 源码'),
});

const publishReqSchema = compileReqSchema.extend({
  version: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/, '版本号需为 SemVer 格式如 1.0.0')
    .optional(),
  changelog: z.string().max(160).optional(),
  sourceOrigin: z.enum(['studio', 'mcp', 'ai', 'upload']).default('studio'),
});

const scaffoldReqSchema = z.object({
  name: z.string().min(2).max(40).default('FlashSaleWidget'),
  label: z.string().min(1).max(40).default('闪购互动卡片'),
  category: BrickCategorySchema.default('promotion'),
  description: z.string().min(2).max(200).default('带实时互动切换与主题换肤的自定义营销积木'),
  preset: z.enum(['basic', 'interactive']).default('interactive'),
});

/**
 * Serves pre-compiled isolated Sandbox Vendor Runtimes (core / base-ui / motion).
 */
customBrickCodeRoutes.get('/sandbox/runtime/:chunkFile', async (c) => {
  const file = c.req.param('chunkFile');
  const map: Record<string, SandboxRuntimeChunk> = {
    'core.js': 'core',
    'base-ui.js': 'base-ui',
    'motion.js': 'motion',
  };
  const chunk = map[file];
  if (!chunk) {
    return c.json({ error: 'Unknown sandbox runtime chunk' }, 404);
  }
  try {
    const code = await getSandboxRuntimeBundle({ chunk, workspaceRoot: WORKSPACE_ROOT });
    c.header('Content-Type', 'application/javascript; charset=utf-8');
    c.header('Cache-Control', 'public, max-age=3600');
    return c.body(code);
  } catch (err: any) {
    return c.json({ error: err?.message || '构建沙箱运行时失败' }, 500);
  }
});

/**
 * Generates a starter Brick-Spec compliant `schema.ts` + `index.tsx` template for Studio Workbench.
 */
customBrickCodeRoutes.post('/custom-bricks/scaffold', async (c) => {
  const raw = await c.req.json().catch(() => ({}));
  const parsed = scaffoldReqSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: '参数校验失败', issues: parsed.error.issues }, 400);
  }
  return c.json(scaffoldBrickComponent(parsed.data));
});

/**
 * Compiles & audits candidate custom component code WITHOUT persisting (for live preview & diagnostics).
 */
customBrickCodeRoutes.post('/custom-bricks/compile', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = compileReqSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: '请提供 schema.ts 与 index.tsx 源码', issues: parsed.error.issues }, 400);
  }

  const poolCtx = await getInstalledNpmPoolContext();
  const result = await compileBrickComponent({
    schemaSource: parsed.data.schemaSource,
    componentSource: parsed.data.componentSource,
    workspaceRoot: WORKSPACE_ROOT,
    extraAllowedPackages: poolCtx.extraAllowedPackages,
    npmPoolWorkspaceDir: poolCtx.npmPoolWorkspaceDir,
  });

  return c.json(result, result.ok ? 200 : 422);
});

/**
 * Compiles, audits, and publishes a new versioned code-backed custom component into the local registry.
 */
customBrickCodeRoutes.post('/custom-bricks/code', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = publishReqSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: '上传参数不合法', issues: parsed.error.issues }, 400);
  }

  const poolCtx = await getInstalledNpmPoolContext();
  const compileResult = await compileBrickComponent({
    schemaSource: parsed.data.schemaSource,
    componentSource: parsed.data.componentSource,
    workspaceRoot: WORKSPACE_ROOT,
    extraAllowedPackages: poolCtx.extraAllowedPackages,
    npmPoolWorkspaceDir: poolCtx.npmPoolWorkspaceDir,
  });

  if (!compileResult.ok) {
    return c.json(
      {
        error: '组件编译或安全合规校验未通过，请查看诊断信息修复后重试',
        compileResult,
      },
      422,
    );
  }

  try {
    const published = await publishCodeBrickVersion({
      compileResult,
      schemaSource: parsed.data.schemaSource,
      componentSource: parsed.data.componentSource,
      version: parsed.data.version,
      changelog: parsed.data.changelog,
      sourceOrigin: parsed.data.sourceOrigin,
    });
    return c.json({ ...published, compileResult });
  } catch (err: any) {
    return c.json({ error: err?.message || '版本落盘失败' }, 500);
  }
});

customBrickCodeRoutes.get('/custom-bricks/code/:name/versions', async (c) => {
  const name = c.req.param('name');
  const data = await getCodeBrickVersions(name);
  if (!data) return c.json({ error: `未找到源码组件 ${name}` }, 404);
  return c.json(data);
});

customBrickCodeRoutes.post('/custom-bricks/code/:name/rollback', async (c) => {
  const name = c.req.param('name');
  const raw = await c.req.json().catch(() => null);
  const version = typeof raw?.version === 'string' ? raw.version.trim() : '';
  if (!version) return c.json({ error: '请指定要回滚的目标版本号' }, 400);

  try {
    const res = await rollbackCodeBrickVersion(name, version);
    return c.json(res);
  } catch (err: any) {
    return c.json({ error: err?.message || '回滚失败' }, 400);
  }
});

customBrickCodeRoutes.get('/custom-bricks/code/:name/versions/:version/bundle.js', async (c) => {
  const name = c.req.param('name');
  const version = c.req.param('version');
  const code = await getCodeBrickArtifact(name, version, 'bundle.mjs');
  if (code === null) return c.json({ error: 'Not found' }, 404);
  c.header('Content-Type', 'application/javascript; charset=utf-8');
  c.header('Cache-Control', 'public, max-age=31536000, immutable');
  return c.body(code);
});

customBrickCodeRoutes.get('/custom-bricks/code/:name/versions/:version/style.css', async (c) => {
  const name = c.req.param('name');
  const version = c.req.param('version');
  const css = await getCodeBrickArtifact(name, version, 'style.css');
  if (css === null) return c.json({ error: 'Not found' }, 404);
  c.header('Content-Type', 'text/css; charset=utf-8');
  c.header('Cache-Control', 'public, max-age=31536000, immutable');
  return c.body(css);
});

customBrickCodeRoutes.get('/custom-bricks/code/:name/versions/:version/source', async (c) => {
  const name = c.req.param('name');
  const version = c.req.param('version');
  const [schemaSource, componentSource, manifestRaw] = await Promise.all([
    getCodeBrickArtifact(name, version, 'schema.ts'),
    getCodeBrickArtifact(name, version, 'index.tsx'),
    getCodeBrickArtifact(name, version, 'manifest.json'),
  ]);
  if (!schemaSource || !componentSource) return c.json({ error: 'Not found' }, 404);
  return c.json({
    name,
    version,
    schemaSource,
    componentSource,
    manifest: manifestRaw ? JSON.parse(manifestRaw) : null,
  });
});
