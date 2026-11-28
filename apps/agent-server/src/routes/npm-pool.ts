import { Hono } from 'hono';
import { z } from 'zod';
import {
  ejectExternalComponentToCode,
  installExternalPackage,
  listExternalPackages,
  mountExternalPackageComponents,
  readExternalPoolArtifact,
  uninstallExternalPackage,
} from '../npm-pool/manager.js';

export const npmPoolRoutes = new Hono();

const installSchema = z.object({
  packageName: z.string().trim().min(1, '请输入 npm 包名称').max(96),
  version: z.string().trim().max(36).optional(),
  registry: z.string().trim().max(240).optional(),
});

const mountSchema = z.object({
  packageName: z.string().trim().min(1).max(96),
  exportNames: z.array(z.string().trim().min(1).max(64)).max(60),
  themeVarMapping: z.record(z.string().max(120)).optional(),
});

const ejectSchema = z.object({
  packageName: z.string().trim().min(1).max(96),
  exportName: z.string().trim().min(1).max(64),
});

npmPoolRoutes.get('/npm-pool/packages', async (c) => {
  const packages = await listExternalPackages();
  return c.json({ packages });
});

npmPoolRoutes.post('/npm-pool/install', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = installSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || '参数校验失败' }, 400);
  }

  try {
    const pkg = await installExternalPackage(parsed.data);
    return c.json({ package: pkg });
  } catch (err: any) {
    return c.json({ error: err?.message || '安装或解析组件包失败' }, 422);
  }
});

npmPoolRoutes.post('/npm-pool/mount', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = mountSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || '挂载参数不合法' }, 400);
  }

  try {
    const result = await mountExternalPackageComponents(parsed.data);
    return c.json(result);
  } catch (err: any) {
    return c.json({ error: err?.message || '构建并挂载外部组件失败' }, 422);
  }
});

npmPoolRoutes.post('/npm-pool/eject', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = ejectSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: '请提供有效的包名与组件名' }, 400);
  }

  try {
    const draft = await ejectExternalComponentToCode(parsed.data);
    return c.json(draft);
  } catch (err: any) {
    return c.json({ error: err?.message || '生成源码草稿失败' }, 400);
  }
});

npmPoolRoutes.delete('/npm-pool/packages/:encodedName', async (c) => {
  const rawName = c.req.param('encodedName');
  let packageName = rawName;
  try {
    packageName = decodeURIComponent(rawName);
  } catch {
    return c.json({ error: '无效的包名编码' }, 400);
  }

  try {
    const res = await uninstallExternalPackage(packageName);
    return c.json(res);
  } catch (err: any) {
    return c.json({ error: err?.message || '卸载依赖包失败' }, 400);
  }
});

npmPoolRoutes.get('/npm-pool/:pkgKey/style.css', async (c) => {
  const pkgKey = c.req.param('pkgKey');
  const css = await readExternalPoolArtifact(pkgKey, 'style');
  if (css === null) return c.text('/* empty */', 200, { 'Content-Type': 'text/css; charset=utf-8' });
  c.header('Content-Type', 'text/css; charset=utf-8');
  c.header('Cache-Control', 'public, max-age=3600');
  return c.body(css);
});

npmPoolRoutes.get('/npm-pool/:pkgKey/comp/:compFile', async (c) => {
  const pkgKey = c.req.param('pkgKey');
  const compFile = c.req.param('compFile');
  const esm = await readExternalPoolArtifact(pkgKey, 'comp', compFile);
  if (esm === null) return c.json({ error: 'External component bundle not found' }, 404);
  c.header('Content-Type', 'application/javascript; charset=utf-8');
  c.header('Cache-Control', 'public, max-age=31536000, immutable');
  return c.body(esm);
});
