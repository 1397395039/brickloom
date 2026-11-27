import { createHash, createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import type { DeployProviderId, DeployProviderInfo } from '@brick/spec';
import type { AssembledSiteResult } from './assembler.js';

export interface DeployContext {
  siteId: string;
  slug: string;
  shortCode: string;
  versionId: string;
  requestOrigin: string;
  assembled: AssembledSiteResult;
}

export interface DeployProviderResult {
  url: string;
  shortUrl: string;
  qrUrl: string;
  versionUrl: string;
}

export interface DeployProvider {
  readonly id: DeployProviderId;
  readonly displayName: string;
  readonly description: string;
  readonly requiredEnvVars: string[];
  readonly supportsRollback: boolean;
  isConfigured(): boolean;
  deploy(ctx: DeployContext): Promise<DeployProviderResult>;
}

function detectLanIpv4(): string | null {
  try {
    const nets = networkInterfaces();
    for (const entries of Object.values(nets)) {
      for (const info of entries ?? []) {
        if (info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.')) {
          return info.address;
        }
      }
    }
  } catch {
    // Restricted sandbox or container environment
  }
  return null;
}

function resolvePublicBaseUrl(requestOrigin: string): { browserBase: string; qrBase: string } {
  const configured = (process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
  if (configured) {
    return { browserBase: configured, qrBase: configured };
  }

  const port = process.env.PORT || '8787';
  const serverOrigin = requestOrigin.includes(':5173')
    ? requestOrigin.replace(':5173', `:${port}`)
    : requestOrigin.replace(/\/+$/, '') || `http://localhost:${port}`;

  const lanIp = detectLanIpv4();
  const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(serverOrigin);
  const qrBase = isLocalhost && lanIp ? `http://${lanIp}:${port}` : serverOrigin;

  return { browserBase: serverOrigin, qrBase };
}

class LocalStaticDeployProvider implements DeployProvider {
  readonly id = 'local' as const;
  readonly displayName = '本地静态托管（即时上线）';
  readonly description = '零配置秒级上线，自动生成可访问站点 URL、短链跳转与局域网手机扫码二维码，支持原子回滚。';
  readonly requiredEnvVars: string[] = [];
  readonly supportsRollback = true;

  isConfigured() {
    return true;
  }

  async deploy(ctx: DeployContext): Promise<DeployProviderResult> {
    const { browserBase, qrBase } = resolvePublicBaseUrl(ctx.requestOrigin);
    const url = `${browserBase}/p/${encodeURIComponent(ctx.slug)}/`;
    const shortUrl = `${browserBase}/s/${encodeURIComponent(ctx.shortCode)}`;
    const qrUrl = `${qrBase}/s/${encodeURIComponent(ctx.shortCode)}`;
    const versionUrl = `${browserBase}/p/${encodeURIComponent(ctx.slug)}/v/${encodeURIComponent(ctx.versionId)}/`;
    return { url, shortUrl, qrUrl, versionUrl };
  }
}

class CloudflarePagesProvider implements DeployProvider {
  readonly id = 'cloudflare-pages' as const;
  readonly displayName = 'Cloudflare Pages';
  readonly description = '通过 Cloudflare Pages Direct Upload API 全球边缘节点部署，支持自定义域名与自动 HTTPS。';
  readonly requiredEnvVars = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_PAGES_PROJECT'];
  readonly supportsRollback = true;

  isConfigured() {
    return this.requiredEnvVars.every((k) => Boolean(process.env[k]?.trim()));
  }

  async deploy(ctx: DeployContext): Promise<DeployProviderResult> {
    if (!this.isConfigured()) {
      throw new Error(`Cloudflare Pages 尚未配置环境变量：${this.requiredEnvVars.join(', ')}`);
    }
    const token = process.env.CLOUDFLARE_API_TOKEN!.trim();
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID!.trim();
    const project = process.env.CLOUDFLARE_PAGES_PROJECT!.trim();

    const manifest: Record<string, string> = {};
    const form = new FormData();
    for (const file of ctx.assembled.files) {
      const buf = await readFile(file.absPath);
      const hash = createHash('sha256').update(buf).digest('hex');
      manifest[`/${file.relPath}`] = hash;
      form.append(hash, new Blob([buf]), file.relPath);
    }
    form.append('manifest', JSON.stringify(manifest));

    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(project)}/deployments`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      },
    );
    const json = (await res.json().catch(() => null)) as any;
    if (!res.ok || !json?.success || !json?.result?.url) {
      throw new Error(`Cloudflare Pages 部署失败: ${json?.errors?.[0]?.message || `HTTP ${res.status}`}`);
    }
    const deployedUrl = String(json.result.url);
    return {
      url: deployedUrl,
      shortUrl: deployedUrl,
      qrUrl: deployedUrl,
      versionUrl: deployedUrl,
    };
  }
}

class VercelDeployProvider implements DeployProvider {
  readonly id = 'vercel' as const;
  readonly displayName = 'Vercel Static';
  readonly description = '通过 Vercel Deployments v13 API 直接推送静态产物，获取 *.vercel.app 全球加速地址。';
  readonly requiredEnvVars = ['VERCEL_TOKEN', 'VERCEL_PROJECT_NAME'];
  readonly supportsRollback = true;

  isConfigured() {
    return this.requiredEnvVars.every((k) => Boolean(process.env[k]?.trim()));
  }

  async deploy(ctx: DeployContext): Promise<DeployProviderResult> {
    if (!this.isConfigured()) {
      throw new Error(`Vercel 尚未配置环境变量：${this.requiredEnvVars.join(', ')}`);
    }
    const token = process.env.VERCEL_TOKEN!.trim();
    const projectName = process.env.VERCEL_PROJECT_NAME!.trim();

    const filesPayload = await Promise.all(
      ctx.assembled.files.map(async (f) => ({
        file: f.relPath,
        data: (await readFile(f.absPath)).toString('base64'),
        encoding: 'base64' as const,
      })),
    );

    const res = await fetch('https://api.vercel.com/v13/deployments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: projectName,
        files: filesPayload,
        projectSettings: { framework: null },
        target: 'production',
      }),
    });
    const json = (await res.json().catch(() => null)) as any;
    if (!res.ok || !json?.url) {
      throw new Error(`Vercel 部署失败: ${json?.error?.message || `HTTP ${res.status}`}`);
    }
    const deployedUrl = json.url.startsWith('http') ? json.url : `https://${json.url}`;
    return {
      url: deployedUrl,
      shortUrl: deployedUrl,
      qrUrl: deployedUrl,
      versionUrl: deployedUrl,
    };
  }
}

class NetlifyDeployProvider implements DeployProvider {
  readonly id = 'netlify' as const;
  readonly displayName = 'Netlify Drop';
  readonly description = '通过 Netlify File Digest API 增量上传变更文件，快速分发静态营销站。';
  readonly requiredEnvVars = ['NETLIFY_AUTH_TOKEN', 'NETLIFY_SITE_ID'];
  readonly supportsRollback = true;

  isConfigured() {
    return this.requiredEnvVars.every((k) => Boolean(process.env[k]?.trim()));
  }

  async deploy(ctx: DeployContext): Promise<DeployProviderResult> {
    if (!this.isConfigured()) {
      throw new Error(`Netlify 尚未配置环境变量：${this.requiredEnvVars.join(', ')}`);
    }
    const token = process.env.NETLIFY_AUTH_TOKEN!.trim();
    const siteId = process.env.NETLIFY_SITE_ID!.trim();

    const fileHashes: Record<string, string> = {};
    const hashToBuffer = new Map<string, { relPath: string; buf: Buffer }>();
    for (const f of ctx.assembled.files) {
      const buf = await readFile(f.absPath);
      const sha1 = createHash('sha1').update(buf).digest('hex');
      fileHashes[`/${f.relPath}`] = sha1;
      hashToBuffer.set(sha1, { relPath: f.relPath, buf });
    }

    const createRes = await fetch(`https://api.netlify.com/api/v1/sites/${encodeURIComponent(siteId)}/deploys`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ files: fileHashes }),
    });
    const deployObj = (await createRes.json().catch(() => null)) as any;
    if (!createRes.ok || !deployObj?.id) {
      throw new Error(`Netlify 创建部署失败: ${deployObj?.message || `HTTP ${createRes.status}`}`);
    }

    const required: string[] = Array.isArray(deployObj.required) ? deployObj.required : [];
    for (const sha1 of required) {
      const item = hashToBuffer.get(sha1);
      if (!item) continue;
      await fetch(
        `https://api.netlify.com/api/v1/deploys/${encodeURIComponent(deployObj.id)}/files/${item.relPath}`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/octet-stream',
          },
          body: new Uint8Array(item.buf),
        },
      );
    }

    const deployedUrl = String(deployObj.ssl_url || deployObj.deploy_ssl_url || deployObj.url);
    return {
      url: deployedUrl,
      shortUrl: deployedUrl,
      qrUrl: deployedUrl,
      versionUrl: String(deployObj.deploy_ssl_url || deployedUrl),
    };
  }
}

class OssDeployProvider implements DeployProvider {
  readonly id = 'oss' as const;
  readonly displayName = '对象存储 OSS / CDN';
  readonly description = '直传阿里云 OSS / S3 兼容对象存储 Bucket，配合企业自有 CDN 域名高并发承接大促流量。';
  readonly requiredEnvVars = ['OSS_BUCKET', 'OSS_ENDPOINT', 'OSS_ACCESS_KEY_ID', 'OSS_ACCESS_KEY_SECRET'];
  readonly supportsRollback = false;

  isConfigured() {
    return this.requiredEnvVars.every((k) => Boolean(process.env[k]?.trim()));
  }

  async deploy(ctx: DeployContext): Promise<DeployProviderResult> {
    if (!this.isConfigured()) {
      throw new Error(`OSS 尚未配置环境变量：${this.requiredEnvVars.join(', ')}`);
    }
    const bucket = process.env.OSS_BUCKET!.trim();
    const endpoint = process.env.OSS_ENDPOINT!.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const keyId = process.env.OSS_ACCESS_KEY_ID!.trim();
    const keySecret = process.env.OSS_ACCESS_KEY_SECRET!.trim();
    const prefix = `brick-campaigns/${ctx.slug}/${ctx.versionId}`;

    for (const f of ctx.assembled.files) {
      const buf = await readFile(f.absPath);
      const objectKey = `${prefix}/${f.relPath}`;
      const dateStr = new Date().toUTCString();
      const contentType = f.relPath.endsWith('.html')
        ? 'text/html; charset=utf-8'
        : f.relPath.endsWith('.js') || f.relPath.endsWith('.mjs')
          ? 'application/javascript; charset=utf-8'
          : f.relPath.endsWith('.css')
            ? 'text/css; charset=utf-8'
            : f.relPath.endsWith('.json')
              ? 'application/json; charset=utf-8'
              : 'application/octet-stream';
      const canonical = `PUT\n\n${contentType}\n${dateStr}\n/${bucket}/${objectKey}`;
      const sig = createHmac('sha1', keySecret).update(canonical).digest('base64');

      const putRes = await fetch(`https://${bucket}.${endpoint}/${objectKey}`, {
        method: 'PUT',
        headers: {
          Date: dateStr,
          'Content-Type': contentType,
          Authorization: `OSS ${keyId}:${sig}`,
        },
        body: new Uint8Array(buf),
      });
      if (!putRes.ok) {
        throw new Error(`OSS 上传对象 ${objectKey} 失败 (HTTP ${putRes.status})`);
      }
    }

    const publicBase = (process.env.OSS_PUBLIC_BASE_URL || `https://${bucket}.${endpoint}`).replace(/\/+$/, '');
    const deployedUrl = `${publicBase}/${prefix}/index.html`;
    return {
      url: deployedUrl,
      shortUrl: deployedUrl,
      qrUrl: deployedUrl,
      versionUrl: deployedUrl,
    };
  }
}

const PROVIDERS: readonly DeployProvider[] = [
  new LocalStaticDeployProvider(),
  new CloudflarePagesProvider(),
  new VercelDeployProvider(),
  new NetlifyDeployProvider(),
  new OssDeployProvider(),
];

const PROVIDER_MAP = new Map<DeployProviderId, DeployProvider>(PROVIDERS.map((p) => [p.id, p]));

export function listDeployProviders(): DeployProviderInfo[] {
  return PROVIDERS.map((p) => ({
    id: p.id,
    displayName: p.displayName,
    description: p.description,
    configured: p.isConfigured(),
    requiredEnvVars: p.requiredEnvVars,
    supportsRollback: p.supportsRollback,
  }));
}

export function getDeployProvider(id: DeployProviderId): DeployProvider {
  const p = PROVIDER_MAP.get(id);
  if (!p) throw new Error(`未知发布渠道: ${id}`);
  return p;
}
