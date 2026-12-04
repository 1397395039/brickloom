import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, extname, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { getMimeType } from './deploy/mime.js';
import { flushPendingVisits } from './deploy/store.js';
import { getGatewayStatus } from './llm/gateway.js';
import { agentRoutes } from './routes/agent.js';
import { customBrickCodeRoutes } from './routes/custom-bricks-code.js';
import { deployApiRoutes, publicSiteRoutes } from './routes/deploy.js';
import { exportRoutes } from './routes/export.js';
import { googleApiRoutes } from './routes/google-api.js';
import { leadsRoutes } from './routes/leads.js';
import { marketplaceRoutes } from './routes/marketplace.js';
import { npmPoolRoutes } from './routes/npm-pool.js';
import {
  adminAuthMiddleware,
  createBodySizeLimitMiddleware,
  createRateLimitMiddleware,
  isOriginAllowed,
} from './security/middleware.js';
import { getStorageAdapter, getStorageTelemetry } from './store/storage-adapter.js';

const currentDir = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(currentDir, '../.env') });

export function createAgentApp() {
  const app = new Hono();

  app.use(
    '/api/*',
    cors({
      origin: (origin) => isOriginAllowed(origin),
      allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization', 'X-Brick-Token', 'X-Brick-Tenant'],
    }),
  );

  // Enforce optional BRICK_ADMIN_TOKEN auth on protected /api/* routes
  app.use('/api/*', adminAuthMiddleware());

  // Enforce tiered request payload size limits (streaming + Content-Length)
  app.use('/api/deploy/*', createBodySizeLimitMiddleware(25 * 1024 * 1024));
  app.use('/api/export/*', createBodySizeLimitMiddleware(25 * 1024 * 1024));
  app.use('/api/agent/*', createBodySizeLimitMiddleware(15 * 1024 * 1024));
  app.use('/api/custom-bricks/*', createBodySizeLimitMiddleware(5 * 1024 * 1024));
  app.use('/api/npm-pool/*', createBodySizeLimitMiddleware(2 * 1024 * 1024));
  app.use('/api/proxy/*', createBodySizeLimitMiddleware(2 * 1024 * 1024));
  app.use('/api/marketplace/*', createBodySizeLimitMiddleware(5 * 1024 * 1024));
  app.use('/api/leads/*', createBodySizeLimitMiddleware(64 * 1024));

  // Enforce tiered per-IP rate limits (bypassed only when BRICK_DISABLE_RATE_LIMIT=1)
  if (process.env.BRICK_DISABLE_RATE_LIMIT !== '1') {
    app.use('/api/agent/*', createRateLimitMiddleware({ windowMs: 60_000, maxRequests: 30, keyPrefix: 'agent' }));
    app.use(
      '/api/custom-bricks/generate',
      createRateLimitMiddleware({ windowMs: 60_000, maxRequests: 20, keyPrefix: 'brick-gen' }),
    );
    app.use(
      '/api/custom-bricks/compile',
      createRateLimitMiddleware({ windowMs: 60_000, maxRequests: 40, keyPrefix: 'brick-compile' }),
    );
    app.use(
      '/api/custom-bricks/code',
      createRateLimitMiddleware({ windowMs: 60_000, maxRequests: 20, keyPrefix: 'brick-code' }),
    );
    app.use(
      '/api/npm-pool/install',
      createRateLimitMiddleware({ windowMs: 60_000, maxRequests: 12, keyPrefix: 'npm-install' }),
    );
    app.use(
      '/api/proxy/*',
      createRateLimitMiddleware({ windowMs: 60_000, maxRequests: 90, keyPrefix: 'proxy' }),
    );
    app.use(
      '/api/deploy/preflight',
      createRateLimitMiddleware({ windowMs: 60_000, maxRequests: 40, keyPrefix: 'preflight' }),
    );
    app.use(
      '/api/deploy/publish',
      createRateLimitMiddleware({ windowMs: 60_000, maxRequests: 30, keyPrefix: 'deploy' }),
    );
    app.use(
      '/api/export/*',
      createRateLimitMiddleware({ windowMs: 60_000, maxRequests: 25, keyPrefix: 'export' }),
    );
    app.use(
      '/api/leads/submit',
      createRateLimitMiddleware({ windowMs: 60_000, maxRequests: 30, keyPrefix: 'leads' }),
    );
    app.use(
      '/api/marketplace/*',
      createRateLimitMiddleware({ windowMs: 60_000, maxRequests: 40, keyPrefix: 'marketplace' }),
    );
  }

  app.route('/api', agentRoutes);
  app.route('/api', customBrickCodeRoutes);
  app.route('/api', npmPoolRoutes);
  app.route('/api', deployApiRoutes);
  app.route('/api', exportRoutes);
  app.route('/api', googleApiRoutes);
  app.route('/api', leadsRoutes);
  app.route('/api', marketplaceRoutes);
  app.route('/', publicSiteRoutes);

  const studioDistDir = resolve(currentDir, '../../studio/dist');
  const serveBundledStudio =
    process.env.BRICK_SERVE_STUDIO === '1' && existsSync(resolve(studioDistDir, 'index.html'));

  if (serveBundledStudio) {
    app.get('*', async (c) => {
      const reqPath = new URL(c.req.url).pathname;
      const cleanRel = (reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '')) || 'index.html';
      const norm = normalize(cleanRel);
      if (!norm.startsWith('..') && !norm.includes('../') && !norm.includes('..\\')) {
        const candidate = resolve(studioDistDir, norm);
        if (candidate === studioDistDir || candidate.startsWith(studioDistDir + sep)) {
          try {
            const buf = await readFile(candidate);
            const ext = extname(candidate).toLowerCase();
            c.header('Content-Type', getMimeType(candidate));
            c.header(
              'Cache-Control',
              ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
            );
            return c.body(buf);
          } catch {
            // Fall through to SPA index.html for non-asset routes
          }
        }
      }
      const html = await readFile(resolve(studioDistDir, 'index.html'), 'utf8');
      return c.html(html);
    });
  } else {
    app.get('/', (c) => {
      return c.json({
        service: 'brick-agent-server',
        status: 'running',
        authEnabled: Boolean(process.env.BRICK_ADMIN_TOKEN?.trim()),
        gateway: getGatewayStatus(),
        storage: getStorageTelemetry(),
      });
    });
  }

  return app;
}

export const app = createAgentApp();

const isMainEntry =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

function handleGracefulShutdown() {
  void Promise.allSettled([flushPendingVisits(), getStorageAdapter().close()]).finally(() => {
    process.exit(0);
  });
}

if (isMainEntry) {
  const port = Number(process.env.PORT || 8787);

  process.on('SIGINT', handleGracefulShutdown);
  process.on('SIGTERM', handleGracefulShutdown);

  serve({ fetch: app.fetch, port }, (info) => {
    const gw = getGatewayStatus();
    const authMode = process.env.BRICK_ADMIN_TOKEN?.trim() ? 'token-protected' : 'local-open';
    console.log(
      `[brick-agent-server] Listening on http://localhost:${info.port} (provider=${gw.activeProvider}, model=${gw.defaultModel}, auth=${authMode})`,
    );
  });
}
