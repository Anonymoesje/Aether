# Compute time per operation

Supporting material for the paper: the data behind the figure on mean compute time attributed per completed dossier. The figure in the paper shows a selection of six operations; this file holds every operation that was analyzed, so the variability can be studied further.

- Source: 24-month audit window of the lending platform logs (July 2024 to July 2026), lifecycle cohort of 32,007 completed dossiers.
- Mean and standard deviation in seconds of compute per completed dossier.
- **Per-dossier**: the operation carries a dossier identifier, so its time is attributed to that dossier and varies with the complexity of the case.
- **Pooled**: the operation has no dossier identifier (for example background controllers that serve all dossiers in the same way), so its time is collected in a shared pool and spread uniformly over the completed dossiers. It has no standard deviation by construction.
- *Non-completing dossiers* is the work of dossiers that never complete, allocated over the completed ones.
- Where the standard deviation exceeds the mean, the distribution is right-skewed: most dossiers need little of the operation, a few need a lot.

Machine-readable: [`operation-breakdown.csv`](operation-breakdown.csv).

| Operation | Mean (s) | SD (s) | Allocation | In paper figure |
|---|---:|---:|---|---|
| `Other (195 operations)` | 920.6 | 593.6 | per-dossier |  |
| `searchEntities` | 671.5 |  | pooled | yes |
| `Non-completing dossiers` | 581.5 |  | pooled |  |
| `processCompositeOperations` | 342.3 | 264.7 | per-dossier |  |
| `updateDossier` | 291.5 | 225.3 | per-dossier | yes |
| `getDossier` | 275.6 | 330.2 | per-dossier |  |
| `updateDossierStatus` | 191.5 | 153.7 | per-dossier |  |
| `updateApplication` | 166.7 | 117.5 | per-dossier |  |
| `getTransferServiceDossier` | 135.6 | 163.2 | per-dossier |  |
| `searchDossiers` | 125.0 | 26.7 | per-dossier |  |
| `processDocumentEvents` | 109.3 |  | pooled | yes |
| `highImpactCalculation` | 100.7 | 170.1 | per-dossier |  |
| `retrieveOverviewTaskData` | 100.2 |  | pooled |  |
| `readDossier` | 99.4 | 92.8 | per-dossier |  |
| `updateStipulationList` | 98.4 | 86.7 | per-dossier |  |
| `recalculateApplication` | 77.0 | 141.5 | per-dossier |  |
| `sendStatusMessage` | 72.4 | 45.1 | per-dossier | yes |
| `assessApplication` | 71.5 | 72.7 | per-dossier |  |
| `checkoutDossier` | 58.2 | 60.9 | per-dossier |  |
| `searchForStipulationTasks` | 53.6 |  | pooled |  |
| `assessStipulations` | 46.3 | 37.8 | per-dossier |  |
| `recalculateLoanPartDuration` | 44.8 | 153.1 | per-dossier | yes |
| `getAttachmentContent` | 42.4 | 36.0 | per-dossier |  |
| `customSearch` | 42.0 | 1.0 | per-dossier |  |
| `sendAutomaticReminders` | 41.7 |  | pooled | yes |
