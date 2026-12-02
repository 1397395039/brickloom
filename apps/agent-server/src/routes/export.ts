import { Hono } from 'hono';
import { z } from 'zod';
import { PageDocumentSchema, SiteDocumentSchema } from '@brick/spec';
import { buildUnifiedStandaloneHtml, buildViteProjectFiles } from '../deploy/export-builder.js';

export const exportRoutes = new Hono();

const exportReqSchema = z
  .object({
    document: PageDocumentSchema.optional(),
    site: SiteDocumentSchema.optional(),
  })
  .refine((v) => Boolean(v.site || v.document), {
    message: '必须提供 site 或 document',
  });

exportRoutes.post('/export/standalone-html', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = exportReqSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: '页面数据格式校验失败', issues: parsed.error.issues }, 400);
  }
  try {
    const html = await buildUnifiedStandaloneHtml(parsed.data.site ?? parsed.data.document!);
    return c.json({ html });
  } catch (err: any) {
    return c.json({ error: err?.message || '生成统一单文件 HTML 失败' }, 500);
  }
});

exportRoutes.post('/export/vite-zip', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = exportReqSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ error: '页面数据格式校验失败', issues: parsed.error.issues }, 400);
  }
  try {
    const files = await buildViteProjectFiles(parsed.data.site ?? parsed.data.document!);
    return c.json({ files });
  } catch (err: any) {
    return c.json({ error: err?.message || '生成 React + Vite 源码工程失败' }, 500);
  }
});
