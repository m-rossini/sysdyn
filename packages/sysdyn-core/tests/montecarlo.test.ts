import { describe, it, expect } from 'vitest';
import {
  runMonteCarlo,
  parsePlanYAML,
  toPlanYAML,
  type SysDynConfig,
} from '../src/index.js';

const baseConfig: SysDynConfig = {
  version: '1',
  model: {
    id: 'linear',
    time: { start: 0, stop: 10, dt: 1 },
    parameters: [
      { name: 'rate', value: 2 },
      { name: 'decay', value: 0.1 },
    ],
    stocks: [{ name: 'tank', initial: 0, inflows: ['inflow'], outflows: ['outflow'] }],
    flows: [
      { name: 'inflow', equation: 'rate', to: 'tank' },
      { name: 'outflow', equation: 'tank * decay', from: 'tank' },
    ],
  },
};

describe('runMonteCarlo', () => {
  it('is reproducible for a fixed seed', () => {
    const plan = {
      version: '1',
      plan: {
        id: 'p',
        model: baseConfig,
        runs: 20,
        seed: 7,
        inputs: [{ variable: 'rate', distribution: { type: 'uniform', min: 1, max: 3 } as const }],
      },
    };
    const a = runMonteCarlo(plan);
    const b = runMonteCarlo(plan);
    expect(a.samples.rate).toEqual(b.samples.rate);
    expect(a.results).toEqual(b.results);
  });

  it('samples inputs, computes outputs and evaluates thresholds', () => {
    const plan = {
      version: '1',
      plan: {
        id: 'p',
        model: baseConfig,
        runs: 50,
        seed: 3,
        inputs: [
          { variable: 'rate', distribution: { type: 'uniform', min: 0, max: 10 } as const },
          { variable: 'tank', kind: 'initial' as const, distribution: { type: 'fixed', value: 5 } as const },
        ],
        outputs: [
          { id: 'final_tank', expr: 'tank', at: 'end' as const },
          { id: 'peak_tank', expr: 'tank', at: { from: 0, to: 10, reduce: 'max' as const } },
        ],
        thresholds: [{ id: 'grown', when: 'final_tank > 5' }],
      },
    };
    const r = runMonteCarlo(plan);
    expect(r.runs).toBe(50);
    expect(r.inputs).toEqual(['rate', 'tank']);
    expect(r.outputs).toEqual(['final_tank', 'peak_tank']);
    expect(r.thresholds).toEqual(['grown']);
    expect(r.samples.rate).toHaveLength(50);
    expect(r.results.final_tank).toHaveLength(50);
    // Every run starts from initial 5, so final > 5 iff any inflow happened.
    expect(r.summary.grown).toBeGreaterThan(0);
    expect(r.summary.grown).toBeLessThanOrEqual(1);
  });

  it('applies a time override', () => {
    const plan = {
      version: '1',
      plan: {
        model: baseConfig,
        runs: 5,
        seed: 1,
        time: { start: 0, stop: 20, dt: 1 },
        outputs: [{ id: 'final_tank', expr: 'tank', at: 'end' }],
      },
    };
    const r = runMonteCarlo(plan);
    // Longer horizon + positive inflow => tank grows more than the 10-step base.
    const single = runMonteCarlo({
      version: '1',
      plan: { model: baseConfig, runs: 1, seed: 1, outputs: [{ id: 'final_tank', expr: 'tank', at: 'end' }] },
    });
    // rate is fixed 2 in base; without sampling the runs are identical in value,
    // but the time override changes the integration length.
    expect(r.results.final_tank[0]).toBeGreaterThan(single.results.final_tank[0]);
  });

  it('resolves a referenced model via the resolver', () => {
    const plan = {
      version: '1',
      plan: {
        id: 'ref',
        model: 'linear',
        runs: 3,
        seed: 0,
        outputs: [{ id: 'final_tank', expr: 'tank', at: 'end' }],
      },
    };
    const r = runMonteCarlo(plan, {}, (id) => (id === 'linear' ? baseConfig : undefined));
    expect(r.runs).toBe(3);
    expect(r.results.final_tank).toHaveLength(3);
  });

  it('throws when a referenced model cannot be resolved', () => {
    const plan = {
      version: '1',
      plan: { model: 'missing', runs: 1 },
    };
    expect(() => runMonteCarlo(plan)).toThrow(/no model resolver|not found/);
  });

  it('throws when an input names an unknown variable', () => {
    const plan = {
      version: '1',
      plan: {
        model: baseConfig,
        runs: 1,
        inputs: [{ variable: 'nope', distribution: { type: 'fixed', value: 1 } as const }],
      },
    };
    expect(() => runMonteCarlo(plan)).toThrow(/does not name a known parameter/);
  });
});

describe('plan io', () => {
  it('roundtrips YAML', () => {
    const yaml = `version: "1"
plan:
  id: sweep
  model: linear
  runs: 100
  inputs:
    - variable: rate
      distribution: { type: uniform, min: 1, max: 3 }
  outputs:
    - { id: final_tank, expr: tank, at: end }
  thresholds:
    - { id: grown, when: "final_tank > 5" }
`;
    const parsed = parsePlanYAML(yaml);
    expect(parsed.plan.id).toBe('sweep');
    expect(parsed.plan.inputs![0].distribution.type).toBe('uniform');
    const roundtrip = parsePlanYAML(toPlanYAML(parsed));
    expect(roundtrip.plan.outputs![0].expr).toBe('tank');
  });
});
