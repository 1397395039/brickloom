import type { Context, MiddlewareHandler } from 'hono';

const DEFAULT_CORS_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:8787',
  'http://127.0.0.1:8787',
];

export function resolveAllowedCorsOrigins(): string[] {
  const raw = process.env.BRICK_CORS_ORIGINS?.trim();
  if (!raw) return DEFAULT_CORS_ORIGINS;
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isOriginAllowed(origin: string | undefined): string {
  if (!origin) return '';
  const allowed = resolveAllowedCorsOrigins();
  if (allowed.includes('*')) return origin;
  if (allowed.includes(origin)) return origin;
  // Allow same LAN dev origins only if explicitly configured
  return '';
}

function getClientIp(c: Context): string {
  const xff = c.req.header('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = c.req.header('x-real-ip')?.trim();
  if (realIp) return realIp;
  return '127.0.0.1';
}

const PUBLIC_API_PREFIXES = [
  '/api/health',
  '/api/sandbox/runtime/',
  '/api/mock/',
  '/api/leads/submit',
];

function isPublicApiRequest(method: string, path: string): boolean {
  if (method === 'OPTIONS') return true;
  if (PUBLIC_API_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix))) {
    return true;
  }
  // Allow C-end published sites to load compiled custom brick bundle & CSS
  if (
    method === 'GET' &&
    /^\/api\/custom-bricks\/code\/[^/]+\/versions\/[^/]+\/(bundle\.js|style\.css)$/.test(path)
  ) {
    return true;
  }
  return false;
}

/**
 * Optional Bearer / X-Brick-Token authentication middleware:
 * - When `BRICK_ADMIN_TOKEN` is configured, protects all non-public `/api/*` routes.
 * - When unset (default local dev), permits local requests cleanly without breaking zero-config DX.
 */
export function adminAuthMiddleware(): MiddlewareHandler {
  return async (c, next) => {
    const expectedToken = process.env.BRICK_ADMIN_TOKEN?.trim();
    if (!expectedToken) {
      return await next();
    }
    if (isPublicApiRequest(c.req.method, c.req.path)) {
      return await next();
    }
    const authHeader = c.req.header('authorization')?.trim() || '';
    const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
    const customHeader = c.req.header('x-brick-token')?.trim() || '';
    const provided = bearer || customHeader;

    if (!provided || provided !== expectedToken) {
      return c.json(
        {
          error: '未授权访问：请提供有效的 Authorization: Bearer <BRICK_ADMIN_TOKEN> 或 X-Brick-Token',
          code: 'UNAUTHORIZED',
        },
        401,
      );
    }
    return await next();
  };
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}

/**
 * Lightweight in-memory fixed-window rate limiter keyed by client IP and route bucket.
 */
export function createRateLimitMiddleware(config: RateLimitConfig): MiddlewareHandler {
  const buckets = new Map<string, RateBucket>();

  return async (c, next) => {
    if (c.req.method === 'OPTIONS') return await next();
    const ip = getClientIp(c);
    const key = `${config.keyPrefix}:${ip}`;
    const now = Date.now();

    if (buckets.size > 2000) {
      for (const [k, b] of buckets.entries()) {
        if (b.resetAt <= now) buckets.delete(k);
      }
    }

    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + config.windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, config.maxRequests - bucket.count);
    c.header('X-RateLimit-Limit', String(config.maxRequests));
    c.header('X-RateLimit-Remaining', String(remaining));
    c.header('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > config.maxRequests) {
      return c.json(
        {
          error: '请求过于频繁，请稍后再试',
          code: 'RATE_LIMITED',
          retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
        },
        429,
      );
    }

    return await next();
  };
}

/**
 * Enforces Content-Length ceiling before downstream JSON parsing to prevent memory exhaustion.
 */
export function createBodySizeLimitMiddleware(maxBytes: number): MiddlewareHandler {
  return async (c, next) => {
    if (c.req.method === 'GET' || c.req.method === 'HEAD' || c.req.method === 'OPTIONS') {
      return await next();
    }
    const contentLength = Number(c.req.header('content-length') || 0);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return c.json(
        {
          error: `请求体过大，最大允许 ${(maxBytes / (1024 * 1024)).toFixed(1)} MB`,
          code: 'PAYLOAD_TOO_LARGE',
        },
        413,
      );
    }
    return await next();
  };
}
