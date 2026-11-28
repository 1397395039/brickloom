import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import { z } from 'zod';
import { walkPageBlocks } from '@brick/spec';
import { findSiteById, findSiteBySlug, readDeploymentVersionSchema } from '../deploy/store.js';
import { isRequestAdminAuthorized } from '../security/middleware.js';
import { safeFetch, SsrfBlockedError } from '../security/safe-fetch.js';
import { readJsonSafe, updateJsonAtomic } from '../store/atomic-json.js';

const currentDir = dirname(fileURLToPath(import.meta.url));
const LEADS_DIR = resolve(currentDir, '../../data/leads');
const SAFE_SITE_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export interface StoredLeadRecord {
  id: string;
  siteId: string;
  brandName: string;
  name: string;
  phone: string;
  note: string;
  extraFields: Record<string, string>;
  webhookDelivered: boolean;
  webhookError?: string;
  submittedAt: string;
}

const submitLeadSchema = z.object({
  siteId: z.string().max(64).default('default'),
  brandName: z.string().max(64).default('品牌活动'),
  name: z.string().trim().min(1, '请填写您的称呼').max(64),
  phone: z.string().trim().min(5, '请填写有效联系方式').max(32),
  note: z.string().max(500).default(''),
  extraFields: z
    .record(z.string().max(64), z.string().max(240))
    .refine((obj) => Object.keys(obj).length <= 20, '扩展字段数量不能超过 20 项')
    .default({}),
  webhookUrl: z.string().max(500).default(''),
  /** Anti-bot honeypot field; must stay empty */
  _hp: z.string().max(0).optional(),
});

function resolveLeadsFile(rawSiteId: string): string {
  const safeId = SAFE_SITE_RE.test(rawSiteId) ? rawSiteId : 'default';
  return resolve(LEADS_DIR, `${safeId}.json`);
}

/**
 * Escapes CSV cells and neutralizes Spreadsheet Formula Injection (`=`, `+`, `-`, `@`, `\t`, `\r`).
 */
export function csvEscape(val: unknown): string {
  let s = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/^\s*[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
  return s;
}

async function resolveServerConfiguredWebhook(siteId: string, activeVersionId: string): Promise<string> {
  const doc = await readDeploymentVersionSchema(siteId, activeVersionId);
  if (!doc) return '';
  let found = '';
  walkPageBlocks(doc, (block) => {
    if (!found && block.type === 'LeadForm' && typeof block.props?.webhookUrl === 'string') {
      const candidate = block.props.webhookUrl.trim();
      if (/^https?:\/\//i.test(candidate)) {
        found = candidate;
      }
    }
  });
  return found;
}

export const leadsRoutes = new Hono();

/**
 * Public C-end lead submission endpoint:
 * - Resolves deployed site by `siteId` OR `slug` so `/p/:slug/` submissions map to `site.siteId`
 * - Uses server-archived `webhookUrl` for deployed sites (never trusts spoofed client webhook URLs in production)
 * - Relays JSON webhooks through SSRF-hardened `safeFetch`
 */
leadsRoutes.post('/leads/submit', async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = submitLeadSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message || '留资表单参数校验失败' },
      400,
    );
  }

  const data = parsed.data;
  const rawSiteKey = SAFE_SITE_RE.test(data.siteId) ? data.siteId : 'default';
  const matchedSite = (await findSiteById(rawSiteKey)) ?? (await findSiteBySlug(rawSiteKey));

  const authConfigured = Boolean(process.env.BRICK_ADMIN_TOKEN?.trim());
  const isAdminCaller = isRequestAdminAuthorized(c);

  // When BRICK_ADMIN_TOKEN is enabled in production, reject unauthenticated submissions to non-existent random siteIds
  if (!matchedSite && authConfigured && !isAdminCaller) {
    return c.json({ ok: false, error: '未找到对应的已发布活动站点' }, 404);
  }

  const normalizedSiteId = matchedSite ? matchedSite.siteId : rawSiteKey;
  let webhookUrl = '';
  if (matchedSite) {
    webhookUrl = await resolveServerConfiguredWebhook(matchedSite.siteId, matchedSite.activeVersionId);
  } else if (!authConfigured || isAdminCaller) {
    webhookUrl = data.webhookUrl.trim();
  }

  const record: StoredLeadRecord = {
    id: `lead_${randomUUID().slice(0, 12)}`,
    siteId: normalizedSiteId,
    brandName: data.brandName,
    name: data.name,
    phone: data.phone,
    note: data.note,
    extraFields: data.extraFields,
    webhookDelivered: false,
    submittedAt: new Date().toISOString(),
  };

  if (webhookUrl && /^https?:\/\//i.test(webhookUrl)) {
    const extraLines = Object.entries(data.extraFields)
      .filter(([, v]) => Boolean(v))
      .map(([k, v]) => `${k}：${v}`)
      .join('\n');
    const summaryText = `[${record.brandName}] 新营销留资线索\n姓名：${record.name}\n手机：${record.phone}${record.note ? `\n备注：${record.note}` : ''}${extraLines ? `\n${extraLines}` : ''}`;

    const webhookPayload = {
      leadId: record.id,
      siteId: record.siteId,
      brandName: record.brandName,
      name: record.name,
      phone: record.phone,
      note: record.note,
      extraFields: record.extraFields,
      submittedAt: record.submittedAt,
      msg_type: 'text',
      msgtype: 'text',
      content: { text: summaryText },
      text: { content: summaryText },
    };

    try {
      const res = await safeFetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(webhookPayload),
        timeoutMs: 6000,
        maxRedirects: 2,
      });
      record.webhookDelivered = res.ok;
      if (!res.ok) {
        record.webhookError = `Webhook 返回 HTTP ${res.status}`;
      }
    } catch (err: any) {
      record.webhookDelivered = false;
      record.webhookError = err instanceof SsrfBlockedError ? err.message : err?.message || 'Webhook 推送失败';
    }
  }

  const filePath = resolveLeadsFile(record.siteId);
  await updateJsonAtomic<StoredLeadRecord[]>(filePath, [], (existing) => [record, ...existing].slice(0, 5000));

  return c.json({
    ok: true,
    leadId: record.id,
    siteId: record.siteId,
    webhookDelivered: record.webhookDelivered,
    ...(authConfigured && !isAdminCaller ? {} : { webhookError: record.webhookError }),
  });
});

leadsRoutes.get('/leads/:siteId', async (c) => {
  const rawKey = c.req.param('siteId');
  const matchedSite = (await findSiteById(rawKey)) ?? (await findSiteBySlug(rawKey));
  const targetSiteId = matchedSite ? matchedSite.siteId : rawKey;
  const items = await readJsonSafe<StoredLeadRecord[]>(resolveLeadsFile(targetSiteId), []);
  return c.json({ siteId: targetSiteId, count: items.length, items });
});

leadsRoutes.get('/leads/:siteId/export.csv', async (c) => {
  const rawKey = c.req.param('siteId');
  const matchedSite = (await findSiteById(rawKey)) ?? (await findSiteBySlug(rawKey));
  const targetSiteId = matchedSite ? matchedSite.siteId : rawKey;
  const items = await readJsonSafe<StoredLeadRecord[]>(resolveLeadsFile(targetSiteId), []);
  const header = ['提交时间', '品牌', '姓名', '联系方式', '备注', '扩展字段', 'Webhook状态'];
  const rows = items.map((r) =>
    [
      r.submittedAt,
      r.brandName,
      r.name,
      r.phone,
      r.note,
      Object.entries(r.extraFields || {})
        .map(([k, v]) => `${k}=${v}`)
        .join('; '),
      r.webhookDelivered ? '已推送' : r.webhookError || '本地入库',
    ]
      .map(csvEscape)
      .join(','),
  );
  const csv = `\uFEFF${[header.join(','), ...rows].join('\n')}`;
  c.header('Content-Type', 'text/csv; charset=utf-8');
  c.header('Content-Disposition', `attachment; filename="leads-${encodeURIComponent(targetSiteId)}.csv"`);
  return c.body(csv);
});
