import { readFileSync } from 'node:fs';
import {
  builtinConcepts,
  loadConfigFromText,
  outcomeToJSON,
  parsePlanYAML,
  runMonteCarlo,
  simulate,
  validateConfig,
  type ModelResolver,
  type SysDynConfig,
  type ValidationIssue,
} from '@sysdyn/core';
import { normalizeId, type ModelStore, type StoredModel } from './store.js';

/** The operations behind the MCP tools, independent of the MCP transport. */

export interface ModelSummary {
  id: string;
  title: string;
  description?: string;
}

function summarize(m: StoredModel): ModelSummary {
  return { id: m.id, title: m.title, description: m.description };
}

function errorsOf(config: SysDynConfig): ValidationIssue[] {
  return validateConfig(config).filter(i => i.level === 'error');
}

function assertValid(config: SysDynConfig): void {
  const errors = errorsOf(config);
  if (errors.length) {
    throw new Error(`invalid model: ${errors.map(e => e.message).join('; ')}`);
  }
}

export function listModels(store: ModelStore): ModelSummary[] {
  return store.list().map(summarize);
}

export function getModel(store: ModelStore, id: string): StoredModel {
  const model = store.get(id);
  if (!model) throw new Error(`model '${id}' not found`);
  return model;
}

export function createModel(store: ModelStore, yaml: string, id?: string): ModelSummary {
  const config = loadConfigFromText(yaml);
  assertValid(config);
  const modelId = normalizeId(id ?? config.model.id ?? '');
  return summarize(store.save(modelId, yaml));
}

export function updateModel(store: ModelStore, id: string, yaml: string): ModelSummary {
  getModel(store, id);
  const config = loadConfigFromText(yaml);
  assertValid(config);
  return summarize(store.save(id, yaml, true));
}

export function deleteModel(store: ModelStore, id: string): { deleted: string } {
  if (!store.remove(id)) throw new Error(`model '${id}' not found`);
  return { deleted: normalizeId(id) };
}

export function duplicateModel(store: ModelStore, id: string, newId: string): ModelSummary {
  const copy = store.duplicate(id, newId);
  if (!copy) throw new Error(`model '${id}' not found`);
  return summarize(copy);
}

export function validateModelText(yaml: string): { valid: boolean; issues: ValidationIssue[] } {
  try {
    const issues = validateConfig(loadConfigFromText(yaml));
    return { valid: !issues.some(i => i.level === 'error'), issues };
  } catch (err) {
    return { valid: false, issues: [{ level: 'error', message: (err as Error).message }] };
  }
}

export function simulateModel(
  store: ModelStore,
  options: { id?: string; yaml?: string; integrator?: 'euler' | 'rk4'; includeSeries?: boolean },
): Record<string, unknown> {
  const text = options.yaml ?? getModel(store, options.id ?? '').yaml;
  const config = loadConfigFromText(text);
  assertValid(config);
  const result = simulate(config, { integrator: options.integrator ?? 'euler' });
  const last = result.series[result.series.length - 1];
  return {
    variables: result.variables,
    steps: result.series.length,
    final: last?.values ?? {},
    warnings: result.warnings ?? [],
    ...(options.includeSeries ? { series: result.series } : {}),
  };
}

export function runPlan(
  store: ModelStore,
  options: { planYaml?: string; planPath?: string; runs?: number; seed?: number; includeOutcome?: boolean },
): Record<string, unknown> {
  const text = options.planYaml ?? (options.planPath ? readFileSync(options.planPath, 'utf8') : undefined);
  if (!text) throw new Error('pass plan_yaml or plan_path');
  const plan = parsePlanYAML(text);
  const resolve: ModelResolver = id => {
    const model = store.get(id);
    return model ? loadConfigFromText(model.yaml) : undefined;
  };
  const result = runMonteCarlo(plan, { runs: options.runs, seed: options.seed }, resolve);
  const means: Record<string, number | null> = {};
  for (const id of result.outputs) {
    const values = result.results[id];
    means[id] = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  }
  return {
    planId: result.planId,
    runs: result.runs,
    seed: result.seed,
    passRates: result.summary,
    outputMeans: means,
    ...(options.includeOutcome ? { outcome: JSON.parse(outcomeToJSON(result)) } : {}),
  };
}

export function listConcepts(): { id: string; name: string; summary: string }[] {
  return builtinConcepts.map(c => ({ id: c.id, name: c.name, summary: c.summary }));
}
