import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { agentRoutes } from './routes/agent.js';
import { customBrickCodeRoutes } from './routes/custom-bricks-code.js';
import { deployApiRoutes, publicSiteRoutes } from './routes/deploy.js';
import { googleApiRoutes } from './routes/google-api.js';
import { getGatewayStatus } from './llm/gateway.js';

const currentDir = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(currentDir, '../.env') });

const app = new Hono();

app.use(
  '/api/*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  }),
);

app.route('/api', agentRoutes);
app.route('/api', customBrickCodeRoutes);
app.route('/api', deployApiRoutes);
app.route('/api', googleApiRoutes);
app.route('/', publicSiteRoutes);

app.get('/', (c) => {
  return c.json({
    service: 'brick-agent-server',
    status: 'running',
    gateway: getGatewayStatus(),
  });
});

const port = Number(process.env.PORT || 8787);

serve({ fetch: app.fetch, port }, (info) => {
  const gw = getGatewayStatus();
  console.log(
    `[brick-agent-server] Listening on http://localhost:${info.port} (provider=${gw.activeProvider}, model=${gw.defaultModel})`,
  );
});
