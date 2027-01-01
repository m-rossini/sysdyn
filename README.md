# sysdyn

A generic, configurable system dynamics engine plus a web app for presenting and managing a library of models.

## Structure

- `packages/sysdyn-core` — DOM-free TypeScript library: config parsing/validation (YAML/JSON), math.js expressions, SD primitives, simulation engine (Euler/RK4), dependency ordering, semantic validation, auto-layout, and concept help metadata.
- `packages/sysdyn-demo` — standalone web app (Vite + vanilla TS + Chart.js): model library, per-model workspace with a dashboard (playback, diagram, time series) and an editor (YAML + guided builder).
- `models/` — canonical model library as human-editable YAML. Seeded into the web app on first run.

### Built-in models

| Model | File | What it shows |
| --- | --- | --- |
| Inventory with Reorder Pulse (`inventory`) | `models/inventory.yaml` | Stock/flow with a periodic `pulse` replenishment and a `step` demand increase. |
| High-Performance Team (`hp-teams`, plus frozen `hp-teams-v1`…`v3`) | `models/hp-teams*.yaml` | Nine stocks: delivery system (backlog, WIP, delivered, capability, energy, tech debt) plus the people layer — staff with J-curve hiring, slow-build/fast-collapse trust, team cohesion. The v1–v3 frozen copies ship alongside so the ladder is visible in the library. See `ROADMAP.md`. |

## Web app

The app is a small framework, not a single hardcoded demo:

- `#/models` — **model library**: cards with metadata, search, new/import/duplicate/export/delete.
- `#/models/<id>` — **workspace**: `Dashboard` (default) and `Edit` tabs.

The dashboard provides stock KPI cards, a single Play/Pause toggle, Reset to `t = 0`, step controls, 0.5×–2× playback, a scrubber, the auto-laid-out stock-and-flow diagram (tank fill and flow thickness track the current values; dashed arrows are information links, and selecting an element highlights its links), and a time-series chart with a current-time cursor. The `?` icons expose concept help for stocks, flows, auxiliaries, parameters and equations.

The edit tab holds the YAML source (canonical, autosaved after 600 ms), `Parse & Run`, the guided builder, YAML/JSON export and file import.

Models live in `localStorage` under `sysdyn.models.v1` behind a `ModelStore` interface (`packages/sysdyn-demo/src/store.ts`), so a backend store can replace the local one without touching the views. Built-ins are seeded from a raw YAML glob (`models/*.yaml`): dropping a new file into `models/` publishes a new library entry with no code changes, and seeding never overwrites user edits.

## Quick start (container-only, via Make)

```bash
make test-core   # run core tests in container
make demo        # foreground dev app at http://localhost:5173
make demo-image  # foreground app from baked image
make up          # start app via compose (detached)
make down        # stop/remove compose app containers
```

Use `PORT=5174 make up` (or `demo`/`demo-image`) if 5173 is already allocated. All build/test/run operations are executed in containers.

## Model config

Models are YAML (or JSON) with `model.time`, `parameters`, `stocks`, `flows`, and `auxiliaries`. Equations use [math.js](https://mathjs.org/) syntax and engine primitives such as `step`, `pulse`, `ramp`, `delay`, `smooth`, `delay1`, `delay3`, `trend`, and `rand`. Auxiliaries and flows are evaluated in dependency order; reference cycles and unknown variables are reported as validation errors.

```yaml
version: "1"
model:
  id: example
  title: Example
  time: { start: 0, stop: 40, dt: 0.5, unit: week }
  parameters:
    - { name: rate, value: 2, unit: units/week, concept: parameter }
  stocks:
    - { name: tank, initial: 10, unit: units, inflows: [inflow], outflows: [outflow], concept: stock }
  flows:
    - { name: inflow, equation: "rate * step(1, 10)", to: tank, unit: units/week, concept: flow }
    - { name: outflow, equation: "tank * 0.05", from: tank, unit: units/week, concept: flow }
```

## Using the library

```ts
import { parseYAML, simulate, autoLayout, toYAML, validateConfig } from '@sysdyn/core';

const config = parseYAML(yamlText);          // or parseJSON / loadConfigFromText
const issues = validateConfig(config);       // semantic errors and warnings
const result = simulate(config, { integrator: 'euler' });
const layout = autoLayout(result.config.model);
```

## Monte Carlo plans

A **plan** turns a model into a Monte Carlo experiment: draw uncertain inputs
from distributions, run `N` times, record scalar outputs, and test boolean
thresholds. Plans are YAML/JSON files that reference a library model id (or
inline a full model), and are the unit you edit to "feed different data,
thresholds, variables and equations".

```yaml
version: "1"
plan:
  id: hp-teams-sweep
  model: hp-teams          # library id, or an inline model config
  runs: 1000
  seed: 42
  time: { start: 0, stop: 52, dt: 0.5, unit: week }
  inputs:                  # the "different variables"
    - variable: incoming_rate
      distribution: { type: normal, mean: 8, std: 1.5, min: 3 }
    - variable: learning_rate
      distribution: { type: uniform, min: 0.15, max: 0.35 }
  outputs:                 # per-run scalar KPIs
    - { id: final_delivered, expr: "delivered", at: end }
    - { id: peak_backlog, expr: "backlog", at: { from: 0, to: 52, reduce: max } }
  thresholds:              # the "thresholds"
    - { id: on-time, when: "final_delivered >= 325" }
    - { id: backlog-safe, when: "peak_backlog < 120" }
```

Supported distributions: `fixed`, `uniform{min,max}`, `normal{mean,std,min?,max?}`,
`triangular{min,mode,max}`, `lognormal{mu,sigma}` / `{mean,std}`, and
`choice{values,weights?}`. `kind: initial` (default `parameter`) samples a stock's
initial value instead of a parameter. `outputs[].at` is a time, `end`, or a
`{from,to,reduce}` window with `reduce` one of `max|min|mean|last|first|integral`.

### Running and testing (inside the container)

Everything below executes inside a container via `make` — no host Node install
is required. The first call builds the dev image (slow once, then cached) and
compiles `@sysdyn/core` + `@sysdyn/cli`; subsequent calls reuse the image and
only rebuild packages when their source changes.

```bash
# 1. Run the sample plan (1000 runs) and save the outcome file.
make cli ARGS="run plans/hp-teams-sweep.yaml"

# 2. Convert the saved outcome to CSV.
make cli ARGS="to-csv outcomes/hp-teams-sweep.json"

# 3. Inspect the saved columnar JSON.
cat outcomes/hp-teams-sweep.json | head -40
```

Expected output from step 1:

```
Wrote /app/outcomes/hp-teams-sweep.json (1000 runs, seed 42)
  on-time: 58.9%
  backlog-safe: 41.1%
  healthy-energy: 44.2%
```

(The file is written to `outcomes/` on the host — `/app/outcomes` inside the
container is the bind-mounted host directory. Pass rates vary slightly with
`--runs`; Monte Carlo converges as `N` grows.)

Try your own experiment — copy the plan, edit an input range or threshold, and
re-run. `--runs` and `--seed` override the plan file, so you can vary them
without editing YAML:

```bash
cp plans/hp-teams-sweep.yaml plans/my-tweak.yaml
# edit plans/my-tweak.yaml (e.g. incoming_rate std, or the "on-time" threshold)
make cli ARGS="run plans/my-tweak.yaml --seed 123 --runs 5000"
```

What to check:

- **Reproducibility** — the same seed produces an identical outcome file:
  run twice with the same `--seed` and `diff` the two JSON files.
- **Sensitivity** — higher `--runs` makes the pass rates converge to ~1 decimal.
- **Validation** — a wrong variable name in `inputs` fails with
  `does not name a known parameter` (or `... stock` for `kind: initial`).

Run the test suite (also in-container):

```bash
make test        # all packages (61 tests)
make test-core   # just @sysdyn/core (includes the 22 Monte Carlo tests)
```

For a one-off shell in the container (e.g. to run the CLI with other flags):
`make shell`, then `node packages/sysdyn-cli/dist/cli.js help`.

### Outcome files

Runs are saved as **columnar JSON** in `outcomes/` — each input, output and
threshold is one array indexed by run, so it loads directly as a feature matrix
for pandas/sklearn or an LLM prompt. `to-csv` flattens it for spreadsheets.
`outcomes/*.json` and `*.csv` are gitignored; commit plans, not results.

```ts
import { runMonteCarlo, outcomeToJSON, outcomeToCSV, parsePlanYAML } from '@sysdyn/core';

const plan = parsePlanYAML(yamlText);
const result = runMonteCarlo(plan, { runs: 1000, seed: 42 }, id => getModel(id));
const json = outcomeToJSON(result);   // columnar
const csv  = outcomeToCSV(result);    // flat table
```

## MCP server

`packages/sysdyn-mcp` exposes the model library and the simulation engine as
[MCP](https://modelcontextprotocol.io/) tools, so an agent can do what the web
app does: list, read, create, update, duplicate and delete models, validate
YAML, run a simulation, and run a Monte Carlo plan.

```bash
npm run build:mcp          # build core + mcp
npm run mcp                # stdio server (what an agent spawns)
node packages/sysdyn-mcp/dist/main.js --http 8765   # Streamable HTTP + /healthz
```

For containers, `make build-mcp` builds a dedicated image (`Containerfile.mcp`,
HTTP mode on 8765) and `make push-mcp` pushes it to the local registry as
`192.168.1.114:5000/sysdyn/mcp:<tag>`.

Tools: `list_models`, `get_model`, `create_model`, `update_model`,
`delete_model`, `duplicate_model`, `validate_model`, `simulate_model`,
`run_plan`, `list_concepts`.

The library is the `models/` directory (override with `SYSDYN_MODELS_DIR`), one
YAML file per model, the same files the app ships.

## Notes

- The app runs as a Vite dev server inside the container (`0.0.0.0:5173`), exposed via port mapping/compose.
- Use `make down` to stop the compose-managed stack. If a non-compose container occupies the port, stop it with your container runtime (e.g. `docker stop <name>` / `docker rm -f <name>`).
