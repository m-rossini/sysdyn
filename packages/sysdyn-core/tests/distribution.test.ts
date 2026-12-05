import { describe, it, expect } from 'vitest';
import { createRNG, sampleDistribution, type Distribution } from '../src/index.js';

function mean(values: number[]): number {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

describe('distribution', () => {
  const rng = createRNG(1234);

  it('fixed returns the value exactly', () => {
    const d: Distribution = { type: 'fixed', value: 5 };
    for (let i = 0; i < 20; i++) expect(sampleDistribution(d, rng)).toBe(5);
  });

  it('uniform stays within bounds', () => {
    const d: Distribution = { type: 'uniform', min: 2, max: 6 };
    for (let i = 0; i < 1000; i++) {
      const v = sampleDistribution(d, rng);
      expect(v).toBeGreaterThanOrEqual(2);
      expect(v).toBeLessThanOrEqual(6);
    }
  });

  it('normal clusters near the mean', () => {
    const d: Distribution = { type: 'normal', mean: 10, std: 2 };
    const values = Array.from({ length: 20000 }, () => sampleDistribution(d, rng));
    expect(Math.abs(mean(values) - 10)).toBeLessThan(0.15);
  });

  it('normal truncation clamps to bounds', () => {
    const d: Distribution = { type: 'normal', mean: 0, std: 0.01, min: -0.1, max: 0.1 };
    for (let i = 0; i < 500; i++) {
      const v = sampleDistribution(d, rng);
      expect(v).toBeGreaterThanOrEqual(-0.1);
      expect(v).toBeLessThanOrEqual(0.1);
    }
  });

  it('triangular stays within bounds and is centred on mode', () => {
    const d: Distribution = { type: 'triangular', min: 0, mode: 2, max: 10 };
    const values = Array.from({ length: 20000 }, () => sampleDistribution(d, rng));
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(10);
    }
    // For a triangular(0,2,10), mean = (0+2+10)/3 = 4
    expect(Math.abs(mean(values) - 4)).toBeLessThan(0.3);
  });

  it('lognormal from mu/sigma and mean/std are both positive', () => {
    const viaMu: Distribution = { type: 'lognormal', mu: 0, sigma: 0.5 };
    const viaMean: Distribution = { type: 'lognormal', mean: 10, std: 4 };
    for (let i = 0; i < 500; i++) {
      expect(sampleDistribution(viaMu, rng)).toBeGreaterThan(0);
      expect(sampleDistribution(viaMean, rng)).toBeGreaterThan(0);
    }
  });

  it('choice samples only from the given values, honouring weights', () => {
    const d: Distribution = { type: 'choice', values: [1, 2, 3], weights: [0, 1, 0] };
    for (let i = 0; i < 50; i++) expect(sampleDistribution(d, rng)).toBe(2);
  });

  it('throws on invalid specs', () => {
    expect(() => sampleDistribution({ type: 'uniform', min: 5, max: 3 }, rng)).toThrow();
    expect(() => sampleDistribution({ type: 'choice', values: [] }, rng)).toThrow();
    expect(() => sampleDistribution({ type: 'lognormal', mean: 0, std: 1 }, rng)).toThrow();
  });
});
