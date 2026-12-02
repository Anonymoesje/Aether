# Paper supporting material

Data from the case study and experiments of the accompanying paper that does not fit in the page limit. The paper points here for the full tables. All component names are generic and the case organization is not named.

| File | What it holds | Paper section |
|---|---|---|
| [`baseline-processing.md`](baseline-processing.md) | Baseline processing parameters: profiling figures, cluster composition, task reservations, utilization, Lambda configuration, region and coefficients, each with its source | Case study, baseline definition |
| [`sci-composition.md`](sci-composition.md) | Full SCI score decomposition per workflow step, with the operational and embodied terms per cluster and the totals | Case study, aggregate overview and SCI score |
| [`operation-breakdown.md`](operation-breakdown.md) · [`.csv`](operation-breakdown.csv) | Mean compute time and standard deviation per operation per completed dossier, for every operation analyzed | Case study, production telemetry results |
| [`regional-experiment.md`](regional-experiment.md) · [`.csv`](regional-experiment.csv) | Every measurement of the geographical experiment: eight regions at six times, for the single workload and for the full infrastructure | Results, geographical optimization experiment |

## Conventions

- Values and units are as reported in the paper. Rounded values carry a tilde (~).
- *Case expert* marks a value confirmed by practitioners of the case organization rather than measured.
- The workbench in this repository reproduces the attribution: the models in `src/components/`, the cluster amortization in `src/carbon/`, and the experiment runners in `src/experiment/`.
