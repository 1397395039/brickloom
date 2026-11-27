import { createHash, createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname } from 'node:path';
import type { DeployedSite, DeployProviderId, DeployProviderInfo, DeploymentVersion } from '@brick/spec';
import type { AssembledSiteResult } from './assembler.js';
import { blake3Hex } from './blake3.js';
import { getMimeType } from './mime.js';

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
  providerDeploymentId?: string;
}

export interface RollbackContext {
  site: DeployedSite;
  targetVersion: DeploymentVersion;
}

export interface DeployProvider {
  readonly id: DeployProviderId;
  readonly displayName: string;
  readonly description: string;
  readonly requiredEnvVars: string[];
  readonly supportsRollback: boolean;
  isConfigured(): boolean;
  deploy(ctx: DeployContext): Promise<DeployProviderResult>;
  rollback?(ctx: RollbackContext): Promise<{ liveUrl: string; versionUrl: string }>;
}

/**
 * Picks the first non-internal IPv4 LAN address so mobile devices on the same Wi-Fi
 * can scan the QR code and open the live locally hosted campaign page immediately!
 */
export function detectLanIpv4(): string | null {
  const nets = networkInterfaces();
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const net of entries) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
        return net.address;
      }
    }
  }
  return null;
}

export function resolvePublicBaseUrl(requestOrigin: string): { browserBase: string; qrBase: string } {
  const configured = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, '');
  if (configured) {
    return { browserBase: configured, qrBase: configured };
  }
  const cleanOrigin = requestOrigin.replace(/\/+$/, '');
  try {
    const parsed = new URL(cleanOrigin);
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      const lanIp = detectLanIpv4();
      if (lanIp) {
        const portPart = parsed.port ? `:${parsed.port}` : '';
        return {
          browserBase: cleanOrigin,
          qrBase: `${parsed.protocol}//${lanIp}${portPart}`,
        };
      }
    }
  } catch {
    // ignore URL parse error
  }
  return { browserBase: cleanOrigin, qrBase: cleanOrigin };
}

class LocalStaticDeployProvider implements DeployProvider {
  readonly id = 'local' as const;
  readonly displayName = '本地内置静态托管';
  readonly description = '零配置秒级上线，自动分配永久访问地址、短链与手机扫码预览二维码，支持一键原子回滚。';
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
    return { url, shortUrl, qrUrl, versionUrl, providerDeploymentId: ctx.versionId };
  }

  async rollback(ctx: RollbackContext) {
    return { liveUrl: ctx.targetVersion.url, versionUrl: ctx.targetVersion.versionUrl };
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
    const apiBase = `https://api.cloudflare.com/client/v4`;

    // Step 1: Acquire short-lived Direct Upload JWT
    const tokenRes = await fetch(
      `${apiBase}/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(project)}/upload-token`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const tokenJson = (await tokenRes.json().catch(() => null)) as any;
    const jwt = tokenJson?.result?.jwt;
    if (!tokenRes.ok || !tokenJson?.success || !jwt) {
      throw new Error(
        `Cloudflare Pages 获取 upload-token 失败: ${tokenJson?.errors?.[0]?.message || `HTTP ${tokenRes.status}`}`,
      );
    }

    // Step 2: Compute Cloudflare Direct Upload 32-char BLAKE3 hashes (base64 + extension)
    const manifest: Record<string, string> = {};
    const assetByHash = new Map<string, { base64: string; contentType: string }>();
    for (const file of ctx.assembled.files) {
      const buf = await readFile(file.absPath);
      const b64 = buf.toString('base64');
      const ext = extname(file.relPath).replace(/^\./, '').toLowerCase();
      const hash32 = blake3Hex(`${b64}${ext}`).slice(0, 32);
      manifest[`/${file.relPath}`] = hash32;
      if (!assetByHash.has(hash32)) {
        assetByHash.set(hash32, { base64: b64, contentType: getMimeType(file.relPath) });
      }
    }

    const allHashes = Array.from(assetByHash.keys());

    // Step 3: Check missing hashes, upload missing payloads in batches, then upsert hashes
    const checkRes = await fetch(`${apiBase}/pages/assets/check-missing`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ hashes: allHashes }),
    });
    const checkJson = (await checkRes.json().catch(() => null)) as any;
    if (!checkRes.ok || !checkJson?.success) {
      throw new Error(
        `Cloudflare Pages check-missing 失败: ${checkJson?.errors?.[0]?.message || `HTTP ${checkRes.status}`}`,
      );
    }
    const missingHashes: string[] = Array.isArray(checkJson.result) ? checkJson.result : allHashes;

    // Upload missing assets in <= 15MB batches
    const MAX_BATCH_BYTES = 15 * 1024 * 1024;
    let batch: Array<{ key: string; value: string; metadata: { contentType: string }; base64: true }> = [];
    let batchBytes = 0;

    const flushBatch = async () => {
      if (batch.length === 0) return;
      const uploadRes = await fetch(`${apiBase}/pages/assets/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${jwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(batch),
      });
      const uploadJson = (await uploadRes.json().catch(() => null)) as any;
      if (!uploadRes.ok || !uploadJson?.success) {
        throw new Error(
          `Cloudflare Pages 资产上传失败: ${uploadJson?.errors?.[0]?.message || `HTTP ${uploadRes.status}`}`,
        );
      }
      batch = [];
      batchBytes = 0;
    };

    for (const hash of missingHashes) {
      const asset = assetByHash.get(hash);
      if (!asset) continue;
      if (batchBytes + asset.base64.length > MAX_BATCH_BYTES && batch.length > 0) {
        await flushBatch();
      }
      batch.push({
        key: hash,
        value: asset.base64,
        metadata: { contentType: asset.contentType },
        base64: true,
      });
      batchBytes += asset.base64.length;
    }
    await flushBatch();

    const upsertRes = await fetch(`${apiBase}/pages/assets/upsert-hashes`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ hashes: allHashes }),
    });
    if (!upsertRes.ok) {
      throw new Error(`Cloudflare Pages upsert-hashes 失败 (HTTP ${upsertRes.status})`);
    }

    // Step 4: Create deployment with manifest JSON
    const form = new FormData();
    form.append('manifest', JSON.stringify(manifest));

    const res = await fetch(
      `${apiBase}/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(project)}/deployments`,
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
    const { browserBase, qrBase } = resolvePublicBaseUrl(ctx.requestOrigin);
    return {
      url: deployedUrl,
      shortUrl: `${browserBase}/s/${encodeURIComponent(ctx.shortCode)}`,
      qrUrl: `${qrBase}/s/${encodeURIComponent(ctx.shortCode)}`,
      versionUrl: deployedUrl,
      providerDeploymentId: json.result.id ? String(json.result.id) : undefined,
    };
  }

  async rollback(ctx: RollbackContext) {
    if (!this.isConfigured()) {
      throw new Error(`Cloudflare Pages 尚未配置环境变量：${this.requiredEnvVars.join(', ')}`);
    }
    const deploymentId = ctx.targetVersion.providerDeploymentId;
    if (!deploymentId) {
      throw new Error('该历史版本缺少 Cloudflare deploymentId，无法在云端回滚，请重新发布或前往 Cloudflare 控制台操作。');
    }
    const token = process.env.CLOUDFLARE_API_TOKEN!.trim();
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID!.trim();
    const project = process.env.CLOUDFLARE_PAGES_PROJECT!.trim();
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/pages/projects/${encodeURIComponent(project)}/deployments/${encodeURIComponent(deploymentId)}/rollback`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    const json = (await res.json().catch(() => null)) as any;
    if (!res.ok || !json?.success) {
      throw new Error(`Cloudflare Pages 云端回滚失败: ${json?.errors?.[0]?.message || `HTTP ${res.status}`}`);
    }
    const liveUrl = String(json?.result?.url || ctx.targetVersion.url);
    return { liveUrl, versionUrl: liveUrl };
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
    const { browserBase, qrBase } = resolvePublicBaseUrl(ctx.requestOrigin);
    return {
      url: deployedUrl,
      shortUrl: `${browserBase}/s/${encodeURIComponent(ctx.shortCode)}`,
      qrUrl: `${qrBase}/s/${encodeURIComponent(ctx.shortCode)}`,
      versionUrl: deployedUrl,
      providerDeploymentId: json.id ? String(json.id) : undefined,
    };
  }

  async rollback(ctx: RollbackContext) {
    if (!this.isConfigured()) {
      throw new Error(`Vercel 尚未配置环境变量：${this.requiredEnvVars.join(', ')}`);
    }
    const deploymentId = ctx.targetVersion.providerDeploymentId;
    if (!deploymentId) {
      throw new Error('该历史版本缺少 Vercel deploymentId，无法执行云端回滚。');
    }
    const token = process.env.VERCEL_TOKEN!.trim();
    const projectName = process.env.VERCEL_PROJECT_NAME!.trim();
    const res = await fetch(
      `https://api.vercel.com/v9/projects/${encodeURIComponent(projectName)}/rollback/${encodeURIComponent(deploymentId)}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    if (!res.ok) {
      const json = (await res.json().catch(() => null)) as any;
      throw new Error(`Vercel 云端回滚失败: ${json?.error?.message || `HTTP ${res.status}`}`);
    }
    return { liveUrl: ctx.targetVersion.url, versionUrl: ctx.targetVersion.versionUrl };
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
    // Map sha1 -> array of files so identical-content files at multiple paths are ALL uploaded
    const hashToFiles = new Map<string, Array<{ relPath: string; buf: Buffer }>>();
    for (const f of ctx.assembled.files) {
      const buf = await readFile(f.absPath);
      const sha1 = createHash('sha1').update(buf).digest('hex');
      fileHashes[`/${f.relPath}`] = sha1;
      const list = hashToFiles.get(sha1) ?? [];
      list.push({ relPath: f.relPath, buf });
      hashToFiles.set(sha1, list);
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
      const items = hashToFiles.get(sha1);
      if (!items) continue;
      for (const item of items) {
        const encodedPath = item.relPath
          .split('/')
          .map((seg) => encodeURIComponent(seg))
          .join('/');
        let lastStatus = 0;
        let uploaded = false;
        for (let attempt = 0; attempt < 3; attempt++) {
          const putRes = await fetch(
            `https://api.netlify.com/api/v1/deploys/${encodeURIComponent(deployObj.id)}/files/${encodedPath}`,
            {
              method: 'PUT',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/octet-stream',
              },
              body: new Uint8Array(item.buf),
            },
          );
          lastStatus = putRes.status;
          if (putRes.ok) {
            uploaded = true;
            break;
          }
          if (putRes.status < 500 && putRes.status !== 429) break;
        }
        if (!uploaded) {
          throw new Error(`Netlify 上传文件 ${item.relPath} 失败 (HTTP ${lastStatus})`);
        }
      }
    }

    const deployedUrl = String(deployObj.ssl_url || deployObj.deploy_ssl_url || deployObj.url);
    const { browserBase, qrBase } = resolvePublicBaseUrl(ctx.requestOrigin);
    return {
      url: deployedUrl,
      shortUrl: `${browserBase}/s/${encodeURIComponent(ctx.shortCode)}`,
      qrUrl: `${qrBase}/s/${encodeURIComponent(ctx.shortCode)}`,
      versionUrl: String(deployObj.deploy_ssl_url || deployedUrl),
      providerDeploymentId: String(deployObj.id),
    };
  }

  async rollback(ctx: RollbackContext) {
    if (!this.isConfigured()) {
      throw new Error(`Netlify 尚未配置环境变量：${this.requiredEnvVars.join(', ')}`);
    }
    const deployId = ctx.targetVersion.providerDeploymentId;
    if (!deployId) {
      throw new Error('该历史版本缺少 Netlify deployId，无法执行云端回滚。');
    }
    const token = process.env.NETLIFY_AUTH_TOKEN!.trim();
    const siteId = process.env.NETLIFY_SITE_ID!.trim();
    const res = await fetch(
      `https://api.netlify.com/api/v1/sites/${encodeURIComponent(siteId)}/deploys/${encodeURIComponent(deployId)}/restore`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    const json = (await res.json().catch(() => null)) as any;
    if (!res.ok) {
      throw new Error(`Netlify 云端回滚失败: ${json?.message || `HTTP ${res.status}`}`);
    }
    const liveUrl = String(json?.ssl_url || ctx.targetVersion.url);
    return { liveUrl, versionUrl: String(json?.deploy_ssl_url || ctx.targetVersion.versionUrl) };
  }
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

function encodeS3UriPath(objectKey: string): string {
  return `/${objectKey
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')}`;
}

export function buildAwsSigV4Headers(params: {
  method: string;
  host: string;
  objectKey: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  contentType: string;
  cacheControl: string;
  body: Buffer;
  now?: Date;
}): Record<string, string> {
  const now = params.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(params.body);

  const canonicalHeaders =
    `cache-control:${params.cacheControl}\n` +
    `content-type:${params.contentType}\n` +
    `host:${params.host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'cache-control;content-type;host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    params.method.toUpperCase(),
    encodeS3UriPath(params.objectKey),
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${params.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  return {
    'Content-Type': params.contentType,
    'Cache-Control': params.cacheControl,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

class OssDeployProvider implements DeployProvider {
  readonly id = 'oss' as const;
  readonly displayName = '对象存储 OSS / S3 CDN';
  readonly description = '直传阿里云 OSS 或标准 AWS S3 / R2 / MinIO 兼容对象存储 Bucket，自动附带完整 MIME 与 CDN 长缓存头。';
  readonly requiredEnvVars = ['OSS_BUCKET', 'OSS_ENDPOINT', 'OSS_ACCESS_KEY_ID', 'OSS_ACCESS_KEY_SECRET'];
  readonly supportsRollback = true;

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
    const signMode = (
      process.env.OSS_SIGN_MODE?.trim().toLowerCase() ||
      (endpoint.includes('aliyuncs.com') ? 'aliyun' : 's3')
    ) as 'aliyun' | 's3';
    const region = process.env.OSS_REGION?.trim() || 'us-east-1';
    const prefix = `brick-campaigns/${ctx.slug}/${ctx.versionId}`;
    const host = `${bucket}.${endpoint}`;

    for (const f of ctx.assembled.files) {
      const buf = await readFile(f.absPath);
      const objectKey = `${prefix}/${f.relPath}`;
      const contentType = getMimeType(f.relPath);
      const cacheControl =
        f.relPath.endsWith('.html') || f.relPath.endsWith('.json')
          ? 'no-cache, no-store, must-revalidate'
          : 'public, max-age=31536000, immutable';

      let headers: Record<string, string>;
      if (signMode === 's3') {
        headers = buildAwsSigV4Headers({
          method: 'PUT',
          host,
          objectKey,
          region,
          accessKeyId: keyId,
          secretAccessKey: keySecret,
          contentType,
          cacheControl,
          body: buf,
        });
      } else {
        const dateStr = new Date().toUTCString();
        const canonical = `PUT\n\n${contentType}\n${dateStr}\n/${bucket}/${objectKey}`;
        const sig = createHmac('sha1', keySecret).update(canonical).digest('base64');
        headers = {
          Date: dateStr,
          'Content-Type': contentType,
          'Cache-Control': cacheControl,
          Authorization: `OSS ${keyId}:${sig}`,
        };
      }

      const encodedUrl = `https://${host}${encodeS3UriPath(objectKey)}`;
      const putRes = await fetch(encodedUrl, {
        method: 'PUT',
        headers,
        body: new Uint8Array(buf),
      });
      if (!putRes.ok) {
        throw new Error(`OSS/S3 上传对象 ${objectKey} 失败 (HTTP ${putRes.status})`);
      }
    }

    const publicBase = (process.env.OSS_PUBLIC_BASE_URL || `https://${host}`).replace(/\/+$/, '');
    const deployedUrl = `${publicBase}/${prefix}/index.html`;
    const { browserBase, qrBase } = resolvePublicBaseUrl(ctx.requestOrigin);
    return {
      url: deployedUrl,
      shortUrl: `${browserBase}/s/${encodeURIComponent(ctx.shortCode)}`,
      qrUrl: `${qrBase}/s/${encodeURIComponent(ctx.shortCode)}`,
      versionUrl: deployedUrl,
      providerDeploymentId: prefix,
    };
  }

  async rollback(ctx: RollbackContext) {
    // Each OSS/S3 release lives at an immutable versioned prefix; rolling back switches liveUrl & short-link target cleanly.
    return { liveUrl: ctx.targetVersion.url, versionUrl: ctx.targetVersion.versionUrl };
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

export function getDeployProvider(id: DeployProviderId): DeployProvider {
  const found = PROVIDER_MAP.get(id);
  if (!found) throw new Error(`未知发布渠道: ${id}`);
  return found;
}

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
