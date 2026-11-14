#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import {
  loadConfigFromText,
  loadPlanFromText,
  runMonteCarlo,
  outcomeToJSON,
  outcomeToCSV,
  type ModelResolver,
  type SysDynConfig,
} from '@sysdyn/core';

const HELP = `sysdyn — headless Monte Carlo for system-dynamics plans

Usage:
  sysdyn run <plan.yaml|json> [options]
      Run a plan N times and save the columnar outcome file.
        --models <dir>      directory of model YAML/JSON files (default: ./models)
        --out <file>        outcome output path (default: ./outcomes/<planId>.json)
        --runs <n>          override number of runs
        --seed <n>          override seed
        --integrator <m>    euler | rk4 (default: euler)

  sysdyn to-csv <outcome.json> [--out <file>]
      Convert a saved outcome file to CSV (default: <outcome>.csv)

  sysdyn help
`;

interface FlagMap {
  [key: string]: string | boolean;
}

function parseFlags(argv: string[]): { positionals: string[]; flags: FlagMap } {
  const positionals: string[] = [];
  const flags: FlagMap = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function strFlag(flags: FlagMap, key: string): string | undefined {
  const v = flags[key];
  return typeof v === 'string' ? v : undefined;
}

function buildModelResolver(modelsDir: string): ModelResolver {
  const map = new Map<string, SysDynConfig>();
  if (existsSync(modelsDir)) {
    for (const entry of readdirSync(modelsDir)) {
      if (!/\.(ya?ml|json)$/i.test(entry)) continue;
      const path = join(modelsDir, entry);
      if (!statSync(path).isFile()) continue;
      try {
        const config = loadConfigFromText(readFileSync(path, 'utf8'));
        if (config.model?.id) map.set(config.model.id, config);
      } catch {
        // Skip files that are not valid model configs.
      }
    }
  }
  return id => map.get(id);
}

function defaultOutcomePath(planId: string, out?: string): string {
  return out ? resolve(out) : resolve('outcomes', `${planId}.json`);
}

function run(argv: string[]): number {
  const { positionals, flags } = parseFlags(argv);
  const planFile = positionals[0];
  if (!planFile) {
    console.error('sysdyn run: missing plan file.\n');
    process.stderr.write(HELP);
    return 1;
  }

  let planText: string;
  try {
    planText = readFileSync(resolve(planFile), 'utf8');
  } catch (e: any) {
    console.error(`sysdyn run: cannot read plan file: ${e.message}`);
    return 1;
  }

  const plan = loadPlanFromText(planText);
  const modelsDir = strFlag(flags, 'models') ?? 'models';
  const resolver = buildModelResolver(resolve(modelsDir));

  const runs = strFlag(flags, 'runs');
  const seed = strFlag(flags, 'seed');
  const integrator = strFlag(flags, 'integrator');
  if (integrator && integrator !== 'euler' && integrator !== 'rk4') {
    console.error(`sysdyn run: unknown integrator "${integrator}" (use euler or rk4)`);
    return 1;
  }

  const options = {
    runs: runs ? Number(runs) : undefined,
    seed: seed ? Number(seed) : undefined,
    integrator: integrator as 'euler' | 'rk4' | undefined,
  };
  if (options.runs !== undefined && (!Number.isInteger(options.runs) || options.runs <= 0)) {
    console.error('sysdyn run: --runs must be a positive integer');
    return 1;
  }
  if (options.seed !== undefined && !Number.isInteger(options.seed)) {
    console.error('sysdyn run: --seed must be an integer');
    return 1;
  }

  let result;
  try {
    result = runMonteCarlo(plan, options, resolver);
  } catch (e: any) {
    console.error(`sysdyn run: ${e.message}`);
    return 1;
  }

  const out = defaultOutcomePath(result.planId, strFlag(flags, 'out'));
  try {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, outcomeToJSON(result));
  } catch (e: any) {
    console.error(`sysdyn run: cannot write outcome: ${e.message}`);
    return 1;
  }

  console.log(`Wrote ${out} (${result.runs} runs, seed ${result.seed})`);
  for (const [id, rate] of Object.entries(result.summary)) {
    console.log(`  ${id}: ${(rate * 100).toFixed(1)}%`);
  }
  return 0;
}

function toCsv(argv: string[]): number {
  const { positionals, flags } = parseFlags(argv);
  const outcomeFile = positionals[0];
  if (!outcomeFile) {
    console.error('sysdyn to-csv: missing outcome file.\n');
    process.stderr.write(HELP);
    return 1;
  }

  let result;
  try {
    result = JSON.parse(readFileSync(resolve(outcomeFile), 'utf8'));
  } catch (e: any) {
    console.error(`sysdyn to-csv: cannot read outcome file: ${e.message}`);
    return 1;
  }

  const outArg = strFlag(flags, 'out');
  const out = outArg
    ? resolve(outArg)
    : resolve(dirname(outcomeFile), `${basename(outcomeFile).replace(/\.json$/i, '')}.csv`);
  try {
    writeFileSync(out, outcomeToCSV(result));
  } catch (e: any) {
    console.error(`sysdyn to-csv: cannot write csv: ${e.message}`);
    return 1;
  }

  console.log(`Wrote ${out}`);
  return 0;
}

function main(): void {
  const args = process.argv.slice(2);
  const command = args[0] ?? 'help';
  const rest = args.slice(1);
  let code: number;
  switch (command) {
    case 'run':
      code = run(rest);
      break;
    case 'to-csv':
      code = toCsv(rest);
      break;
    case 'help':
    case '--help':
    case '-h':
      process.stdout.write(HELP);
      code = 0;
      break;
    default:
      console.error(`sysdyn: unknown command "${command}".\n`);
      process.stderr.write(HELP);
      code = 1;
  }
  process.exit(code);
}

main();
