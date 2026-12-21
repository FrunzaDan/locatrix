// The part of the host rules (Documentation/Hosting.md) that Cloudflare's static assets do not do themselves. It runs
// only for .pmtiles files (`run_worker_first` in wrangler.jsonc) and for addresses that match no file; everything
// else is served as a static asset, which is free and not counted as a Worker request.
//   1. Range on .pmtiles: static assets answer 200 with the whole file, and the map reads tiles by byte range (ADR-0016).
//   2. Deep links: /ro/places/<id> serves the index.html of its language folder (ADR-0026), a missing file is a 404.
// `_headers` rules do not reach a Worker's answers, so the two headers they need are set here.

const BLOCK = 256 * 1024;

export default {
  /** @param {Request} request @param {{ ASSETS: { fetch: typeof fetch } }} env */
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.endsWith('.pmtiles')) return tiles(request, env);
    const lastSegment = pathname.slice(pathname.lastIndexOf('/') + 1);
    return lastSegment.includes('.') ? env.ASSETS.fetch(request) : page(request, env);
  },
};

/** The start page of the address's language folder; the root page (it adds the language) for any other address. */
async function page(request, env) {
  const [, first, second] = new URL(request.url).pathname.split('/');
  const start = (path) => env.ASSETS.fetch(new Request(new URL(path, request.url), request));
  let answer = first ? await start(`/${first}/`) : undefined;
  const inLanguage = answer !== undefined && (answer.ok || answer.status === 304);
  if (!inLanguage) answer = await start('/');
  const framing = inLanguage && second === 'embed' ? '*' : "'self'";
  return withHeaders(answer, {
    'Cache-Control': 'no-cache',
    'Content-Security-Policy': `frame-ancestors ${framing}`,
  });
}

/**
 * A tile archive: the asked bytes as 206. A request without one plain range, or with an If-Range that names another
 * version, gets the whole file.
 */
async function tiles(request, env) {
  const headers = new Headers(request.headers);
  for (const name of ['Range', 'If-Range']) headers.delete(name);
  const file = await env.ASSETS.fetch(new Request(request.url, { method: request.method, headers }));
  if (file.status !== 200) return file;
  const common = {
    'Accept-Ranges': 'bytes',
    // no-transform: compressed bytes would break the ranges.
    'Cache-Control': 'no-cache, no-transform',
    'Content-Type': 'application/vnd.pmtiles',
  };
  const asked = request.method === 'GET' ? parseRange(request.headers.get('Range')) : undefined;
  const ifRange = request.headers.get('If-Range');
  if (!asked || (ifRange !== null && ifRange !== file.headers.get('ETag'))) {
    return withHeaders(file, common);
  }
  const { bytes, start, size } = await readRange(file.body, asked);
  if (bytes === undefined) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  return withHeaders(new Response(bytes, { status: 206, headers: file.headers }), {
    ...common,
    'Content-Length': String(bytes.length),
    'Content-Range': `bytes ${start}-${start + bytes.length - 1}/${size}`,
  });
}

/** "bytes=5-9" → { first: 5, last: 9 }, "bytes=5-" → { first: 5 }, "bytes=-9" → { last: 9 }; anything else undefined. */
export function parseRange(header) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match || (match[1] === '' && match[2] === '')) return undefined;
  const first = match[1] === '' ? undefined : Number(match[1]);
  const last = match[2] === '' ? undefined : Number(match[2]);
  return first !== undefined && last !== undefined && last < first ? undefined : { first, last };
}

/**
 * An archive's size, from the offset and length of its four sections in the 127-byte PMTiles v3 header: the assets
 * binding sends no Content-Length, and a 206 must name the size.
 */
export function archiveSize(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 127 || new TextDecoder().decode(bytes.subarray(0, 7)) !== 'PMTiles') {
    throw new Error('Not a PMTiles archive');
  }
  const ends = [8, 24, 40, 56].map((at) => view.getBigUint64(at, true) + view.getBigUint64(at + 8, true));
  return Number(ends.reduce((a, b) => (a > b ? a : b)));
}

/**
 * Reads up to the end of the range and keeps only its bytes: a map asks for many tiles at once, and an isolate has
 * 128 MB. Big blocks, because each read costs CPU time (10 ms a request on the free plan).
 */
async function readRange(body, { first, last }) {
  const reader = body.getReader({ mode: 'byob' });
  let size, start, end, bytes;
  let block = new Uint8Array(BLOCK);
  let offset = 0;
  do {
    const { done, value } = await reader.read(block, { min: BLOCK });
    if (offset === 0) {
      size = archiveSize(value ?? new Uint8Array());
      start = first ?? Math.max(0, size - last);
      end = first === undefined ? size - 1 : Math.min(last ?? size - 1, size - 1);
      if (start > end) break;
      bytes = new Uint8Array(end - start + 1);
    }
    const from = Math.max(start - offset, 0);
    const to = Math.min(end + 1 - offset, value?.length ?? 0);
    if (from < to) bytes.set(value.subarray(from, to), offset + from - start);
    offset += value?.length ?? 0;
    if (done && offset <= end) throw new Error(`The archive ended at byte ${offset} of ${size}`);
    if (value) block = new Uint8Array(value.buffer);
  } while (offset <= end);
  await reader.cancel();
  return { bytes, start, size };
}

function withHeaders(response, headers) {
  const answer = new Response(response.body, response);
  for (const [name, value] of Object.entries(headers)) answer.headers.set(name, value);
  return answer;
}
