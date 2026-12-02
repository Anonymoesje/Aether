# Aether Workbench

Aether is a browser-based workbench for per-transaction carbon attribution of cloud-hosted software workflows. It is a composite carbon attribution framework. You can define a workflow as a sequence of steps and operations, bind each operation to a compute instance and a telemetry source, and get an SCI carbon score per transaction. Attribution models from the literature can be swapped at runtime and compared against the same telemetry.

## Why

Cloud providers expose no real-time hardware power data, so per-transaction carbon reporting is not directly measurable. Aether composes per-component proxy models (Cloud Carbon Footprint, SCI, Teads, and others) into a single score. The workbench makes each workflow step inspectable and lets you simulate alternative models, regions and architectures.

## Features

- **Live Run**: execute the active workflow and see per-step carbon, energy and a four-part emissions breakdown (embodied, idle, active, serverless).
- **Workflow Editor**: add, remove and rebind operations. Each step targets a Lambda preset, an EC2 type, a Fargate size or an inline container spec. Steps can carry a sequence number, an infinity mark for cross-cutting work, or a custom two-character badge.
- **Coefficients**: every model coefficient (PUE, grid intensity, power per vCPU, embodied carbon per server) is editable at runtime.
- **Compare**: run several component-model bundles against the same telemetry sample side by side.
- **Carbon Map**: live grid carbon intensity per zone from Electricity Maps, with AWS regions marked and a 24-hour history timeline. Falls back to static annual averages without an API key.
- **Experiment**: a geographical runner (regions by times of day) and an architectural runner (provisioned versus serverless attribution).
- **Cluster amortization**: always-on cluster cost allocated per transaction with the CCF workload-window method, configured per profile.

## Quick start

Run using ES modules.

```bash
git clone https://github.com/Anonymoesje/Aether.git
cd Aether
npm run serve        # http://localhost:8080
```

The app starts with the example profile and the static telemetry provider, so it works fully offline. For live grid data, you can add an Electricity Maps API key in the Credentials tab.

Optional backend proxy (needed only for the AWS Direct telemetry provider):

```bash
cd server && npm install && cd ..
npm run backend      # http://localhost:3001
```

## Configuration

Runtime defaults live in `src/config/config.js`. Anything sensitive (API keys, AWS credentials) can be entered in the Credentials tab instead, which stores overrides in the browser only.

### Profiles

Due to the generic nature, a profile is used to bundle everything that is specific to an organization and workflow: branding, theme colors, workflows, experiment presets, settings defaults, cluster amortization inputs and the Overview tab content.

```
profiles/
├── registry.js     profile registration
├── _template/      copy-paste starter
├── default/        minimal fallback
└── example/        example organization with an order fulfillment flow
```

To add your own organization, copy `profiles/example/`, adjust the data files, register the folder in `profiles/registry.js` and set `profile:` in `src/config/config.js`. See `profiles/README.md` for the full contract.

## Telemetry providers

| Provider | Status | What it does |
|---|---|---|
| Static | Reference | Reads the per-operation values entered in the Workflow Editor. This is the implementation the model tests validate against. |
| Mock | Experimental | Synthesizes jittered values shaped by instance type. |
| AWS Direct | Experimental | Pulls CloudWatch metrics through the backend proxy. |
| PoC Lambda | Experimental | Invokes a deployed demo Lambda via API Gateway. |
| SAM Local | Experimental | Invokes a local demo Lambda via `sam local start-api` (see `sam-local/`). |

Each provider is captured in a file under `src/telemetry/`. To remove one, delete its file and its line in `src/telemetry/index.js`.

## Testing

```bash
npm test
```

Validates the component models against reference values.

## Paper supporting material

The full tables and data of the paper's case study and experiments are in [`paper/`](paper/README.md): baseline processing parameters, the SCI score composition per step, compute time per operation, and every measurement of the geographical experiment.

## Project structure

```
index.html           single page app shell
src/
├── app.js           controller wiring the views together
├── bootstrap.js     registers models, providers and compute instances
├── carbon/          SCI math, amortization, estimation context
├── components/      per-component energy models (CPU, memory, embodied, ...)
├── compute/         compute instance abstractions (Lambda, EC2, container)
├── telemetry/       telemetry providers
├── workflow/        workflow schema, store and orchestrator
├── experiment/      geographical and architectural experiment runners
├── data/            static datasets (regions, grid intensity fallback)
└── ui/              views, one file per tab
profiles/            per-organization configuration
styles/              plain CSS, tokens first
server/              optional Node proxy for AWS and Electricity Maps
sam-local/           local demo backend for the SAM Local provider
test/                model validation and integration tests
paper/               supporting tables and data of the paper
```

## Citation

If you use this software or the Aether framework in academic or published work, please cite my thesis. Citation metadata is in [CITATION.cff](CITATION.cff).

## License

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE). You may use, modify and share it for any noncommercial purpose, such as measuring the emissions of your own systems, research and study. Selling it, offering it as a paid product or service, or otherwise using it for commercial advantage is not permitted. See the license for the full terms.
