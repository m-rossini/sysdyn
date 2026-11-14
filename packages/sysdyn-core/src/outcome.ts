import type { MonteCarloResult } from './montecarlo.js';

/**
 * Outcome files are the saved record of a Monte Carlo run: the plan identity,
 * the seed, and — columnar — every sampled input, computed output, and
 * threshold pass, plus a per-threshold pass-rate summary.
 *
 * Columnar layout (arrays indexed by run) is directly consumable as a feature
 * matrix by pandas/sklearn and by LLM prompts, and is compact for large N.
 */

/** Serialize a result to the canonical columnar JSON. */
export function outcomeToJSON(result: MonteCarloResult, pretty = true): string {
  return JSON.stringify(result, null, pretty ? 2 : 0);
}

function csvCell(value: string | number | boolean): string {
  const s = String(value);
  // Quote cells that contain a comma, quote, or newline.
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Flatten a result into a CSV string (one row per run, one column per field). */
export function outcomeToCSV(result: MonteCarloResult): string {
  const header = ['run', ...result.inputs, ...result.outputs, ...result.thresholds];
  const lines = [header.map(csvCell).join(',')];

  for (let i = 0; i < result.runs; i++) {
    const row: (string | number)[] = [i];
    for (const c of result.inputs) row.push(result.samples[c]?.[i] ?? '');
    for (const c of result.outputs) row.push(result.results[c]?.[i] ?? '');
    for (const c of result.thresholds) row.push(result.passes[c]?.[i] ? 1 : 0);
    lines.push(row.map(csvCell).join(','));
  }
  return lines.join('\n');
}
