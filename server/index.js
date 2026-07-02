// Static file server plus AWS and Electricity Maps proxies.
require('dotenv').config();

const express = require('express');
const cors    = require('cors');
const path    = require('path');
const awsRouter             = require('./routes/aws');
const electricityMapsRouter = require('./routes/electricity-maps');

const PORT = process.env.PORT || 3001;
const app  = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, '..')));
app.use('/api/aws', awsRouter());
app.use('/api/electricity-maps', electricityMapsRouter());

app.get('/api/health', (_req, res) => {
    res.json({
        status: 'ok',
        defaultRegion: process.env.AWS_REGION ?? null,
        hasDefaultCreds: Boolean(
            process.env.AWS_ACCESS_KEY_ID
            || process.env.AWS_PROFILE
            || process.env.AWS_WEB_IDENTITY_TOKEN_FILE,
        ),
        uptime: process.uptime(),
    });
});

app.use((err, _req, res, _next) => {
    console.error(`[error] ${err.message}`);
    res.status(err.status || 500).json({ error: err.message });
});

app.listen(PORT, () => {
    console.log(`[server] Aether Workbench listening on http://localhost:${PORT}`);
});
