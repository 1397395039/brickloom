#!/usr/bin/env node
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createBrickMcpServer } from './server.js';

// Guard stdio JSON-RPC stream against accidental stdout writes from transitive dependencies
const redirectToStderr = (...args: unknown[]) => {
  console.error(...args);
};
console.log = redirectToStderr;
console.info = redirectToStderr;
console.debug = redirectToStderr;

const currentDir = dirname(fileURLToPath(import.meta.url));
const DEFAULT_WORKSPACE_ROOT = resolve(currentDir, '../../..');

async function main() {
  const server = createBrickMcpServer(DEFAULT_WORKSPACE_ROOT);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[brick-mcp-server] Fatal error:', err);
  process.exit(1);
});
