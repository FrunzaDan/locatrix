// Dev server proxy (angular.json → serve.options.proxyConfig) for `ng serve` (English, http://localhost:4210/en/).
// /basemap/* goes to the basemap server that run.sh starts (scripts/basemap-server.mjs, data/basemap), so `ng serve`
// never copies the archive into the build; the app reads it as ../basemap/ from /en/ and /ro/ alike (ADR-0019,
// ADR-0026). When nothing listens there, the probe fails once and the app falls back to the public basemap.
// /ro/* goes to the Romanian dev server (`npm run start:ro`, port 4212, proxy.ro.conf.mjs), so the language switch
// works in development when both run (`./run.sh --lang all`); without it the link answers with a proxy error.
export const basemap = {
  '/basemap': {
    target: `http://127.0.0.1:${process.env['BASEMAP_PORT'] ?? 4211}`,
    pathRewrite: { '^/basemap': '' },
  },
};

export default {
  ...basemap,
  '/ro/': { target: 'http://127.0.0.1:4212' },
};
