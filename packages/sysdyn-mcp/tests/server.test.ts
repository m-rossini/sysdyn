import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildServer } from '../src/server.js';
import { FileModelStore } from '../src/store.js';

const MODEL = `version: "1"
model:
  id: tank
  title: Tank
  time: { start: 0, stop: 4, dt: 1 }
  stocks:
    - { name: tank, initial: 1 }
`;

describe('sysdyn mcp server', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'sysdyn-mcp-server-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('lists the tools and answers a call over the protocol', async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = buildServer(new FileModelStore(dir));
    await server.connect(serverTransport);
    const client = new Client({ name: 'test', version: '0.0.0' });
    await client.connect(clientTransport);

    const { tools } = await client.listTools();
    expect(tools.map(t => t.name)).toEqual(expect.arrayContaining([
      'list_models', 'get_model', 'create_model', 'update_model', 'delete_model',
      'duplicate_model', 'validate_model', 'simulate_model', 'run_plan', 'list_concepts',
    ]));

    const created = await client.callTool({ name: 'create_model', arguments: { yaml: MODEL } });
    expect(created.isError).toBeFalsy();

    const listed = await client.callTool({ name: 'list_models', arguments: {} });
    const text = (listed.content as { type: string; text: string }[])[0].text;
    expect(JSON.parse(text)).toEqual([{ id: 'tank', title: 'Tank' }]);

    const invalid = await client.callTool({ name: 'get_model', arguments: { id: 'nope' } });
    expect(invalid.isError).toBe(true);

    await client.close();
    await server.close();
  });
});
