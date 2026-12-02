# Compute time per operation

Mean compute time per completed dossier in seconds, 24-month window (July 2024 to July 2026), 32,007 completed dossiers.

- per-dossier: attributed to the dossier it belongs to.
- pooled: no dossier identifier, spread evenly over all completed dossiers, so no standard deviation.
- Non-completing dossiers: work of dossiers that never complete, spread over the completed ones.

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
