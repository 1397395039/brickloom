#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createBrickMcpServer } from './server.js';

async function main() {
  const server = createBrickMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[brick-mcp-server] Fatal error:', err);
  process.exit(1);
});
