#!/usr/bin/env node
import { createServer } from 'node:http';
import { join } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { FileModelStore } from './store.js';
import { buildServer } from './server.js';

/**
 * Entry point. Stdio by default (agents spawn it); `--http [port]` serves the
 * same tools over Streamable HTTP for container/k8s deployments.
 */
async function main(): Promise<void> {
  const modelsDir = process.env.SYSDYN_MODELS_DIR ?? join(process.cwd(), 'models');
  const store = new FileModelStore(modelsDir);
  const server = buildServer(store);

  const httpIndex = process.argv.indexOf('--http');
  if (httpIndex !== -1) {
    const port = Number(process.argv[httpIndex + 1] ?? process.env.PORT ?? 8765);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await server.connect(transport);
    const http = createServer((req, res) => {
      if (req.url === '/healthz') {
        res.writeHead(200, { 'content-type': 'text/plain' });
        res.end('ok\n');
        return;
      }
      transport.handleRequest(req, res).catch(err => {
        if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' });
        res.end(String(err));
      });
    });
    http.listen(port, '0.0.0.0', () => {
      console.error(`sysdyn-mcp listening on http://0.0.0.0:${port} (models: ${modelsDir})`);
    });
    return;
  }

  await server.connect(new StdioServerTransport());
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
