import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FileModelStore } from '../src/store.js';
import * as svc from '../src/service.js';

const MODEL = `version: "1"
model:
  id: tank
  title: Tank
  time: { start: 0, stop: 10, dt: 1 }
  parameters:
    - { name: rate, value: 2 }
  stocks:
    - { name: tank, initial: 10, inflows: [inflow] }
  flows:
    - { name: inflow, equation: "rate", to: tank }
`;

const PLAN = `version: "1"
plan:
  id: tank-plan
  model: tank
  runs: 5
  seed: 7
  inputs:
    - { variable: rate, distribution: { type: uniform, min: 1, max: 3 } }
  outputs:
    - { id: final, expr: "tank", at: end }
  thresholds:
    - { id: positive, when: "final > 0" }
`;

describe('sysdyn mcp service', () => {
  let dir: string;
  let store: FileModelStore;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'sysdyn-mcp-'));
    store = new FileModelStore(dir);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('creates, lists and reads a model', () => {
    const created = svc.createModel(store, MODEL);
    expect(created).toMatchObject({ id: 'tank', title: 'Tank' });
    expect(svc.listModels(store).map(m => m.id)).toEqual(['tank']);
    expect(svc.getModel(store, 'tank').yaml).toContain('inflow');
  });

  it('rejects invalid or duplicate models', () => {
    svc.createModel(store, MODEL);
    expect(() => svc.createModel(store, MODEL)).toThrow(/already exists/);
    expect(() => svc.createModel(store, MODEL.replace('rate', 'missing_var'))).toThrow();
  });

  it('updates, duplicates and deletes', () => {
    svc.createModel(store, MODEL);
    svc.updateModel(store, 'tank', MODEL.replace('title: Tank', 'title: Tank v2'));
    expect(svc.getModel(store, 'tank').title).toBe('Tank v2');
    svc.duplicateModel(store, 'tank', 'tank-copy');
    expect(svc.listModels(store).map(m => m.id).sort()).toEqual(['tank', 'tank-copy']);
    expect(svc.deleteModel(store, 'tank-copy')).toEqual({ deleted: 'tank-copy' });
    expect(() => svc.getModel(store, 'tank-copy')).toThrow(/not found/);
  });

  it('validates without saving', () => {
    expect(svc.validateModelText(MODEL).valid).toBe(true);
    const bad = svc.validateModelText('version: "1"\nmodel: {}\n');
    expect(bad.valid).toBe(false);
    expect(store.list()).toEqual([]);
  });

  it('simulates a stored model', () => {
    svc.createModel(store, MODEL);
    const result = svc.simulateModel(store, { id: 'tank' }) as {
      steps: number;
      final: Record<string, number>;
    };
    expect(result.steps).toBe(11);
    expect(result.final.tank).toBeCloseTo(30); // 10 + rate 2 * 10 weeks
  });

  it('runs a plan against the library', () => {
    svc.createModel(store, MODEL);
    const result = svc.runPlan(store, { planYaml: PLAN }) as {
      runs: number;
      passRates: Record<string, number>;
      outputMeans: Record<string, number>;
    };
    expect(result.runs).toBe(5);
    expect(result.passRates.positive).toBe(1);
    expect(result.outputMeans.final).toBeGreaterThan(0);
  });
});
