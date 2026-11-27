import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

function parseIpv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return null;
    const oct = Number(p);
    if (oct < 0 || oct > 255) return null;
    num = (num << 8) | oct;
  }
  return num >>> 0;
}

function inIpv4Cidr(ipInt: number, baseIp: string, prefixLen: number): boolean {
  const baseInt = parseIpv4ToInt(baseIp);
  if (baseInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback, link-local,
 * carrier-grade NAT (including Aliyun metadata 100.100.100.200), multicast, or unspecified range.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const zoneIdx = ip.indexOf('%');
  const cleanIp = zoneIdx >= 0 ? ip.slice(0, zoneIdx) : ip;

  const ipVersion = isIP(cleanIp);
  if (ipVersion === 4) {
    const ipInt = parseIpv4ToInt(cleanIp);
    if (ipInt === null) return true;
    return (
      inIpv4Cidr(ipInt, '0.0.0.0', 8) || // Current network / unspecified
      inIpv4Cidr(ipInt, '10.0.0.0', 8) || // RFC1918
      inIpv4Cidr(ipInt, '100.64.0.0', 10) || // CGNAT + Aliyun metadata 100.100.100.200
      inIpv4Cidr(ipInt, '127.0.0.0', 8) || // Loopback
      inIpv4Cidr(ipInt, '169.254.0.0', 16) || // Link-local / AWS & GCP metadata
      inIpv4Cidr(ipInt, '172.16.0.0', 12) || // RFC1918
      inIpv4Cidr(ipInt, '192.0.0.0', 24) || // IETF protocol assignments
      inIpv4Cidr(ipInt, '192.0.2.0', 24) || // TEST-NET-1
      inIpv4Cidr(ipInt, '192.168.0.0', 16) || // RFC1918
      inIpv4Cidr(ipInt, '198.18.0.0', 15) || // Benchmarking
      inIpv4Cidr(ipInt, '224.0.0.0', 4) || // Multicast
      inIpv4Cidr(ipInt, '240.0.0.0', 4) // Reserved / broadcast
    );
  }

  if (ipVersion === 6) {
    if (cleanIp === '::' || cleanIp === '::1') return true;
    // IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
    if (cleanIp.startsWith('::ffff:')) {
      const tail = cleanIp.slice(7);
      if (isIP(tail) === 4) {
        return isPrivateOrReservedIp(tail);
      }
      const hexMatch = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
      if (hexMatch) {
        const hi = parseInt(hexMatch[1]!, 16);
        const lo = parseInt(hexMatch[2]!, 16);
        const mappedV4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateOrReservedIp(mappedV4);
      }
      return true;
    }
    // Unique local (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
    const firstHextet = parseInt(cleanIp.split(':')[0] || '0', 16);
    if (Number.isNaN(firstHextet)) return true;
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10
    if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8
    return false;
  }

  return true;
}

export function isBlockedHostnameString(rawHostname: string): boolean {
  const hostname = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!hostname) return true;
  if (BLOCKED_HOSTNAMES.has(hostname)) return true;
  if (hostname.endsWith('.localhost') || hostname.endsWith('.internal') || hostname.endsWith('.local')) {
    return true;
  }
  if (isIP(hostname) !== 0) {
    return isPrivateOrReservedIp(hostname);
  }
  return false;
}

export interface AssertSafeUrlOptions {
  allowLoopbackForTest?: boolean;
  resolveDns?: boolean;
}

/**
 * Validates that a URL uses http/https, targets a public host, and (when DNS lookup is enabled)
 * that every resolved DNS address is outside private/loopback/metadata IP ranges.
 */
export async function assertSafeOutboundUrl(
  rawUrl: string,
  options: AssertSafeUrlOptions = {},
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SsrfBlockedError('URL 格式非法');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SsrfBlockedError(`不支持的外链协议: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password) {
    throw new SsrfBlockedError('禁止在目标 URL 中内嵌凭据');
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!options.allowLoopbackForTest && isBlockedHostnameString(host)) {
    throw new SsrfBlockedError(`安全策略已拦截受保护主机或私网地址: ${host}`);
  }

  if (options.resolveDns !== false && !options.allowLoopbackForTest && isIP(host) === 0) {
    let records: Array<{ address: string }>;
    try {
      records = await lookup(host, { all: true });
    } catch {
      throw new Error(`DNS 解析失败: ${host}`);
    }
    if (!records || records.length === 0) {
      throw new Error(`DNS 未返回有效地址: ${host}`);
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new SsrfBlockedError(`域名 ${host} 解析到受保护私网地址 (${rec.address})，已拦截`);
      }
    }
  }

  return parsed;
}

export class SsrfBlockedError extends Error {
  readonly code = 'SSRF_BLOCKED';
  constructor(message: string) {
    super(message);
    this.name = 'SsrfBlockedError';
  }
}

export interface SafeFetchOptions extends Omit<RequestInit, 'redirect'> {
  timeoutMs?: number;
  maxRedirects?: number;
  maxResponseBytes?: number;
  allowLoopbackForTest?: boolean;
  resolveDns?: boolean;
}

/**
 * SSRF-hardened outbound HTTP fetch wrapper:
 * - Validates initial URL and every 3xx redirect target against private/metadata IP ranges
 * - Enforces request timeout via AbortController
 * - Optionally caps response body bytes
 */
export async function safeFetch(rawUrl: string, options: SafeFetchOptions = {}): Promise<Response> {
  const {
    timeoutMs = 8000,
    maxRedirects = 3,
    allowLoopbackForTest = false,
    resolveDns = true,
    signal: externalSignal,
    ...fetchInit
  } = options;

  let currentUrl = rawUrl;
  let method = (fetchInit.method || 'GET').toUpperCase();
  let body = fetchInit.body;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const validated = await assertSafeOutboundUrl(currentUrl, {
      allowLoopbackForTest,
      resolveDns,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    let res: Response;
    try {
      res = await fetch(validated.toString(), {
        ...fetchInit,
        method,
        body,
        redirect: 'manual',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        return res;
      }
      if (hop === maxRedirects) {
        throw new SsrfBlockedError(`重定向次数超过上限 (${maxRedirects})`);
      }
      currentUrl = new URL(location, validated).toString();
      if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST')) {
        method = 'GET';
        body = undefined;
      }
      continue;
    }

    return res;
  }

  throw new SsrfBlockedError('重定向链路异常终止');
}

/**
 * Reads a Response body as text while enforcing a strict byte ceiling to prevent OOM.
 */
export async function readResponseTextBounded(res: Response, maxBytes = 2 * 1024 * 1024): Promise<string> {
  const contentLength = Number(res.headers.get('content-length') || 0);
  if (contentLength > maxBytes) {
    throw new Error(`上游响应体超过上限 (${Math.round(maxBytes / 1024)}KB)`);
  }
  if (!res.body) {
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new Error(`上游响应体超过上限 (${Math.round(maxBytes / 1024)}KB)`);
    }
    return text;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(`上游响应体超过上限 (${Math.round(maxBytes / 1024)}KB)`);
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks).toString('utf8');
}
