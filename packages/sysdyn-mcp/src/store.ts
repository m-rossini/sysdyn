import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseYAML } from '@sysdyn/core';

/** A model in the file library: one YAML document per model. */
export interface StoredModel {
  id: string;
  title: string;
  description?: string;
  yaml: string;
}

/** The persistence contract, mirroring the web app's ModelStore. */
export interface ModelStore {
  list(): StoredModel[];
  get(id: string): StoredModel | undefined;
  save(id: string, yaml: string, overwrite?: boolean): StoredModel;
  remove(id: string): boolean;
  duplicate(id: string, newId: string): StoredModel | undefined;
}

/** Normalize a user/model-supplied id into a safe file name. */
export function normalizeId(raw: string): string {
  const id = raw.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!id) throw new Error('model id is empty');
  return id;
}

function describe(yaml: string, fallback: string): { title: string; description?: string } {
  try {
    const config = parseYAML(yaml);
    return {
      title: config.model.title ?? config.model.id ?? fallback,
      description: config.model.description,
    };
  } catch {
    // A broken file still lists, so the library never hides it.
    return { title: fallback };
  }
}

/** A model library backed by a directory of YAML files (the repo `models/`). */
export class FileModelStore implements ModelStore {
  constructor(readonly dir: string) {}

  private file(id: string): string {
    return join(this.dir, `${id}.yaml`);
  }

  private read(id: string): StoredModel | undefined {
    const path = this.file(id);
    if (!existsSync(path)) return undefined;
    const yaml = readFileSync(path, 'utf8');
    return { id, yaml, ...describe(yaml, id) };
  }

  list(): StoredModel[] {
    if (!existsSync(this.dir)) return [];
    return readdirSync(this.dir)
      .filter(f => /\.ya?ml$/.test(f))
      .sort()
      .map(f => this.read(f.replace(/\.ya?ml$/, '')))
      .filter((m): m is StoredModel => m !== undefined);
  }

  get(id: string): StoredModel | undefined {
    return this.read(normalizeId(id));
  }

  save(id: string, yaml: string, overwrite = false): StoredModel {
    const safe = normalizeId(id);
    if (!overwrite && existsSync(this.file(safe))) {
      throw new Error(`model '${safe}' already exists (use update_model or another id)`);
    }
    mkdirSync(this.dir, { recursive: true });
    writeFileSync(this.file(safe), yaml.endsWith('\n') ? yaml : `${yaml}\n`);
    return this.read(safe)!;
  }

  remove(id: string): boolean {
    const path = this.file(normalizeId(id));
    if (!existsSync(path)) return false;
    rmSync(path);
    return true;
  }

  duplicate(id: string, newId: string): StoredModel | undefined {
    const model = this.get(id);
    if (!model) return undefined;
    return this.save(newId, model.yaml);
  }
}
