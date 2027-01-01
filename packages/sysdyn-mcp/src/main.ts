#!/usr/bin/env node
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { FileModelStore, type ModelStore } from './store.js';
import { buildServer } from './server.js';

/**
 * Entry point. Stdio by default (agents spawn it); `--http [port]` serves the
 * same tools over Streamable HTTP for container/k8s deployments.
 */

/** HTTP handler for the MCP endpoint plus a `/healthz` probe. */
export function createHttpServer(store: ModelStore): Server {
  return createServer((req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('ok\n');
      return;
    }
    // Stateless Streamable HTTP: the SDK requires a fresh server and
    // transport per request, closed when the response is done.
    const server = buildServer(store);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    server.connect(transport)
      .then(() => transport.handleRequest(req, res))
      .catch(err => {
        console.error(err);
        if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' });
        res.end(String(err));
      });
  });
}

export async function startHttp(store: ModelStore, port: number): Promise<Server> {
  const http = createHttpServer(store);
  await new Promise<void>(resolve => http.listen(port, '0.0.0.0', resolve));
  return http;
}

async function main(): Promise<void> {
  const modelsDir = process.env.SYSDYN_MODELS_DIR ?? join(process.cwd(), 'models');
  const store = new FileModelStore(modelsDir);

  const httpIndex = process.argv.indexOf('--http');
  if (httpIndex !== -1) {
    const port = Number(process.argv[httpIndex + 1] ?? process.env.PORT ?? 8765);
    await startHttp(store, port);
    console.error(`sysdyn-mcp listening on http://0.0.0.0:${port} (models: ${modelsDir})`);
    return;
  }

  const server = buildServer(store);
  await server.connect(new StdioServerTransport());
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch(err => {
    console.error(err);
    process.exit(1);
  });
}
