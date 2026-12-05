/**
 * Seeded pseudo-random number generation.
 *
 * The engine's `rand` primitive is driven by the RNG passed into `simulate`
 * (defaulting to `Math.random`). Monte Carlo needs a deterministic stream so
 * a given seed reproduces the exact same set of samples and runs.
 */

/** A function returning a uniform float in [0, 1). */
export type RNG = () => number;

/** 32-bit Mulberry32 PRNG: small, fast, deterministic for a given seed. */
export function mulberry32(seed: number): RNG {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Create a deterministic RNG from an integer seed (defaults to 0). */
export function createRNG(seed = 0): RNG {
  return mulberry32(seed);
}

/** Uniform integer in [min, max] inclusive, using the supplied RNG. */
export function randInt(rng: RNG, min: number, max: number): number {
  return Math.floor(min + rng() * (max - min + 1));
}
