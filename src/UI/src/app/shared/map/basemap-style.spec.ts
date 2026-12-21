import type { FillExtrusionLayerSpecification, VectorSourceSpecification } from 'maplibre-gl';
import { BasemapSource, SelfHostedBasemap } from '../../core/config/app-config.constants';
import { basemapsAt } from '../../../environments/basemaps';
import {
  BasemapProbe,
  BUILDINGS_3D_MIN_ZOOM,
  resolveBasemap,
  selfHostedStyle,
  selfHostedUrls,
  themedSource,
} from './basemap-style';

const light: SelfHostedBasemap = { kind: 'pmtiles', baseUrl: 'basemap/', flavor: 'white' };
const detailed: SelfHostedBasemap = { ...light, flavor: 'light', buildings3d: true };

describe('self-hosted basemap URLs', () => {
  it('resolves a relative folder against the page, keeping MapLibre placeholders', () => {
    const urls = selfHostedUrls(light, 'https://app.example.org/locatrix/gods-eye');
    expect(urls.archive).toBe('https://app.example.org/locatrix/basemap/basemap.pmtiles');
    expect(urls.glyphs).toBe(
      'https://app.example.org/locatrix/basemap/fonts/{fontstack}/{range}.pbf',
    );
    expect(urls.sprite).toBe('https://app.example.org/locatrix/basemap/sprites/v4/white');
    expect(urls.glyphSample).toBe(
      'https://app.example.org/locatrix/basemap/fonts/Noto%20Sans%20Regular/0-255.pbf',
    );
  });

  it('moves to another host by changing baseUrl only', () => {
    const elsewhere = {
      ...light,
      baseUrl: 'https://tiles.example.net/ro',
      archive: 'ro-2026.pmtiles',
    };
    const urls = selfHostedUrls(elsewhere, 'http://localhost:4210/explore');
    expect(urls.archive).toBe('https://tiles.example.net/ro/ro-2026.pmtiles');
    expect(urls.sprite).toBe('https://tiles.example.net/ro/sprites/v4/white');
  });

  it('rejects a configuration that cannot work', () => {
    expect(() => selfHostedUrls({ ...light, baseUrl: ' ' }, 'http://localhost/')).toThrow(
      /baseUrl/,
    );
    expect(() => selfHostedUrls({ ...light, archive: 'x/y.pmtiles' }, 'http://localhost/')).toThrow(
      /file name/,
    );
    expect(() => selfHostedUrls({ ...light, archive: 'y.mbtiles' }, 'http://localhost/')).toThrow(
      /file name/,
    );
  });
});

describe('self-hosted basemap style', () => {
  const urls = selfHostedUrls(light, 'http://localhost:4210/');

  it('reads the archive through the pmtiles protocol and credits OpenStreetMap', () => {
    const style = selfHostedStyle(light, urls);
    expect(style.glyphs).toBe(urls.glyphs);
    expect(style.sprite).toBe(urls.sprite);
    const source = style.sources['basemap'] as VectorSourceSpecification;
    expect(source.url).toBe('pmtiles://http://localhost:4210/basemap/basemap.pmtiles');
    expect(source.attribution).toContain(
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    );
    // The white flavor has no landcover layer, so no ESA WorldCover credit.
    expect(style.layers.some((l) => l.id === 'landcover')).toBe(false);
    expect(source.attribution).not.toContain('WorldCover');
    expect(
      style.layers.every(
        (l) => l.type === 'background' || ('source' in l && l.source === 'basemap'),
      ),
    ).toBe(true);
    expect(style.layers.some((l) => l.type === 'fill-extrusion')).toBe(false);
  });

  it("draws the area past the archive's edge in the land's colour", () => {
    const style = selfHostedStyle(light, urls);
    const paint = (id: string) => style.layers.find((l) => l.id === id)?.paint as object;
    expect(paint('background')).toEqual({
      'background-color': (paint('earth') as { 'fill-color': string })['fill-color'],
    });
  });

  it('credits ESA WorldCover when the flavor draws landcover', () => {
    const style = selfHostedStyle(detailed, selfHostedUrls(detailed, 'http://localhost/'));
    expect(style.layers.some((l) => l.id === 'landcover')).toBe(true);
    expect((style.sources['basemap'] as VectorSourceSpecification).attribution).toContain(
      'ESA WorldCover</a> (CC BY 4.0)',
    );
  });

  it('extrudes buildings by their height from zoom 14, flat below', () => {
    const style = selfHostedStyle(detailed, selfHostedUrls(detailed, 'http://localhost/'));
    const ids = style.layers.map((l) => l.id);
    const flat = style.layers.find((l) => l.id === 'buildings')!;
    const extruded = style.layers.find(
      (l) => l.id === 'buildings_3d',
    ) as FillExtrusionLayerSpecification;
    expect(ids.indexOf('buildings_3d')).toBe(ids.indexOf('buildings') + 1);
    expect(flat.maxzoom).toBe(BUILDINGS_3D_MIN_ZOOM);
    expect(extruded.minzoom).toBe(BUILDINGS_3D_MIN_ZOOM);
    expect(extruded['source-layer']).toBe('buildings');
    expect(JSON.stringify(extruded.paint?.['fill-extrusion-height'])).toContain('["get","height"]');
    expect(JSON.stringify(extruded.paint?.['fill-extrusion-base'])).toContain(
      '["get","min_height"]',
    );
  });

  it('labels in the configured language', () => {
    const english = JSON.stringify(selfHostedStyle(light, urls).layers);
    const romanian = JSON.stringify(
      selfHostedStyle({ ...light, labelLanguage: 'ro' }, urls).layers,
    );
    expect(english).toContain('name:en');
    expect(romanian).toContain('name:ro');
  });

  it("labels in the build's language unless the source pins one", () => {
    expect(JSON.stringify(selfHostedStyle(light, urls, 'ro').layers)).toContain('name:ro');
    expect(
      JSON.stringify(selfHostedStyle({ ...light, labelLanguage: 'en' }, urls, 'ro').layers),
    ).not.toContain('name:ro');
  });
});

describe('basemap fallback order', () => {
  const [lightOption, detailedOption] = basemapsAt('basemap/');
  const failing =
    (fails: (s: BasemapSource) => boolean): BasemapProbe =>
    (source) =>
      fails(source)
        ? Promise.reject(new Error('HTTP 404'))
        : Promise.resolve(
            source.kind === 'style' ? source.url : { version: 8, sources: {}, layers: [] },
          );

  it('configures the self-hosted archive first and the public style second for both basemaps', () => {
    for (const option of [lightOption, detailedOption]) {
      expect(option.sources.map((s) => s.kind)).toEqual(['pmtiles', 'style']);
    }
    expect(detailedOption.sources[0]).toMatchObject({ buildings3d: true });
  });

  it('uses the self-hosted archive when it answers', async () => {
    const result = await resolveBasemap(
      lightOption.sources,
      failing(() => false),
    );
    expect(result.sourceIndex).toBe(0);
    expect(result.skipped).toEqual([]);
    expect(typeof result.style).toBe('object');
  });

  it('falls back to the public style when the archive is missing', async () => {
    const result = await resolveBasemap(
      lightOption.sources,
      failing((s) => s.kind === 'pmtiles'),
    );
    expect(result.sourceIndex).toBe(1);
    expect(result.style).toBe('https://tiles.openfreemap.org/styles/positron');
    expect(result.skipped).toEqual(['basemap/basemap.pmtiles (white): HTTP 404']);
  });

  it('draws boundaries only when nothing answers, trying each source once', async () => {
    const probe = vi.fn(failing(() => true));
    const result = await resolveBasemap(detailedOption.sources, probe);
    expect(result).toMatchObject({ style: null, sourceIndex: -1 });
    expect(result.skipped).toHaveLength(2);
    expect(probe).toHaveBeenCalledTimes(2);
    expect(await resolveBasemap([], probe)).toMatchObject({ style: null, sourceIndex: -1 });
  });
});

describe('basemap in dark mode (D12)', () => {
  it("draws a self-hosted archive in its flavor's dark counterpart and keeps the public style light", () => {
    const [plain, rich] = basemapsAt('basemap/');
    expect(themedSource(plain.sources[0], 'light')).toBe(plain.sources[0]);
    expect(themedSource(plain.sources[0], 'dark')).toEqual({
      ...plain.sources[0],
      flavor: 'black',
    });
    expect(themedSource(rich.sources[0], 'dark')).toEqual({ ...rich.sources[0], flavor: 'dark' });
    expect(themedSource(rich.sources[1], 'dark')).toBe(rich.sources[1]);
    const dark: SelfHostedBasemap = { ...light, flavor: 'dark' };
    expect(themedSource(dark, 'dark')).toBe(dark);
  });

  it('builds the dark style from the same archive with the dark sprite', () => {
    const source = themedSource(detailed, 'dark') as SelfHostedBasemap;
    const urls = selfHostedUrls(source, 'https://example.org/en/');
    expect(urls.archive).toBe(selfHostedUrls(detailed, 'https://example.org/en/').archive);
    expect(urls.sprite).toBe('https://example.org/en/basemap/sprites/v4/dark');
    const style = selfHostedStyle(source, urls);
    expect(style.layers.some((l) => l.id === 'buildings_3d')).toBe(true);
  });
});
