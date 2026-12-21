// The Worker's answers over a stand-in for the assets binding: node --test tools/host/cloudflare/worker-tests.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker, { archiveSize, parseRange } from './worker.mjs';

/** A PMTiles v3 archive of `size` bytes: a header whose tile section ends at the file's end, then a byte pattern. */
function archive(size) {
  const bytes = Uint8Array.from({ length: size }, (_, i) => i % 251);
  bytes.set(new TextEncoder().encode('PMTiles\x03'));
  const view = new DataView(bytes.buffer);
  [[127, 10], [137, 10], [147, 0], [147, size - 147]].forEach(([offset, length], i) => {
    view.setBigUint64(8 + i * 16, BigInt(offset), true);
    view.setBigUint64(16 + i * 16, BigInt(length), true);
  });
  return bytes;
}

const BIG = archive(700_000); // more than two of the Worker's blocks
const files = {
  '/': 'root',
  '/en/': 'english',
  '/ro/': 'romanian',
  '/data/a.pmtiles': BIG,
  '/data/bad.pmtiles': 'not an archive, but long enough to hold a header'.repeat(5),
};
// Like the real binding: no Content-Length, an ETag, a byte stream in small chunks.
const ASSETS = {
  async fetch(request) {
    const file = files[new URL(request.url).pathname];
    if (file === undefined) return new Response(null, { status: 404 });
    if (request.headers.get('If-None-Match') === '"v1"') return new Response(null, { status: 304 });
    const bytes = typeof file === 'string' ? new TextEncoder().encode(file) : file;
    let at = 0;
    const body = new ReadableStream({
      type: 'bytes',
      pull(controller) {
        if (at < bytes.length) controller.enqueue(bytes.slice(at, (at += 4096)));
        else {
          controller.close();
          controller.byobRequest?.respond(0);
        }
      },
    });
    return new Response(request.method === 'HEAD' ? null : body, { headers: { ETag: '"v1"' } });
  },
};
const get = (path, headers = {}, method = 'GET') =>
  worker.fetch(new Request(`https://example.org${path}`, { headers, method }), { ASSETS });

for (const [range, start, end] of [
  ['bytes=0-99', 0, 99],
  ['bytes=262100-262200', 262_100, 262_200], // across two blocks
  ['bytes=300000-', 300_000, 699_999],
  ['bytes=699990-900000', 699_990, 699_999],
  ['bytes=-1000', 699_000, 699_999],
  ['bytes=-900000', 0, 699_999],
]) {
  test(`${range} answers 206 with exactly those bytes`, async () => {
    const answer = await get('/data/a.pmtiles', { Range: range });
    assert.equal(answer.status, 206);
    assert.equal(answer.headers.get('Content-Range'), `bytes ${start}-${end}/700000`);
    assert.equal(answer.headers.get('Content-Length'), String(end - start + 1));
    assert.deepEqual(new Uint8Array(await answer.arrayBuffer()), BIG.slice(start, end + 1));
  });
}

test('a range past the end answers 416 with the size', async () => {
  const answer = await get('/data/a.pmtiles', { Range: 'bytes=700000-' });
  assert.equal(answer.status, 416);
  assert.equal(answer.headers.get('Content-Range'), 'bytes */700000');
});

test('the whole archive without a range or with an If-Range of another version', async () => {
  for (const headers of [{}, { Range: 'bytes=0-9', 'If-Range': '"v0"' }]) {
    const answer = await get('/data/a.pmtiles', headers);
    assert.equal(answer.status, 200);
    assert.equal((await answer.arrayBuffer()).byteLength, 700_000);
  }
  assert.equal((await get('/data/a.pmtiles', { Range: 'bytes=0-9', 'If-Range': '"v1"' })).status, 206);
});

test('an unchanged archive is 304, a missing one 404, HEAD has no body', async () => {
  assert.equal((await get('/data/a.pmtiles', { 'If-None-Match': '"v1"', Range: 'bytes=0-9' })).status, 304);
  assert.equal((await get('/data/none.pmtiles', { Range: 'bytes=0-9' })).status, 404);
  const head = await get('/data/a.pmtiles', { Range: 'bytes=0-9' }, 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('Accept-Ranges'), 'bytes');
});

test('a file that is no PMTiles archive fails loudly', async () => {
  await assert.rejects(get('/data/bad.pmtiles', { Range: 'bytes=0-9' }), /Not a PMTiles archive/);
  assert.throws(() => archiveSize(new Uint8Array(10)), /Not a PMTiles archive/);
});

test('parseRange ignores what is not one byte range', () => {
  for (const header of [null, 'bytes=-', 'bytes=9-5', 'bytes=0-1,5-6', 'items=0-1']) {
    assert.equal(parseRange(header), undefined);
  }
});

test('deep links serve their language, other addresses the root page, missing files a 404', async () => {
  for (const [path, body, framing] of [
    ['/ro/places/RO_1', 'romanian', "'self'"],
    ['/en/explore?x=1', 'english', "'self'"],
    ['/ro/embed/map', 'romanian', '*'],
    ['/explore', 'root', "'self'"],
    ['/data/foo', 'root', "'self'"],
    ['/embed/map', 'root', "'self'"],
  ]) {
    const answer = await get(path);
    assert.equal(answer.status, 200, path);
    assert.equal(await answer.text(), body, path);
    assert.equal(answer.headers.get('Content-Security-Policy'), `frame-ancestors ${framing}`, path);
    assert.equal(answer.headers.get('Cache-Control'), 'no-cache', path);
  }
  assert.equal((await get('/data/none.json')).status, 404);
});
