// Runtime configuration. Safe defaults only. API keys and credentials
// can be entered at runtime in the Credentials tab, which stores them in
// the browser.
const config = {
    profile: "example",

    branding: {
        // Profile branding is used by default. Override here if needed.
    },

    region: { id: "eu-west-1", location: "Dublin, Ireland" },

    serverUrl: "http://localhost:3001",

    aws: {
        defaultRegion: "eu-west-1",
        windowSeconds: 3600,
    },

    // Endpoint for the PoC Lambda telemetry provider, if you deploy one.
    apiGatewayUrl: "",
    apiKey:        "",

    // Electricity Maps, used for live grid intensity in the carbon model
    // and for the Carbon Map tab. Without a key the map falls back to
    // static annual averages.
    electricityMaps: {
        apiKey: "",
        zone:   "NL",
    },
};

if (typeof window !== "undefined") window.config = config;
if (typeof module !== "undefined") module.exports = config;
