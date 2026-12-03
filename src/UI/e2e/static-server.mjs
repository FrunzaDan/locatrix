// Serves the production build for the e2e suite the way a host must (ADR-0026): one folder per language (en/, ro/)
// with its own SPA fallback to its index.html, the shared data/ once, and the root index.html for every other
// address without an extension (it sends `/` and old links such as /gods-eye?place=… to /<language>/…). A missing
// asset or data file answers 404 (so a missing artifact fails the test instead of returning a page). Answers single
// range requests with 206 like a static host does: PMTiles archives are read that way (ADR-0016).
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';

const root = resolve(process.argv[2]);
const port = Number(process.argv[3] ?? 4400);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.geojson': 'application/geo+json',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.pmtiles': 'application/vnd.pmtiles',
};

if (!existsSync(join(root, 'index.html'))) {
  console.error(`No production build in ${root}. Run "npm run build" first.`);
  process.exit(1);
}

const isFile = (file) => existsSync(file) && statSync(file).isFile();
/** A language folder: a top-level folder with its own index.html (en/, ro/; data/ has none). */
const isLanguage = (segment) => segment !== '' && isFile(join(root, segment, 'index.html'));

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const urlPath = decodeURIComponent(url.pathname);
  let file = resolve(join(root, urlPath));
  if (file !== root && !file.startsWith(root + sep)) {
    res.writeHead(403).end();
    return;
  }
  const [, first = '', ...rest] = urlPath.split('/');
  if (isLanguage(first) && rest.length === 0) {
    // "/ro" → "/ro/", so the page's relative base works.
    res.writeHead(301, { location: `/${first}/${url.search}` }).end();
    return;
  }
  if (!isFile(file)) {
    if (extname(urlPath)) {
      res.writeHead(404).end();
      return;
    }
    // The language's own SPA fallback, else the root page (no language yet, or an old link).
    file = isLanguage(first) ? join(root, first, 'index.html') : join(root, 'index.html');
  }
  const type = types[extname(file)] ?? 'application/octet-stream';
  const size = statSync(file).size;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (range && (range[1] || range[2])) {
    // "start-end", "start-" or the last "-n" bytes.
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || end < start) {
      res.writeHead(416, { 'content-range': `bytes */${size}` }).end();
      return;
    }
    res.writeHead(206, {
      'content-type': type,
      'accept-ranges': 'bytes',
      'content-range': `bytes ${start}-${end}/${size}`,
      'content-length': end - start + 1,
    });
    createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': size });
  createReadStream(file).pipe(res);
}).listen(port, () => console.log(`e2e static server: ${root} on http://localhost:${port}`));
