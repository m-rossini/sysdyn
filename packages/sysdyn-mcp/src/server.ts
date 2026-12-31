import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { ModelStore } from './store.js';
import * as svc from './service.js';

/** MCP tool wiring: each tool delegates to one service operation. */

export const SERVER_INFO = { name: 'sysdyn', version: '0.1.0' };

interface ToolResult {
  [x: string]: unknown;
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

function ok(value: unknown): ToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
}

function fail(error: unknown): ToolResult {
  const message = error instanceof Error ? error.message : String(error);
  return { content: [{ type: 'text', text: `Error: ${message}` }], isError: true };
}

function tool<A>(fn: (args: A) => unknown) {
  return async (args: A): Promise<ToolResult> => {
    try {
      return ok(await fn(args));
    } catch (error) {
      return fail(error);
    }
  };
}

const YAML = z.string().describe('SysDyn model YAML (version + model: time, parameters, stocks, flows, auxiliaries)');
const ID = z.string().describe('Model id (file name without extension, e.g. "hp-teams")');

export function buildServer(store: ModelStore): McpServer {
  const server = new McpServer(SERVER_INFO);

  server.registerTool('list_models', {
    title: 'List models',
    description: 'List the models in the library with their id, title and description.',
  }, tool(() => svc.listModels(store)));

  server.registerTool('get_model', {
    title: 'Get model',
    description: 'Get one model by id, including its YAML source.',
    inputSchema: { id: ID },
  }, tool(({ id }: { id: string }) => svc.getModel(store, id)));

  server.registerTool('create_model', {
    title: 'Create model',
    description: 'Validate and add a new model to the library. Fails if the id already exists.',
    inputSchema: {
      yaml: YAML,
      id: ID.optional().describe('Model id; defaults to model.id from the YAML'),
    },
  }, tool(({ yaml, id }: { yaml: string; id?: string }) => svc.createModel(store, yaml, id)));

  server.registerTool('update_model', {
    title: 'Update model',
    description: 'Replace the YAML of an existing model. Validates before saving.',
    inputSchema: { id: ID, yaml: YAML },
  }, tool(({ id, yaml }: { id: string; yaml: string }) => svc.updateModel(store, id, yaml)));

  server.registerTool('delete_model', {
    title: 'Delete model',
    description: 'Remove a model from the library.',
    inputSchema: { id: ID },
  }, tool(({ id }: { id: string }) => svc.deleteModel(store, id)));

  server.registerTool('duplicate_model', {
    title: 'Duplicate model',
    description: 'Copy an existing model to a new id.',
    inputSchema: { id: ID, new_id: z.string().describe('Id for the copy') },
  }, tool(({ id, new_id }: { id: string; new_id: string }) => svc.duplicateModel(store, id, new_id)));

  server.registerTool('validate_model', {
    title: 'Validate model',
    description: 'Parse a model YAML and report validation errors and warnings without saving it.',
    inputSchema: { yaml: YAML },
  }, tool(({ yaml }: { yaml: string }) => svc.validateModelText(yaml)));

  server.registerTool('simulate_model', {
    title: 'Simulate model',
    description: 'Run a model once (by id or inline YAML) and return the final values; set include_series for the full time series.',
    inputSchema: {
      id: ID.optional(),
      yaml: YAML.optional(),
      integrator: z.enum(['euler', 'rk4']).optional().describe('Integration method (default euler)'),
      include_series: z.boolean().optional().describe('Include every time step in the result'),
    },
  }, tool((args: { id?: string; yaml?: string; integrator?: 'euler' | 'rk4'; include_series?: boolean }) =>
    svc.simulateModel(store, { id: args.id, yaml: args.yaml, integrator: args.integrator, includeSeries: args.include_series })));

  server.registerTool('run_plan', {
    title: 'Run Monte Carlo plan',
    description: 'Run a Monte Carlo plan (inline YAML or a file path) and return pass rates and output means; set include_outcome for the full columnar outcome.',
    inputSchema: {
      plan_yaml: z.string().optional().describe('Plan YAML'),
      plan_path: z.string().optional().describe('Path to a plan file (used when plan_yaml is absent)'),
      runs: z.number().int().positive().optional().describe('Override the plan runs'),
      seed: z.number().int().optional().describe('Override the plan seed'),
      include_outcome: z.boolean().optional().describe('Include the full columnar outcome'),
    },
  }, tool((args: { plan_yaml?: string; plan_path?: string; runs?: number; seed?: number; include_outcome?: boolean }) =>
    svc.runPlan(store, { planYaml: args.plan_yaml, planPath: args.plan_path, runs: args.runs, seed: args.seed, includeOutcome: args.include_outcome })));

  server.registerTool('list_concepts', {
    title: 'List concepts',
    description: 'List the built-in system-dynamics concept help (stock, flow, delay, ...).',
  }, tool(() => svc.listConcepts()));

  return server;
}
