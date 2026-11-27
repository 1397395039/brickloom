import { rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { getGatewayStatus, resolveModel } from '../llm/gateway.js';
import { leadsRoutes } from '../routes/leads.js';

const currentDir = dirname(fileURLToPath(import.meta.url));
const LEADS_DATA_DIR = resolve(currentDir, '../../data/leads');

describe('P1-5 gateway dual-model routing & P1-6 server leads API', () => {
  it('resolves distinct planner and patcher models from env vars and exposes real model lists', () => {
    const backup = {
      DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
      DEEPSEEK_PLANNER_MODEL: process.env.DEEPSEEK_PLANNER_MODEL,
      DEEPSEEK_PATCHER_MODEL: process.env.DEEPSEEK_PATCHER_MODEL,
    };
    process.env.DEEPSEEK_API_KEY = 'sk-test';
    process.env.DEEPSEEK_PLANNER_MODEL = 'deepseek-reasoner';
    process.env.DEEPSEEK_PATCHER_MODEL = 'deepseek-chat';
    try {
      const planner = resolveModel('planner');
      const patcher = resolveModel('patcher');
      expect(planner?.modelId).toBe('deepseek-reasoner');
      expect(patcher?.modelId).toBe('deepseek-chat');

      const status = getGatewayStatus();
      expect(status.plannerModel).toBe('deepseek-reasoner');
      expect(status.patcherModel).toBe('deepseek-chat');
      expect(status.providers.deepseek.models).toEqual(['deepseek-reasoner', 'deepseek-chat']);
    } finally {
      for (const [k, v] of Object.entries(backup)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it('persists submitted leads, blocks SSRF webhook targets, rejects honeypot spam, and exports CSV', async () => {
    const testSiteId = `test_leads_${Date.now()}`;
    const app = new Hono();
    app.route('/api', leadsRoutes);

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    try {
      // 1. Valid submission with public webhook relays JSON
      const res1 = await app.request('/api/leads/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteId: testSiteId,
          brandName: 'TestBrand',
          name: '林先生',
          phone: '13800138000',
          note: '企业团购 20 份',
          extraFields: { 城市: '上海' },
          webhookUrl: 'https://93.184.216.34/webhook',
        }),
      });
      expect(res1.status).toBe(200);
      const j1 = (await res1.json()) as any;
      expect(j1.ok).toBe(true);
      expect(j1.webhookDelivered).toBe(true);

      // 2. SSRF private webhook is blocked safely while still accepting lead storage
      const res2 = await app.request('/api/leads/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteId: testSiteId,
          brandName: 'TestBrand',
          name: '陈女士',
          phone: '13900139000',
          webhookUrl: 'http://127.0.0.1:8787/internal',
        }),
      });
      expect(res2.status).toBe(200);
      const j2 = (await res2.json()) as any;
      expect(j2.ok).toBe(true);
      expect(j2.webhookDelivered).toBe(false);
      expect(j2.webhookError).toContain('拦截');

      // 3. Honeypot spam rejected with 400
      const resSpam = await app.request('/api/leads/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteId: testSiteId,
          name: 'Bot',
          phone: '13800138000',
          _hp: 'spam-bot-value',
        }),
      });
      expect(resSpam.status).toBe(400);

      // 4. List & CSV export return both saved leads
      const listRes = await app.request(`/api/leads/${testSiteId}`);
      const listJson = (await listRes.json()) as any;
      expect(listJson.count).toBe(2);

      const csvRes = await app.request(`/api/leads/${testSiteId}/export.csv`);
      expect(csvRes.status).toBe(200);
      const csvText = await csvRes.text();
      expect(csvText).toContain('林先生');
      expect(csvText).toContain('13800138000');
      expect(csvText).toContain('城市=上海');
    } finally {
      fetchSpy.mockRestore();
      await rm(resolve(LEADS_DATA_DIR, `${testSiteId}.json`), { force: true }).catch(() => {});
    }
  });
});
