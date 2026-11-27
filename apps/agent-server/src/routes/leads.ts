import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import { z } from 'zod';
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
  siteId: z.string().default('default'),
  brandName: z.string().max(64).default('品牌活动'),
  name: z.string().trim().min(1, '请填写您的称呼').max(64),
  phone: z.string().trim().min(5, '请填写有效联系方式').max(32),
  note: z.string().max(500).default(''),
  extraFields: z.record(z.string().max(240)).default({}),
  webhookUrl: z.string().max(500).default(''),
  /** Anti-bot honeypot field; must stay empty */
  _hp: z.string().max(0).optional(),
});

function resolveLeadsFile(rawSiteId: string): string {
  const safeId = SAFE_SITE_RE.test(rawSiteId) ? rawSiteId : 'default';
  return resolve(LEADS_DIR, `${safeId}.json`);
}

function csvEscape(val: unknown): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
  return s;
}

export const leadsRoutes = new Hono();

/**
 * Public C-end lead submission endpoint:
 * - Persists leads atomically on the server (no longer trapped in browser localStorage)
 * - Forwards configured Feishu / WeCom / HTTP webhooks server-side with proper `Content-Type: application/json`
 *   through SSRF-hardened `safeFetch`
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
  const record: StoredLeadRecord = {
    id: `lead_${randomUUID().slice(0, 12)}`,
    siteId: SAFE_SITE_RE.test(data.siteId) ? data.siteId : 'default',
    brandName: data.brandName,
    name: data.name,
    phone: data.phone,
    note: data.note,
    extraFields: data.extraFields,
    webhookDelivered: false,
    submittedAt: new Date().toISOString(),
  };

  const webhookUrl = data.webhookUrl.trim();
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
      // Feishu & WeCom robot compatible envelope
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
    webhookDelivered: record.webhookDelivered,
    webhookError: record.webhookError,
  });
});

leadsRoutes.get('/leads/:siteId', async (c) => {
  const siteId = c.req.param('siteId');
  const items = await readJsonSafe<StoredLeadRecord[]>(resolveLeadsFile(siteId), []);
  return c.json({ siteId, count: items.length, items });
});

leadsRoutes.get('/leads/:siteId/export.csv', async (c) => {
  const siteId = c.req.param('siteId');
  const items = await readJsonSafe<StoredLeadRecord[]>(resolveLeadsFile(siteId), []);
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
  c.header('Content-Disposition', `attachment; filename="leads-${encodeURIComponent(siteId)}.csv"`);
  return c.body(csv);
});
