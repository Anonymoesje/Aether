// Telemetry provider manifest. Each import registers one provider in the
// TelemetryRegistry. Static is the reference implementation the workbench
// is validated against. The others are experimental integrations and can
// be removed by deleting the file and its line here.
import './static.js';
import './mock.js';
import './aws-direct.js';
import './poc-lambda.js';
import './sam-local.js';
