// Serves the production build for the e2e suite the way a host must (ADR-0026): one folder per language (en/, ro/)
// with its own SPA fallback to its index.html, the shared data/ once, and the root index.html for every other
// address without an extension (it sends `/` and old links such as /gods-eye?place=… to /<language>/…). A missing
// asset or data file answers 404 (so a missing artifact fails the test instead of returning a page). Answers single
// range requests with 206 like a static host does: PMTiles archives are read that way (ADR-0016).
//   node e2e/static-server.mjs <dir> [port] [--headers <file>] [--compress]
// Options (off by default, so the e2e suite sees the plain server): `--headers <file>` applies the rules of a
// `_headers` file (Netlify / Cloudflare Pages style, see Documentation/Hosting.md) and `--compress` answers text files
// with brotli or gzip when the client accepts it (never .pmtiles, never a Range request). Together they let
// tools/host/check-host.sh run green against this server.
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const args = process.argv.slice(2);
const flagValue = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const positional = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--headers');
const root = resolve(positional[0]);
const port = Number(positional[1] ?? 4400);
const headersFile = flagValue('--headers');
const compress = args.includes('--compress');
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

/**
 * Rules of a `_headers` file: an unindented line is a path pattern (`*` matches anything, `:name` one segment), the
 * indented lines under it are `Name: value` headers, or `! Name` to drop a header an earlier rule set. Every matching
 * rule applies in file order; a repeated header is joined with ", " (what Netlify and Cloudflare Pages do).
 */
function parseHeaders(text) {
  const rules = [];
  for (const raw of text.split(/\r?\n/)) {
    if (raw.trim() === '' || raw.trim().startsWith('#')) continue;
    if (/^\s/.test(raw)) {
      rules.at(-1)?.lines.push(raw.trim());
    } else {
      const source = raw
        .trim()
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/:[A-Za-z_]+/g, '[^/]+');
      rules.push({ pattern: new RegExp(`^${source}$`), lines: [] });
    }
  }
  return rules;
}
const headerRules = headersFile ? parseHeaders(readFileSync(headersFile, 'utf8')) : [];
function extraHeaders(urlPath) {
  const out = new Map();
  for (const rule of headerRules.filter((r) => r.pattern.test(urlPath))) {
    for (const line of rule.lines) {
      if (line.startsWith('!')) {
        out.delete(line.slice(1).trim().toLowerCase());
        continue;
      }
      const at = line.indexOf(':');
      const name = line.slice(0, at).trim().toLowerCase();
      const value = line.slice(at + 1).trim();
      out.set(name, out.has(name) ? `${out.get(name)}, ${value}` : value);
    }
  }
  return out;
}
const compressible = new Set(['.html', '.js', '.mjs', '.css', '.json', '.geojson', '.svg']);
const compressed = new Map();
/** The file's bytes in the best encoding the client accepts, cached (on-the-fly compression of a big file is slow). */
function encoded(file, accept) {
  const encoding = /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : undefined;
  if (!encoding) return undefined;
  const key = `${encoding}:${file}`;
  if (!compressed.has(key)) {
    const bytes = readFileSync(file);
    compressed.set(
      key,
      encoding === 'br'
        ? brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } })
        : gzipSync(bytes),
    );
  }
  return { encoding, body: compressed.get(key) };
}

const isFile = (file) => existsSync(file) && statSync(file).isFile();
/** A language folder: a top-level folder with its own index.html (en/, ro/; data/ has none). */
const isLanguage = (segment) => segment !== '' && isFile(join(root, segment, 'index.html'));

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const urlPath = decodeURIComponent(url.pathname);
  for (const [name, value] of extraHeaders(urlPath)) res.setHeader(name, value);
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
  const packed =
    compress && compressible.has(extname(file))
      ? encoded(file, String(req.headers['accept-encoding'] ?? ''))
      : undefined;
  if (packed) {
    res.writeHead(200, {
      'content-type': type,
      'content-encoding': packed.encoding,
      vary: 'Accept-Encoding',
      'content-length': packed.body.length,
    });
    res.end(packed.body);
    return;
  }
  res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': size });
  createReadStream(file).pipe(res);
}).listen(port, () => console.log(`e2e static server: ${root} on http://localhost:${port}`));
