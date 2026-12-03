// Dev server proxy (angular.json → serve.options.proxyConfig): /basemap/* goes to the basemap server that run.sh
// starts (scripts/basemap-server.mjs, data/basemap), so `ng serve` never copies the archive into the build.
// When nothing listens there, the probe fails once and the app falls back to the public basemap (ADR-0019).
export default {
  '/basemap': {
    target: `http://127.0.0.1:${process.env['BASEMAP_PORT'] ?? 4211}`,
    pathRewrite: { '^/basemap': '' },
  },
};
