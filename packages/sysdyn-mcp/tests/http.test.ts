import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHttpServer } from '../src/main.js';
import { FileModelStore } from '../src/store.js';

describe('sysdyn mcp http transport', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'sysdyn-mcp-http-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('serves a full client session (initialize, initialized, tools/list)', async () => {
    const http = createHttpServer(new FileModelStore(dir));
    await new Promise<void>(resolve => http.listen(0, '127.0.0.1', resolve));
    const { port } = http.address() as AddressInfo;

    const client = new Client({ name: 'test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/`)));
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(10);
    const result = await client.callTool({ name: 'list_concepts', arguments: {} });
    expect(result.isError).toBeFalsy();

    await client.close();
    await new Promise(resolve => http.close(resolve));

    // /healthz stays a plain probe.
    const probe = createHttpServer(new FileModelStore(dir));
    await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve));
    const probePort = (probe.address() as AddressInfo).port;
    const response = await fetch(`http://127.0.0.1:${probePort}/healthz`);
    expect(await response.text()).toBe('ok\n');
    await new Promise(resolve => probe.close(resolve));
  });
});
