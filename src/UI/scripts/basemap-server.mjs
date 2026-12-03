// Serves the self-hosted basemap folder (data/basemap, written by `Locatrix.Cli basemap`) on localhost, the way any
// static host for it must (ADR-0019): single Range requests answered with 206, files never re-compressed, an ETag,
// CORS for pages on another origin (including the Range request header), 404 for anything missing.
// `ng serve` proxies /basemap to it (proxy.conf.mjs), so the 0.9 GB archive is never copied into a build.
//   node scripts/basemap-server.mjs <folder> [port=4211]
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? '../../data/basemap');
const port = Number(process.argv[3] ?? 4211);
const types = {
  '.pmtiles': 'application/vnd.pmtiles',
  '.pbf': 'application/x-protobuf',
  '.json': 'application/json',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'Range, If-Match, If-None-Match',
  'access-control-expose-headers': 'Accept-Ranges, Content-Length, Content-Range, ETag',
};

createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { ...cors, 'access-control-allow-methods': 'GET, HEAD', 'access-control-max-age': '86400' }).end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, cors).end();
    return;
  }
  const urlPath = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  const file = resolve(join(root, urlPath));
  if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile() || file.endsWith('.part')) {
    res.writeHead(404, cors).end();
    return;
  }
  const { size, mtimeMs } = statSync(file);
  const headers = {
    ...cors,
    'content-type': types[extname(file)] ?? 'application/octet-stream',
    'accept-ranges': 'bytes',
    etag: `"${size.toString(16)}-${Math.floor(mtimeMs).toString(16)}"`,
    // Re-validate: the archive is replaced in place when it is rebuilt (a CDN would version the file name instead).
    'cache-control': 'public, max-age=0, must-revalidate',
  };
  if (req.headers['if-none-match'] === headers.etag && !req.headers.range) {
    res.writeHead(304, headers).end();
    return;
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || end < start) {
      res.writeHead(416, { ...cors, 'content-range': `bytes */${size}` }).end();
      return;
    }
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      createReadStream(file, { start, end }).pipe(res);
    }
    return;
  }
  res.writeHead(200, { ...headers, 'content-length': size });
  if (req.method === 'HEAD') {
    res.end();
  } else {
    createReadStream(file).pipe(res);
  }
}).listen(port, '127.0.0.1', () => {
  const archive = join(root, 'basemap.pmtiles');
  console.log(
    `Basemap server: ${root} on http://localhost:${port}` +
      (existsSync(archive) ? '' : ' (no basemap.pmtiles yet: the app falls back; run the "basemap" CLI command)'),
  );
});
