# Deployment profiles

Each subfolder is a **profile** — a self-contained bundle of branding (app
name, subtitle, button labels) and one or more workflow definitions. The
active profile is selected by `profile:` in `src/config/config.js` and applied at
boot.

## Layout

```
profiles/
├── registry.js     # static import + aggregation of every profile
├── _template/      # copy-paste starter for a new profile (not registered)
├── default/        # generic Aether Workbench + three-step demo workflow (fallback)
├── example/        # example organization with an order fulfillment flow
└── <your-name>/    # your own profile

profiles/<name>/
├── index.js              # 2-line shim that re-exports the data files
├── branding.js           # BRANDING object (visible labels)
└── workflows.js          # WORKFLOWS array + DEFAULT_WORKFLOW_ID
```

`branding.js` and `workflows.js` are pure data: object literals only, no
helpers, no logic. Treat them as JSON-shaped configuration that happens to
sit in a `.js` file so static imports work in the browser.

## Specifying compute per operation

Every operation in a workflow targets a compute resource. The framework
ships with three generic primitives registered up-front:

- `LambdaInstance` — every standard memory tier (128 MB through 10 240 MB)
  is registered as `lambda-<mb>` (e.g. `lambda-1024`).
- `EC2Instance` — every entry in `EC2_INSTANCE_TYPES` (instance-db.js) is
  registered as `ec2-<type>` (e.g. `ec2-m5-large`).
- `ContainerInstance` for Fargate — every entry in `FARGATE_TASK_SIZES` is
  registered as `fargate-<vcpu>vcpu-<mem>gb` (e.g. `fargate-1vcpu-4gb`).

Operations select compute in one of two ways:

```js
// (a) Reference a registered primitive by id
{ id: 'op_a', instanceId: 'lambda-1024', /* ... */ }

// (b) Describe the compute inline -- best for ECS-on-EC2 with custom
//     CPU/memory shares that don't match Fargate's task-size catalogue.
{ id: 'op_b',
  instance: {
      kind: 'container',           // 'container' | 'lambda' | 'ec2'
      vCPUs: 0.75,
      memoryGB: 3.711,
      architecture: 'arm',         // 'arm' | 'x86'
      defaultCpuUtilization: 10,   // applied when telemetry omits cpuPercent
      label: 'order-service ECS task',
  },
  /* ... */
}
```

Inline specs make the workflow file self-contained: any Aether Workbench installation
can import it without the profile needing to register named instances
first. Use `const` declarations at the top of `workflows.js` to keep shared
specs DRY. See `profiles/example/workflows.js` for a worked example with
17 shared ECS task specs reused across 90+ operations.

## Optional: profile-level instance registration

If you'd rather keep your workflow JSON minimal and reference instances by
short string ids, the profile can also export a `registerComputeInstances`
hook that adds named instances to the global registry on profile load:

```js
// profiles/<name>/index.js
export { BRANDING, WORKFLOWS, DEFAULT_WORKFLOW_ID } from './...';
export function registerComputeInstances({ ComputeRegistry, ContainerInstance }) {
    ComputeRegistry.register(new ContainerInstance({
        id: 'my-app-tier-1', vCPUs: 1, memoryGB: 4, architecture: 'arm',
    }));
    // ...
}
```

Bootstrap calls it after branding and before workflow seeding. Workflows
can then reference `instanceId: 'my-app-tier-1'`. This is functionally
equivalent to inline specs; pick whichever style reads better for your
deployment.

## Adding a new profile

1. Copy `profiles/_template/` to `profiles/<your-name>/`.
2. Edit the two data files:
   - `branding.js` → `BRANDING` (appName, subtitle, runButton, …)
   - `workflows.js` → `WORKFLOWS` array + `DEFAULT_WORKFLOW_ID`
3. Register the profile in `profiles/registry.js`:
   ```js
   import * as yourProfile from './<your-name>/index.js';
   export const PROFILES = Object.freeze({
       default: defaultProfile,
       example: exampleProfile,
       'your-name': yourProfile,    // ← add this
   });
   ```
4. Activate it in `src/config/config.js`:
   ```js
   const config = { profile: 'your-name', /* … */ };
   ```

## Switching profiles

The active workflow is stored in `localStorage` and tagged with the profile
that seeded it. Switching profiles in `src/config/config.js` (or via the Credentials
tab → Profile dropdown) replaces the workflow with the new profile's default
on the next reload. To preserve edits before switching, use the Workflow
Editor's *Export JSON* button or save the workflow as a user preset.

## Branding layering

Resolved in this order (later overrides earlier):

1. `BRAND_DEFAULTS` in `src/ui/branding.js`
2. `profiles/<active>/BRANDING`
3. `globalThis.config.branding` in `src/config/config.js`
4. localStorage overrides set via the Credentials tab

The `appName` slot also gets dynamic colour-highlighting on its accent word
(see `renderTitle` in `src/ui/branding.js`).
