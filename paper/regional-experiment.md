# Geographical optimization experiment

Supporting material for the paper: every measurement of the geographical experiment. The paper shows these as one plot (mean per region with the lowest and highest time) and one table of averages; this file keeps the values per measurement time.

- Measured on June 6, 2026. The active workflow ran once against each of eight AWS regions at six times of day.
- Only the live grid carbon intensity, the renewable (RE) and carbon-free (CF) shares change between runs. Workflow, hardware coefficients, energy and embodied carbon are identical. `eu-west-1` is the baseline region.
- Grid, RE and CF columns are the values at the time of the experiment, per region.

Machine-readable: [`regional-experiment.csv`](regional-experiment.csv).

## Single workload

CO2e per run in mg, based on the 30-day per-step active profile. Rebasing on the full 24-month lifecycle compute multiplies every value by about 11.4; the ranking stays the same because the model is linear in compute time.

| Region | Grid (g/kWh) | RE (%) | CF (%) | 02:00 | 08:00 | 14:00 | 16:00 | 18:00 | 20:00 | Avg |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Paris (`eu-west-3`) | 16 | 36 | 100 | 45.44 | 46.59 | 48.33 | 48.33 | 47.17 | 46.02 | 46.98 |
| Stockholm (`eu-north-1`) | 27 | 78 | 99 | 48.91 | 54.69 | 62.78 | 54.69 | 49.48 | 50.64 | 53.53 |
| Montreal (`ca-central-1`) | 43 | 95 | 98 | 62.78 | 62.20 | 60.47 | 63.36 | 63.94 | 65.09 | 62.97 |
| Dublin (`eu-west-1`) | 190 | 65 | 67 | 154.13 | 141.41 | 128.69 | 133.90 | 154.13 | 173.79 | 147.68 |
| Frankfurt (`eu-central-1`) | 246 | 70 | 76 | 298.10 | 158.76 | 107.88 | 117.13 | 188.83 | 208.48 | 179.86 |
| N. Virginia (`us-east-1`) | 395 | 11 | 41 | 287.12 | 263.99 | 254.16 | 261.68 | 268.61 | 263.41 | 266.49 |
| Sydney (`ap-southeast-2`) | 617 | 24 | 24 | 233.92 | 380.20 | 427.61 | 435.13 | 443.22 | 447.27 | 394.56 |
| Mumbai (`ap-south-1`) | 649 | 17 | 20 | 455.94 | 322.96 | 398.70 | 429.35 | 434.55 | 437.44 | 413.16 |
| *World grid average (g/kWh)* | | | | 341 | 312 | 318 | 323 | 334 | 340 | 328 |
| *EU grid average (g/kWh)* | | | | 279 | 169 | 125 | 136 | 196 | 233 | 190 |

## Full infrastructure

CO2e per dossier in g when the whole infrastructure is relocated, so the idle operational load moves to the other grid as well. Embodied carbon is identical in every region.

| Region | Grid (g/kWh) | RE (%) | CF (%) | 02:00 | 08:00 | 14:00 | 16:00 | 18:00 | 20:00 | Avg |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Paris (`eu-west-3`) | 16 | 36 | 100 | 7.40 | 7.42 | 7.45 | 7.45 | 7.44 | 7.41 | 7.42 |
| Stockholm (`eu-north-1`) | 27 | 78 | 99 | 7.46 | 7.56 | 7.70 | 7.56 | 7.47 | 7.49 | 7.54 |
| Montreal (`ca-central-1`) | 43 | 95 | 98 | 7.70 | 7.69 | 7.66 | 7.71 | 7.72 | 7.74 | 7.70 |
| Dublin (`eu-west-1`) | 190 | 65 | 67 | 9.29 | 9.07 | 8.85 | 8.94 | 9.29 | 9.65 | 9.18 |
| Frankfurt (`eu-central-1`) | 246 | 70 | 76 | 11.80 | 9.37 | 8.49 | 8.65 | 9.90 | 10.25 | 9.74 |
| N. Virginia (`us-east-1`) | 395 | 11 | 41 | 11.61 | 11.21 | 11.04 | 11.17 | 11.29 | 11.20 | 11.25 |
| Sydney (`ap-southeast-2`) | 617 | 24 | 24 | 10.68 | 13.24 | 14.06 | 14.19 | 14.34 | 14.41 | 13.49 |
| Mumbai (`ap-south-1`) | 649 | 17 | 20 | 14.56 | 12.24 | 13.56 | 14.09 | 14.18 | 14.23 | 13.81 |
| *World grid average (g/kWh)* | | | | 339 | 310 | 316 | 321 | 332 | 337 | 326 |
| *EU grid average (g/kWh)* | | | | 280 | 170 | 126 | 137 | 197 | 234 | 191 |
