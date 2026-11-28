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
 * Expands any valid IPv6 string (compressed `::`, expanded `0:0:0:0:0:0:0:1`, or trailing IPv4 `::ffff:127.0.0.1`)
 * into a canonical 16-byte Uint8Array for exact prefix/range checks.
 */
function parseIpv6ToBytes(ip: string): Uint8Array | null {
  let working = ip;
  const lastColon = working.lastIndexOf(':');
  if (lastColon >= 0 && working.includes('.')) {
    const v4Part = working.slice(lastColon + 1);
    const v4Int = parseIpv4ToInt(v4Part);
    if (v4Int === null) return null;
    const hiHex = ((v4Int >>> 16) & 0xffff).toString(16);
    const loHex = (v4Int & 0xffff).toString(16);
    working = `${working.slice(0, lastColon)}:${hiHex}:${loHex}`;
  }

  const dblParts = working.split('::');
  if (dblParts.length > 2) return null;

  let hextets: string[] = [];
  if (dblParts.length === 2) {
    const left = dblParts[0] ? dblParts[0].split(':') : [];
    const right = dblParts[1] ? dblParts[1].split(':') : [];
    const fillCount = 8 - (left.length + right.length);
    if (fillCount < 1) return null;
    hextets = [...left, ...Array.from({ length: fillCount }, () => '0'), ...right];
  } else {
    hextets = working.split(':');
  }

  if (hextets.length !== 8) return null;
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 8; i++) {
    const h = hextets[i]!;
    if (!/^[0-9a-f]{1,4}$/i.test(h)) return null;
    const val = Number.parseInt(h, 16);
    bytes[i * 2] = (val >> 8) & 0xff;
    bytes[i * 2 + 1] = val & 0xff;
  }
  return bytes;
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback, link-local,
 * carrier-grade NAT (including Aliyun metadata 100.100.100.200), NAT64, 6to4, Teredo, multicast, or unspecified range.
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
    const b = parseIpv6ToBytes(cleanIp);
    if (!b) return true;

    // ::/128 (unspecified) or ::1/128 (loopback)
    const first15Zero = b.slice(0, 15).every((v) => v === 0);
    if (first15Zero && (b[15] === 0 || b[15] === 1)) return true;

    // Deprecated IPv4-compatible IPv6 (`::w.x.y.z`, first 12 bytes zero)
    const first12Zero = b.slice(0, 12).every((v) => v === 0);
    if (first12Zero) {
      const embeddedV4 = `${b[12]}.${b[13]}.${b[14]}.${b[15]}`;
      return isPrivateOrReservedIp(embeddedV4);
    }

    // IPv4-mapped IPv6 (`::ffff:0:0/96`, first 10 bytes zero, bytes 10..11 = 0xff)
    const first10Zero = b.slice(0, 10).every((v) => v === 0);
    if (first10Zero && b[10] === 0xff && b[11] === 0xff) {
      const mappedV4 = `${b[12]}.${b[13]}.${b[14]}.${b[15]}`;
      return isPrivateOrReservedIp(mappedV4);
    }

    // NAT64 well-known prefix `64:ff9b::/96` & `64:ff9b:1::/48`
    if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b) {
      return true;
    }

    // Discard-Only `100::/64`
    if (b[0] === 0x01 && b[1] === 0x00 && b.slice(2, 8).every((v) => v === 0)) {
      return true;
    }

    // Teredo `2001:0000::/32` & Documentation `2001:db8::/32`
    if (b[0] === 0x20 && b[1] === 0x01) {
      if (b[2] === 0x00 && b[3] === 0x00) return true;
      if (b[2] === 0x0d && b[3] === 0xb8) return true;
    }

    // 6to4 `2002::/16` -> inspect embedded IPv4 in bytes 2..5
    if (b[0] === 0x20 && b[1] === 0x02) {
      const v4 = `${b[2]}.${b[3]}.${b[4]}.${b[5]}`;
      return isPrivateOrReservedIp(v4);
    }

    // Unique local `fc00::/7`, Link-local `fe80::/10`, Multicast `ff00::/8`
    if ((b[0]! & 0xfe) === 0xfc) return true;
    if (b[0] === 0xfe && (b[1]! & 0xc0) === 0x80) return true;
    if (b[0] === 0xff) return true;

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

const SENSITIVE_REDIRECT_HEADERS = ['authorization', 'cookie', 'proxy-authorization', 'x-brick-token'];

function stripSensitiveHeadersForCrossOrigin(headersInit?: HeadersInit): Headers {
  const h = new Headers(headersInit);
  for (const key of SENSITIVE_REDIRECT_HEADERS) {
    h.delete(key);
  }
  return h;
}

/**
 * SSRF-hardened outbound HTTP fetch wrapper:
 * - Validates initial URL and every 3xx redirect target against private/metadata IPv4/IPv6 ranges
 * - Strips sensitive credentials on cross-origin redirects and releases 3xx sockets
 * - Enforces request timeout via AbortController and optional `maxResponseBytes` ceiling
 */
export async function safeFetch(rawUrl: string, options: SafeFetchOptions = {}): Promise<Response> {
  const {
    timeoutMs = 8000,
    maxRedirects = 3,
    maxResponseBytes,
    allowLoopbackForTest = false,
    resolveDns = true,
    signal: externalSignal,
    ...fetchInit
  } = options;

  let currentUrl = rawUrl;
  let method = (fetchInit.method || 'GET').toUpperCase();
  let body = fetchInit.body;
  let currentHeaders: HeadersInit | undefined = fetchInit.headers;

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
        headers: currentHeaders,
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
      await res.body?.cancel().catch(() => {});
      if (!location) {
        return res;
      }
      if (hop === maxRedirects) {
        throw new SsrfBlockedError(`重定向次数超过上限 (${maxRedirects})`);
      }
      const nextUrl = new URL(location, validated);
      if (nextUrl.origin !== validated.origin && currentHeaders) {
        currentHeaders = stripSensitiveHeadersForCrossOrigin(currentHeaders);
      }
      currentUrl = nextUrl.toString();
      if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST')) {
        method = 'GET';
        body = undefined;
      }
      continue;
    }

    if (typeof maxResponseBytes === 'number' && maxResponseBytes > 0) {
      const cl = Number(res.headers.get('content-length') || 0);
      if (cl > maxResponseBytes) {
        await res.body?.cancel().catch(() => {});
        throw new Error(`上游响应体超过上限 (${Math.round(maxResponseBytes / 1024)}KB)`);
      }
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
        await reader.cancel();
        throw new Error(`上游流式响应超过安全上限 (${Math.round(maxBytes / 1024)}KB)`);
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks).toString('utf8');
}
