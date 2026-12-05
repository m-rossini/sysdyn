import yaml from 'js-yaml';
import { z } from 'zod';
import type { SysDynConfig } from './types.js';
import type { Distribution } from './distribution.js';
import { configSchema } from './io.js';

/**
 * A "plan" is the file-level unit of a Monte Carlo experiment: it points at
 * (or inlines) a model, declares which variables are uncertain and how they
 * are distributed, which scalar outputs to record per run, and which
 * boolean thresholds to test against those outputs.
 *
 * Plans are authored as YAML/JSON and are the thing you "feed different
 * data, thresholds, variables and equations" into and re-run.
 */

export type InputKind = 'parameter' | 'initial';

export interface PlanInput {
  /** Name of the parameter (or, with `kind: initial`, a stock) to sample. */
  variable: string;
  /** Defaults to `parameter`. `initial` overrides a stock's initial value. */
  kind?: InputKind;
  distribution: Distribution;
}

export type ReduceOp = 'max' | 'min' | 'mean' | 'last' | 'first' | 'integral';

export interface PlanOutputWindow {
  from: number;
  to: number;
  reduce: ReduceOp;
}

export type OutputAt = number | 'end' | PlanOutputWindow;

export interface PlanOutput {
  id: string;
  /** Expression over model variables, evaluated per the `at` spec. */
  expr: string;
  /** When to read the value. Defaults to `end` (the final time step). */
  at?: OutputAt;
}

export interface PlanThreshold {
  id: string;
  /** Boolean expression over the plan's output ids, e.g. `final_delivered >= 100`. */
  when: string;
}

export interface PlanDef {
  id?: string;
  title?: string;
  description?: string;
  /** A library model id (resolved by the caller), or an inline model config. */
  model: string | SysDynConfig;
  /** Number of Monte Carlo runs. Defaults to 100. */
  runs?: number;
  /** Seed for reproducibility. Defaults to 0. */
  seed?: number;
  /** Optional time override applied to the model before each run. */
  time?: SysDynConfig['model']['time'];
  inputs?: PlanInput[];
  outputs?: PlanOutput[];
  thresholds?: PlanThreshold[];
}

export interface SysDynPlan {
  version?: string;
  plan: PlanDef;
}

// --- zod schemas -----------------------------------------------------------

const fixedDist = z.object({ type: z.literal('fixed'), value: z.number() });
const uniformDist = z.object({ type: z.literal('uniform'), min: z.number(), max: z.number() });
const normalDist = z.object({
  type: z.literal('normal'),
  mean: z.number(),
  std: z.number(),
  min: z.number().optional(),
  max: z.number().optional(),
});
const triangularDist = z.object({
  type: z.literal('triangular'),
  min: z.number(),
  mode: z.number(),
  max: z.number(),
});
const lognormalDist = z.object({
  type: z.literal('lognormal'),
  mu: z.number().optional(),
  sigma: z.number().optional(),
  mean: z.number().optional(),
  std: z.number().optional(),
});
const choiceDist = z.object({
  type: z.literal('choice'),
  values: z.array(z.number()),
  weights: z.array(z.number()).optional(),
});

const distributionSchema = z.discriminatedUnion('type', [
  fixedDist,
  uniformDist,
  normalDist,
  triangularDist,
  lognormalDist,
  choiceDist,
]);

const inputSchema = z.object({
  variable: z.string().min(1),
  kind: z.enum(['parameter', 'initial']).optional(),
  distribution: distributionSchema,
});

const windowSchema = z.object({
  from: z.number(),
  to: z.number(),
  reduce: z.enum(['max', 'min', 'mean', 'last', 'first', 'integral']),
});

const outputAtSchema: z.ZodType<OutputAt> = z.union([
  z.number(),
  z.literal('end'),
  windowSchema,
]);

const outputSchema = z.object({
  id: z.string().min(1),
  expr: z.string().min(1),
  at: outputAtSchema.optional(),
});

const thresholdSchema = z.object({
  id: z.string().min(1),
  when: z.string().min(1),
});

const timeSchema = configSchema.shape.model.shape.time;

const planDefSchema = z.object({
  id: z.string().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  model: z.union([z.string().min(1), configSchema]),
  runs: z.number().int().positive().optional(),
  seed: z.number().int().optional(),
  time: timeSchema.optional(),
  inputs: z.array(inputSchema).optional(),
  outputs: z.array(outputSchema).optional(),
  thresholds: z.array(thresholdSchema).optional(),
});

export const planSchema = z.object({
  version: z.string().optional(),
  plan: planDefSchema,
});

// --- parse / serialize ------------------------------------------------------

export function parsePlan(input: unknown): SysDynPlan {
  return planSchema.parse(input) as SysDynPlan;
}

export function parsePlanJSON(text: string): SysDynPlan {
  return parsePlan(JSON.parse(text));
}

export function parsePlanYAML(text: string): SysDynPlan {
  return parsePlan(yaml.load(text));
}

export function toPlanJSON(plan: SysDynPlan, pretty = true): string {
  return JSON.stringify(plan, null, pretty ? 2 : 0);
}

export function toPlanYAML(plan: SysDynPlan): string {
  return yaml.dump(plan, { noRefs: true, lineWidth: 120 });
}

export function loadPlanFromText(text: string, format?: 'json' | 'yaml'): SysDynPlan {
  const fmt = format ?? (text.trim().startsWith('{') ? 'json' : 'yaml');
  return fmt === 'json' ? parsePlanJSON(text) : parsePlanYAML(text);
}

export const DEFAULT_RUNS = 100;
export const DEFAULT_SEED = 0;
