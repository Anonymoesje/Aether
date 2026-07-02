/**
 * SAM Local orchestrator is a mirror of the Terraform orchestrator for local
 * `sam local start-api` runs. Returns raw execution duration only, carbon modelling lives in the browser (src/).
 * Consumed by src/telemetry/sam-local.js at http://127.0.0.1:3000/dev.
 */
const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");

const clientConfig = { region: process.env.AWS_REGION || "eu-north-1" };
if (process.env.LOCAL_LAMBDA_ENDPOINT) clientConfig.endpoint = process.env.LOCAL_LAMBDA_ENDPOINT;
const lambda = new LambdaClient(clientConfig);

exports.handler = async (event) => {
    if (event.requestContext?.http?.method === 'OPTIONS' || event.httpMethod === 'OPTIONS') {
        return { statusCode: 204, headers: corsHeaders() };
    }

    try {
        const startRtt = Date.now();
        const { Payload } = await lambda.send(new InvokeCommand({
            FunctionName:   process.env.AGENT_FUNCTION_NAME,
            InvocationType: "RequestResponse",
            Payload: JSON.stringify(typeof event.body === 'string' ? JSON.parse(event.body) : event.body || {}),
        }));

        const rttMs        = Date.now() - startRtt;
        const agentPayload = JSON.parse(new TextDecoder().decode(Payload));
        const agentData    = agentPayload.body ?? {};
        const durationMs   = agentData.telemetry?.execution_time_ms ?? rttMs;

        return {
            statusCode: 200,
            headers:    corsHeaders(),
            body: JSON.stringify({
                result: agentData.result,
                telemetry: { execution_ms: durationMs, rtt_ms: rttMs },
            }),
        };
    } catch (error) {
        return {
            statusCode: 500,
            headers:    corsHeaders(),
            body:       JSON.stringify({ error: error.message }),
        };
    }
};

function corsHeaders() {
    return {
        "Access-Control-Allow-Origin":  "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, x-api-key",
        "Content-Type":                 "application/json",
    };
}
