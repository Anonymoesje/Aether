# SCI score composition for an average mortgage origination

Supporting material for the paper: the full SCI decomposition of the case study. The paper gives the totals and main shares in the text and refers to this file for every step. All values and units as computed with the carbon attribution workbench; component names are generic. The SCI embodied column uses the framework lifecycle model.

## Per step

| Step / component | Resource mix | Invocations | Active | SCI operational | SCI embodied |
|---|---|---|---|---|---|
| 0. Front office intermediary-network server † | Intermediary network server, grey electricity (~5.82 t × 80% / 368k) + transformation Lambda | 21 | n/a | 12.64 g | unknown |
| 1. Reception and validation | Workflow functions (ECS) | 10 | 2.1 mg | | |
| 2 and 3. Data enrichment | Workflow functions (ECS) + shared cluster + Lambda | 63 | 13.4 mg | | |
| 3 and 4. Calculation and assessment | Workflow functions (ECS) + rules-engine Lambda + shared cluster | 14 | 3.9 mg | | |
| 4. Interest proposal | Workflow functions (ECS) + document generation task | 5 | 1.2 mg | | |
| 5. Document processing | Workflow functions (ECS) + document service + Lambda | 220 | 45 mg | | |
| 6. Underwriting enrichment | Workflow functions (ECS) | 6 | 1.0 mg | | |
| 7. Final assessment | Workflow functions (ECS) + rules engine + shared lookup | 22 | 8.5 mg | | |
| 8 and 9. Final offer | Workflow functions (ECS) + document generation task | 3 | 0.95 mg | | |
| 9 and 10. Transfer (back office, one-off) | Workflow functions (ECS) + contract-administration adaptor | 5 | 3.0 mg | | |
| Cross-cutting | Workflow functions (ECS) + Lambda + shared message broker | 253 | 25 mg | | |
| *Active compute total (30 days, steps 1 to 10 + cross-cutting)* | | 601 | *104 mg* | | |
| *Active compute (24-month lifecycle)* | *incl. pooled and non-completing work* | | *~1,200 mg* | | |

## Workload-window operational (E × I)

ARM coefficients, CloudWatch average CPU, 20,000 dossiers per year, PUE 1.135, I = 301 g CO2e/kWh. kWh values are facility energy (IT energy × PUE).

| Component | Values | SCI operational |
|---|---|---|
| Dedicated tenant cluster (30 vCPU, ~7% average) | P = 16.3 W, 162.5 kWh/yr, 48.9 kg CO2e/yr | 2,445 mg |
| Front office portal (4 vCPU, 1.43% average) | P = 1.37 W, 13.6 kWh/yr, 4.09 kg CO2e/yr | 205 mg |
| Shared cluster, client share (3 vCPU, ~5% average) | P = 1.42 W, 14.1 kWh/yr, 4.24 kg CO2e/yr | 212 mg |
| Lambdas (mixed architecture) | per invocation, 24-month invocation counts | ~110 mg |

## Embodied (M)

Framework lifecycle model: 1,000 kg CO2e per server, 4-year lifetime, 64 vCPU per server, 3.91 kg CO2e per vCPU-year.

| Component | Values | SCI embodied |
|---|---|---|
| Dedicated tenant cluster (30 vCPU provisioned) | 117.3 kg CO2e/yr | 5,865 mg |
| Front office portal (4 vCPU provisioned) | 15.6 kg CO2e/yr | 780 mg |
| Shared cluster, client share (3.0 vCPU reserved) | 11.7 kg CO2e/yr | 585 mg |
| Lambdas | consumption-proportional | ~30 mg |

## Totals

| | SCI operational | SCI embodied |
|---|---|---|
| Platform provider footprint (mid office + front and back office) | 2,972 mg | 7,260 mg |
| **SCI total, platform provider only** | ≈ 10,232 mg CO2e per origination | |
| External (intermediary network server electricity residual) | 12.64 g | unknown |
| **SCI total, incl. external** | ≈ 22,872 mg CO2e per origination | |

† External (C4) dependency: reported separately and excluded from the platform provider SCI total.

- Per-step active figures are illustrative: 30-day durations at the 270 g snapshot intensity without PUE; SCI columns use PUE 1.135 and I = 301 g.
- Windows: cluster terms use a one-year window at 20,000 completions per year; Lambda terms use 24-month lifecycle counts; the intermediary network uses its 2023 window (368,442 applications).
- The intermediary network's building electricity (Scope 2) and the platform provider's organizational Scope 1 to 3 footprint are excluded.
- Embodied carbon of the intermediary network server is not available.
