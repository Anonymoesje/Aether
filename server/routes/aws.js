// Experimental. AWS proxy routes for the AWS-Direct provider.
// POST /api/aws/telemetry, POST /api/aws/ping.

const express = require('express');
const { STSClient, GetCallerIdentityCommand } = require('@aws-sdk/client-sts');
const { fetchAwsTelemetry } = require('../lib/aws-client');

const DEFAULT_WINDOW_SECONDS = 3600;
// Last-resort fallback region. Real callers send `region` in the request
// body, so this only matters for ad-hoc /ping calls without a body.
const DEFAULT_REGION = process.env.AWS_REGION || 'eu-west-1';

function credentialsFromBody(body) {
    const c = body?.credentials;
    if (!c?.accessKeyId || !c?.secretAccessKey) return undefined;
    return {
        accessKeyId:     c.accessKeyId,
        secretAccessKey: c.secretAccessKey,
        ...(c.sessionToken ? { sessionToken: c.sessionToken } : {}),
    };
}

module.exports = function awsRouter() {
    const router = express.Router();

    router.post('/telemetry', async (req, res) => {
        try {
            const { type, identifier, region, windowSeconds } = req.body ?? {};
            const result = await fetchAwsTelemetry({
                type, identifier, region,
                windowSeconds: windowSeconds ?? DEFAULT_WINDOW_SECONDS,
                credentials:   credentialsFromBody(req.body),
            });
            res.json(result);
        } catch (err) {
            console.error('[aws] telemetry failed:', err.message);
            res.status(err.$metadata?.httpStatusCode ?? 500)
               .json({ error: err.message, code: err.name });
        }
    });

    router.post('/ping', async (req, res) => {
        try {
            const region = req.body?.region ?? DEFAULT_REGION;
            const credentials = credentialsFromBody(req.body);
            const sts = new STSClient({ region, ...(credentials ? { credentials } : {}) });
            const id  = await sts.send(new GetCallerIdentityCommand({}));
            res.json({ ok: true, account: id.Account, arn: id.Arn, region });
        } catch (err) {
            console.error('[aws] ping failed:', err.message);
            res.status(err.$metadata?.httpStatusCode ?? 401)
               .json({ ok: false, error: err.message, code: err.name });
        }
    });

    return router;
};
