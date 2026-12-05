import { simulate } from './engine.js';
import { createRNG, type RNG } from './rng.js';
import { sampleDistribution } from './distribution.js';
import { compileExpression } from './math.js';
import type { SysDynConfig, SimulationPoint } from './types.js';
import type {
  SysDynPlan,
  PlanDef,
  PlanOutput,
  PlanThreshold,
  ReduceOp,
  OutputAt,
  InputKind,
} from './plan.js';
import { DEFAULT_RUNS, DEFAULT_SEED } from './plan.js';

export type ModelResolver = (id: string) => SysDynConfig | undefined;

export interface MonteCarloOptions {
  runs?: number;
  seed?: number;
  integrator?: 'euler' | 'rk4';
}

export interface MonteCarloResult {
  planId: string;
  seed: number;
  runs: number;
  /** Names of sampled input variables (deduplicated, in declaration order). */
  inputs: string[];
  /** Output ids (declaration order). */
  outputs: string[];
  /** Threshold ids (declaration order). */
  thresholds: string[];
  /** input variable -> sampled value per run. */
  samples: Record<string, number[]>;
  /** output id -> computed value per run. */
  results: Record<string, number[]>;
  /** threshold id -> pass/fail per run. */
  passes: Record<string, boolean[]>;
  /** threshold id -> pass rate (0..1). */
  summary: Record<string, number>;
}

/** Deep-clone a config so per-run overrides never mutate the shared base. */
function cloneConfig(config: SysDynConfig): SysDynConfig {
  return JSON.parse(JSON.stringify(config));
}

/** Resolve the base model: inline object or a library id via `resolveModel`. */
function resolveBase(plan: PlanDef, resolveModel?: ModelResolver): SysDynConfig {
  if (typeof plan.model !== 'string') return plan.model;
  if (!resolveModel) {
    throw new Error(
      `Plan references model "${plan.model}" but no model resolver was provided (inline the model or pass a resolver).`,
    );
  }
  const resolved = resolveModel(plan.model);
  if (!resolved) throw new Error(`Model "${plan.model}" not found.`);
  return resolved;
}

function applyInput(config: SysDynConfig, variable: string, kind: InputKind, value: number): void {
  const model = config.model;
  if (kind === 'initial') {
    const stock = (model.stocks ?? []).find(s => s.name === variable);
    if (!stock) throw new Error(`Input variable "${variable}" (initial) does not name a known stock.`);
    stock.initial = value;
    return;
  }
  const param = (model.parameters ?? []).find(p => p.name === variable);
  if (!param) throw new Error(`Input variable "${variable}" (parameter) does not name a known parameter.`);
  param.value = value;
}

/** Nearest series index to a target time (ties resolve to the later index). */
function nearestIndex(series: SimulationPoint[], t: number): number {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < series.length; i++) {
    const d = Math.abs(series[i].t - t);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

function evaluateAt(expr: string, point: SimulationPoint): number {
  const compiled = compileExpression(expr);
  return compiled.evaluate({ ...point.values, t: point.t, time: point.t } as any);
}

function reduceValues(values: number[], reduce: ReduceOp, times: number[]): number {
  switch (reduce) {
    case 'max':
      return values.length ? Math.max(...values) : NaN;
    case 'min':
      return values.length ? Math.min(...values) : NaN;
    case 'mean': {
      if (!values.length) return NaN;
      return values.reduce((a, b) => a + b, 0) / values.length;
    }
    case 'last':
      return values.length ? values[values.length - 1] : NaN;
    case 'first':
      return values.length ? values[0] : NaN;
    case 'integral': {
      if (!values.length) return NaN;
      let sum = 0;
      for (let i = 1; i < values.length; i++) {
        sum += ((values[i - 1] + values[i]) / 2) * (times[i] - times[i - 1]);
      }
      return sum;
    }
    default:
      throw new Error(`unknown reduce op: ${reduce}`);
  }
}

function evaluateOutput(output: PlanOutput, series: SimulationPoint[]): number {
  const at: OutputAt = output.at ?? 'end';
  if (at === 'end') return evaluateAt(output.expr, series[series.length - 1]);
  if (typeof at === 'number') return evaluateAt(output.expr, series[nearestIndex(series, at)]);
  // window
  const eps = 1e-9;
  const window = series.filter(p => p.t >= at.from - eps && p.t <= at.to + eps);
  const values = window.map(p => evaluateAt(output.expr, p));
  const times = window.map(p => p.t);
  return reduceValues(values, at.reduce, times);
}

function evaluateThreshold(threshold: PlanThreshold, outputValues: Record<string, number>): boolean {
  const compiled = compileExpression(threshold.when);
  const v = compiled.evaluate(outputValues as any);
  return v >= 0.5;
}

export function runMonteCarlo(
  plan: SysDynPlan,
  options: MonteCarloOptions = {},
  resolveModel?: ModelResolver,
): MonteCarloResult {
  const def = plan.plan;
  const runs = options.runs ?? def.runs ?? DEFAULT_RUNS;
  const seed = options.seed ?? def.seed ?? DEFAULT_SEED;
  const inputs = def.inputs ?? [];
  const outputs = def.outputs ?? [];
  const thresholds = def.thresholds ?? [];

  const base = resolveBase(def, resolveModel);
  const rng: RNG = createRNG(seed);

  const inputNames = Array.from(new Set(inputs.map(i => i.variable)));
  const outputIds = outputs.map(o => o.id);
  const thresholdIds = thresholds.map(t => t.id);

  const samples: Record<string, number[]> = {};
  for (const name of inputNames) samples[name] = new Array(runs);
  const results: Record<string, number[]> = {};
  for (const id of outputIds) results[id] = new Array(runs);
  const passes: Record<string, boolean[]> = {};
  for (const id of thresholdIds) passes[id] = new Array(runs);

  const inputByVariable = new Map<string, typeof inputs[number]>();
  for (const input of inputs) {
    const key = input.variable;
    if (!inputByVariable.has(key)) inputByVariable.set(key, input);
  }

  for (let i = 0; i < runs; i++) {
    const config = cloneConfig(base);
    if (def.time) config.model.time = { ...def.time };

    for (const name of inputNames) {
      const input = inputByVariable.get(name)!;
      const value = sampleDistribution(input.distribution, rng);
      samples[name][i] = value;
      applyInput(config, name, input.kind ?? 'parameter', value);
    }

    const sim = simulate(config, { integrator: options.integrator ?? 'euler', rng });

    const outputValues: Record<string, number> = {};
    for (const output of outputs) {
      const value = evaluateOutput(output, sim.series);
      results[output.id][i] = value;
      outputValues[output.id] = value;
    }

    for (const threshold of thresholds) {
      passes[threshold.id][i] = evaluateThreshold(threshold, outputValues);
    }
  }

  const summary: Record<string, number> = {};
  for (const id of thresholdIds) {
    const arr = passes[id];
    const count = arr.reduce((a, b) => a + (b ? 1 : 0), 0);
    summary[id] = runs ? count / runs : 0;
  }

  return {
    planId: def.id ?? def.title ?? 'plan',
    seed,
    runs,
    inputs: inputNames,
    outputs: outputIds,
    thresholds: thresholdIds,
    samples,
    results,
    passes,
    summary,
  };
}
