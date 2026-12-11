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

/**
 * A language route to the other language's dev server. When that server is not running (the default `./run.sh` starts
 * one language), the proxy answers a small page that says so, instead of Vite's empty 502. Development only.
 * The target is `localhost`, not 127.0.0.1: `ng serve` binds `localhost`, which Node resolves to IPv6 ::1 on macOS,
 * so 127.0.0.1 is refused even while the other server runs.
 */
export function otherLanguage(path, port, backPath, otherName) {
  return {
    [path]: {
      target: `http://localhost:${port}`,
      configure: (proxy) => {
        proxy.on('error', (_error, _request, response) => {
          if (!response || typeof response.writeHead !== 'function' || response.headersSent) {
            return;
          }
          response.writeHead(502, { 'Content-Type': 'text/html; charset=utf-8' });
          response.end(
            `<!doctype html><html lang="en"><meta charset="utf-8"><title>${otherName} is not running</title>` +
              `<body style="font-family:system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1rem">` +
              `<h1>The ${otherName} dev server is not running</h1>` +
              `<p>Only one language is served by default. To switch language while developing, start both with ` +
              `<code>./run.sh --lang all</code>.</p>` +
              `<p><a href="${backPath}">Back to the running language</a></p></body></html>`,
          );
        });
      },
    },
  };
}

export default {
  ...basemap,
  ...otherLanguage('/ro/', 4212, '/en/', 'Romanian'),
};
