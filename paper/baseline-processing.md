# Baseline processing parameters

Supporting material for the paper: the baseline processing parameters of the case study. The paper refers to this file instead of printing the full table. All values and units as measured; component names are generic.

| Parameter | Value | Source |
|---|---|---|
| **30-day profiling baseline (production index, 1,954 completed dossiers)** | | |
| Workflow-function calls per dossier | 467 | Log analytics |
| Workflow-function calls per dossier (acceptance trace) | 749 | Log analytics |
| Total workflow-function compute per dossier (30-day average) | 418 s (mean) | Log analytics |
| Total workflow-function compute per dossier (acceptance, full) | 576 s | Log analytics |
| End-to-end wall-clock time | 27.7 min | Log analytics |
| Document uploads per dossier (average) | ~17 documents | Log analytics |
| Manual tasks per dossier (average) | ~29 | Log analytics + case expert |
| Distinct process-engine operations | 225 | Log analytics |
| **24-month audit baseline** | | |
| Unique completed dossiers | 38,302 | Log analytics |
| Dataset span | 731 days (July 2024 to July 2026) | Log analytics |
| Lifecycle cohort for per-dossier compute | 32,007 dossiers (completions Oct 2024 to May 2026) | Log analytics |
| Total compute per dossier (p50, dossier-keyed) | ~2,352 s | Log analytics |
| Total compute per dossier (mean, incl. pooled allocation) | ~4,760 s | Log analytics |
| Composite-operation calls per dossier | 16.26 (p50: 19,084 ms each) | Log analytics |
| Document-event handler calls per dossier (allocated) | 163.4 (p50: 264 ms each) | Log analytics |
| **Named process-engine flows and subflows** | | |
| Named flows | 23 main flows + 8 subflows | Source code |
| **Dedicated tenant ECS cluster (per tenant, t4g.large ARM Graviton2, autoscaling)** | | |
| Workflow-functions service | 4 tasks × 0.75 vCPU, 3.71 GiB | ECS console |
| Dossier service | 5 tasks × 1.125 vCPU, 4.5 GiB | ECS console |
| Web application | 3 tasks × 0.875 vCPU, 2.05 GiB | ECS console |
| Loan service | 3 tasks × 1 vCPU, 3 GiB | ECS console |
| Process engine | 1 task × 0.5 vCPU, 2.05 GiB | ECS console |
| Contract-administration adaptor | 3 tasks × 0.25 vCPU, 1 GiB | ECS console |
| Intermediary adaptor | 3 tasks × 0.125 vCPU, 1 GiB | ECS console |
| Total reserved vCPU (51 tasks, 22 services) | 25.0 vCPU | ECS console |
| Provisioned capacity (autoscale average) | ~30 vCPU | ECS console |
| Cluster CPU utilization | ~7% average (15-month) | CloudWatch |
| Cluster memory utilization | ~58% average (15-month) | CloudWatch |
| **Dedicated front office portal cluster (per tenant, ARM, autoscaling 2 to 13)** | | |
| Front office portal | 2 tasks × 1 vCPU, 2 GiB | ECS console |
| Provisioned capacity | ~4 vCPU | ECS console |
| Cluster CPU utilization | 1.43% average | CloudWatch |
| Cluster memory utilization | 15.22% average | CloudWatch |
| **Shared multi-tenant ECS cluster (ARM Graviton2)** | | |
| Rules-engine executor | 2 tasks × 1 vCPU, 4 GiB | ECS console |
| Document OCR service | 4 tasks × 0.5 vCPU, 4 GiB | ECS console |
| Document REST API | 4 tasks × 0.5 vCPU, 2.25 GiB | ECS console |
| Calculation service | 2 tasks × 1 vCPU, 3.25 GiB | ECS console |
| Organization-lookup service | 2 tasks × 0.25 vCPU, 1.625 GiB | ECS console |
| Credit-registry connector | 2 tasks × 0.25 vCPU, 0.5 GiB | ECS console |
| Message broker | 6 tasks × 0.5 vCPU, 1.56 GiB | ECS console |
| Client tenant reserved vCPU (25%) | 3.0 vCPU | Log analytics + ECS console |
| Cluster CPU utilization | ~5% average (per-service mean) | CloudWatch |
| Cluster memory utilization | ~65% average | CloudWatch |
| **Lambdas in the dossier flow (memory, architecture, runtime)** | | |
| Rules-engine transformation | 2048 MB, x86_64, Java 21 | Lambda console |
| Intermediary-message transformation | 256 MB, arm64, Java 21 | Lambda console |
| Process-engine events function | 1526 MB, arm64, Java 21 | Lambda console |
| Event forward | 128 MB, x86_64, Node.js 22 | Lambda console |
| Credit-registry checks (identity, verification, fraud) | 1536 MB, x86_64, Java 21 | Lambda console |
| Source-data create / event / session | 1524 MB, arm64, Java 21 | Lambda console |
| Mortgage-guarantee integration | 1024 MB, x86_64, Java 21 | Lambda console |
| Contract retrieval | 1024 MB, x86_64, Java 25 | Lambda console |
| Document classification | 512 MB, arm64, Java 21 | Lambda console |
| Document upload preprocessor | 512 MB, arm64, Java 21 | Lambda console |
| **Region and coefficients** | | |
| Deployment region | eu-west-1 (Ireland) | Case expert |
| Grid intensity (eu-west-1, 2025 annualized) | 301 g CO2e/kWh | Electricity Maps |
| PUE (AWS eu-west-1) | 1.135 | Cloud Carbon Footprint |
