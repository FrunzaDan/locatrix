import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BasemapOption } from '../../core/config/app-config.constants';
import { BasemapService } from './basemap.service';

/** A PMTiles v3 header for a vector archive (127 bytes; the root directory is empty but present). */
function pmtilesHeader(tileType = 1): ArrayBuffer {
  const bytes = new Uint8Array(16384);
  bytes.set(new TextEncoder().encode('PMTiles'), 0);
  bytes[7] = 3;
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 127, true); // root offset
  view.setUint32(16, 1, true); // root length: one byte, an empty directory
  bytes[97] = 1; // internal compression: none
  bytes[99] = tileType;
  return bytes.buffer;
}

const option: BasemapOption = {
  id: 'light',
  label: 'Light',
  sources: [
    { kind: 'pmtiles', baseUrl: 'basemap/', flavor: 'white' },
    { kind: 'style', url: 'https://tiles.example.org/style.json' },
  ],
};

describe('BasemapService', () => {
  let routes: Record<string, () => Response>;
  let requested: string[];

  beforeEach(() => {
    requested = [];
    routes = {};
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        requested.push(url.replace(document.baseURI, '/'));
        const route = Object.entries(routes).find(([suffix]) => url.endsWith(suffix));
        return Promise.resolve(route ? route[1]() : new Response('', { status: 404 }));
      }),
    );
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => vi.unstubAllGlobals());

  const service = () => TestBed.inject(BasemapService);
  const style = () => new Response(JSON.stringify({ version: 8, sources: {}, layers: [] }));

  it('draws the self-hosted archive when it, its sprite and its fonts answer', async () => {
    routes['basemap.pmtiles'] = () =>
      new Response(pmtilesHeader(), { status: 206, headers: { 'Content-Length': '16384' } });
    routes['sprites/v4/white.json'] = () => new Response('{}');
    routes['0-255.pbf'] = () => new Response(new Uint8Array(1));
    const result = await service().resolve(option);
    expect(result.sourceIndex).toBe(0);
    expect(JSON.stringify(result.style)).toContain('pmtiles://');
    expect(JSON.stringify(result.style)).toContain('name:en');
  });

  it("labels the self-hosted map in the build's language (ADR-0026)", async () => {
    TestBed.configureTestingModule({ providers: [{ provide: LOCALE_ID, useValue: 'ro' }] });
    routes['basemap.pmtiles'] = () =>
      new Response(pmtilesHeader(), { status: 206, headers: { 'Content-Length': '16384' } });
    routes['sprites/v4/white.json'] = () => new Response('{}');
    routes['0-255.pbf'] = () => new Response(new Uint8Array(1));
    const result = await service().resolve(option);
    expect(JSON.stringify(result.style)).toContain('name:ro');
  });

  it('falls back to the style URL after one failed request when the archive is missing', async () => {
    routes['style.json'] = style;
    const result = await service().resolve(option);
    expect(result).toMatchObject({ style: 'https://tiles.example.org/style.json', sourceIndex: 1 });
    expect(requested.filter((u) => u.includes('/basemap/'))).toEqual(['/basemap/basemap.pmtiles']);
  });

  it('treats a host without Range support (whole file, 200) as missing', async () => {
    routes['basemap.pmtiles'] = () =>
      new Response(new Uint8Array(20000), { status: 200, headers: { 'Content-Length': '20000' } });
    routes['style.json'] = style;
    expect((await service().resolve(option)).sourceIndex).toBe(1);
  });

  it('draws boundaries only when nothing answers, and checks each source once per session', async () => {
    const first = await service().resolve(option);
    const again = await service().resolve(option);
    expect(first).toMatchObject({ style: null, sourceIndex: -1 });
    expect(again).toBe(first);
    expect(requested).toEqual(['/basemap/basemap.pmtiles', 'https://tiles.example.org/style.json']);
  });

  it('has no basemap without an option', async () => {
    expect(await service().resolve(undefined)).toMatchObject({ style: null, sourceIndex: -1 });
    expect(requested).toEqual([]);
  });
});
