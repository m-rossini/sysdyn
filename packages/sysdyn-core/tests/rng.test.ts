import { describe, it, expect } from 'vitest';
import { createRNG, mulberry32, randInt } from '../src/index.js';

describe('rng', () => {
  it('is deterministic for a given seed', () => {
    const a = createRNG(42);
    const b = createRNG(42);
    const seqA = [a(), a(), a(), a(), a()];
    const seqB = [b(), b(), b(), b(), b()];
    expect(seqA).toEqual(seqB);
  });

  it('produces values in [0, 1)', () => {
    const rng = createRNG(7);
    for (let i = 0; i < 1000; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('differs across seeds', () => {
    const a = createRNG(1)();
    const b = createRNG(2)();
    expect(a).not.toBe(b);
  });

  it('randInt stays within [min, max]', () => {
    const rng = mulberry32(99);
    for (let i = 0; i < 500; i++) {
      const v = randInt(rng, 3, 7);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(7);
      expect(Number.isInteger(v)).toBe(true);
    }
  });
});
