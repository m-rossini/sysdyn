import type { RNG } from './rng.js';

/**
 * Distribution specifications for sampling plan inputs. Each type maps to a
 * `sampleDistribution` branch below. The union is deliberately narrow and
 * additive: adding a new distribution is one interface + one sampler branch.
 */

export interface FixedDistribution {
  type: 'fixed';
  value: number;
}

export interface UniformDistribution {
  type: 'uniform';
  min: number;
  max: number;
}

export interface NormalDistribution {
  type: 'normal';
  mean: number;
  std: number;
  /** Optional truncation bounds (clamped after sampling). */
  min?: number;
  max?: number;
}

export interface TriangularDistribution {
  type: 'triangular';
  min: number;
  mode: number;
  max: number;
}

export interface LognormalDistribution {
  type: 'lognormal';
  /** Parameterize as (mu, sigma) on the log scale, or derive from (mean, std). */
  mu?: number;
  sigma?: number;
  mean?: number;
  std?: number;
}

export interface ChoiceDistribution {
  type: 'choice';
  values: number[];
  /** Relative weights; defaults to equal weighting. */
  weights?: number[];
}

export type Distribution =
  | FixedDistribution
  | UniformDistribution
  | NormalDistribution
  | TriangularDistribution
  | LognormalDistribution
  | ChoiceDistribution;

/** Standard normal via Box–Muller using the supplied RNG. */
function standardNormal(rng: RNG): number {
  // Avoid log(0): rng() is in [0, 1), so 1 - rng() is in (0, 1].
  const u = 1 - rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Draw one sample from a distribution. */
export function sampleDistribution(dist: Distribution, rng: RNG): number {
  switch (dist.type) {
    case 'fixed':
      return dist.value;

    case 'uniform': {
      if (dist.max < dist.min) throw new Error(`uniform: max (${dist.max}) < min (${dist.min})`);
      return dist.min + rng() * (dist.max - dist.min);
    }

    case 'normal': {
      const v = dist.mean + dist.std * standardNormal(rng);
      if (dist.min !== undefined && v < dist.min) return dist.min;
      if (dist.max !== undefined && v > dist.max) return dist.max;
      return v;
    }

    case 'triangular': {
      const { min, mode, max } = dist;
      if (mode < min || mode > max) {
        throw new Error(`triangular: mode (${mode}) outside [${min}, ${max}]`);
      }
      const u = rng();
      const fc = (mode - min) / (max - min);
      if (u < fc) return min + Math.sqrt(u * (max - min) * (mode - min));
      return max - Math.sqrt((1 - u) * (max - min) * (max - mode));
    }

    case 'lognormal': {
      let mu: number;
      let sigma: number;
      if (dist.mu !== undefined && dist.sigma !== undefined) {
        mu = dist.mu;
        sigma = dist.sigma;
      } else if (dist.mean !== undefined && dist.std !== undefined) {
        if (dist.mean <= 0) throw new Error('lognormal: mean must be > 0');
        const m2 = dist.mean * dist.mean;
        sigma = Math.sqrt(Math.log(1 + (dist.std * dist.std) / m2));
        mu = Math.log(m2 / Math.sqrt(m2 + dist.std * dist.std));
      } else {
        throw new Error('lognormal: provide (mu, sigma) or (mean, std)');
      }
      return Math.exp(mu + sigma * standardNormal(rng));
    }

    case 'choice': {
      if (!dist.values.length) throw new Error('choice: values must be non-empty');
      const weights = dist.weights ?? dist.values.map(() => 1);
      if (weights.length !== dist.values.length) {
        throw new Error('choice: weights length must match values length');
      }
      let total = 0;
      for (const w of weights) {
        if (w < 0) throw new Error('choice: weights must be non-negative');
        total += w;
      }
      if (total <= 0) throw new Error('choice: total weight must be > 0');
      let r = rng() * total;
      for (let i = 0; i < dist.values.length; i++) {
        r -= weights[i];
        if (r < 0) return dist.values[i];
      }
      return dist.values[dist.values.length - 1];
    }

    default:
      throw new Error(`unknown distribution: ${(dist as Distribution).type}`);
  }
}
