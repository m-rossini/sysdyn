import { describe, it, expect } from 'vitest';
import { outcomeToJSON, outcomeToCSV, runMonteCarlo, type SysDynConfig } from '../src/index.js';

const baseConfig: SysDynConfig = {
  version: '1',
  model: {
    id: 'linear',
    time: { start: 0, stop: 5, dt: 1 },
    parameters: [{ name: 'rate', value: 2 }],
    stocks: [{ name: 'tank', initial: 0, inflows: ['inflow'] }],
    flows: [{ name: 'inflow', equation: 'rate', to: 'tank' }],
  },
};

function sampleResult() {
  return runMonteCarlo({
    version: '1',
    plan: {
      id: 'p',
      model: baseConfig,
      runs: 3,
      seed: 5,
      inputs: [{ variable: 'rate', distribution: { type: 'uniform', min: 1, max: 3 } as const }],
      outputs: [{ id: 'final_tank', expr: 'tank', at: 'end' }],
      thresholds: [{ id: 'grew', when: 'final_tank > 5' }],
    },
  });
}

describe('outcome', () => {
  it('serializes to JSON and back', () => {
    const r = sampleResult();
    const json = outcomeToJSON(r);
    const parsed = JSON.parse(json);
    expect(parsed.planId).toBe('p');
    expect(parsed.runs).toBe(3);
    expect(parsed.samples.rate).toHaveLength(3);
    expect(parsed.results.final_tank).toHaveLength(3);
    expect(parsed.passes.grew).toHaveLength(3);
    expect(typeof parsed.summary.grew).toBe('number');
  });

  it('produces a CSV with header and one row per run', () => {
    const r = sampleResult();
    const csv = outcomeToCSV(r);
    const lines = csv.trim().split('\n');
    expect(lines).toHaveLength(4); // header + 3 runs
    expect(lines[0]).toBe('run,rate,final_tank,grew');
    const firstData = lines[1].split(',');
    expect(firstData[0]).toBe('0');
    expect(Number.isFinite(Number(firstData[1]))).toBe(true);
    expect(firstData[3]).toMatch(/^[01]$/);
  });

  it('quotes headers containing commas', () => {
    const r = sampleResult();
    r.outputs = ['final, tank'];
    r.results['final, tank'] = r.results.final_tank;
    delete r.results.final_tank;
    const csv = outcomeToCSV(r);
    expect(csv.split('\n')[0]).toContain('"final, tank"');
  });
});
