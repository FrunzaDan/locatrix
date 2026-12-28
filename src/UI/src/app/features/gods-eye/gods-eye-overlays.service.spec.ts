import { getDebugNode } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatTooltip } from '@angular/material/tooltip';
import { Licence } from '../../interfaces/catalog';
import { FakeDataSource, testCatalog, testOverlay } from '../../testing/fake-data-source';
import {
  FiresDataSource,
  OverlayDataSource,
  TiledOverlayDataSource,
} from '../../testing/gods-eye-overlay-data';
import { openGodsEye } from '../../testing/gods-eye-page';
import { GodsEyeOverlays } from './gods-eye-overlays.service';
import { GodsEyeSelection } from './gods-eye-selection.service';
import { GodsEyeViewport } from './gods-eye-viewport.service';
import { OTHER_COLOR } from '../../shared/map/overlay-format';
import { SEQUENTIAL } from '../../core/theme/palette';

// God's Eye overlays (GodsEyeOverlays, the overlay list): switches, legends, years, downloads, tiles, the card.

/** Weather stations whose mean temperature is rated against a test limit of 10 °C. */
class RatedOverlayDataSource extends FakeDataSource {
  constructor() {
    const base = testOverlay();
    super({
      ...testCatalog(),
      overlays: [
        testOverlay({
          properties: base.properties.map((p) =>
            p.id === 'meanTemp'
              ? {
                  ...p,
                  bands: [
                    { upTo: 10, rating: 'good', label: 'Within the test limit' },
                    { rating: 'poor', label: 'Above the test limit' },
                  ],
                }
              : p,
          ),
          style: { ...base.style, measures: ['meanTemp'] },
        }),
      ],
    });
  }
}

describe("God's Eye overlays", () => {
  const panel = (el: HTMLElement) => el.querySelector<HTMLElement>('.layers')!;

  it('lists every catalog overlay and keeps the ones switched on in the URL', async () => {
    const { el, router } = await openGodsEye(
      '/gods-eye?overlays=xx-stations,nope',
      new OverlayDataSource(),
    );
    const text = panel(el).textContent ?? '';
    expect(text).toContain('Weather stations');
    expect(text).toContain('Earthquakes');
    expect(text).toContain('2025 · 2 points');
    expect(text).toContain('Synoptic');
    expect(text).toContain('Not stated');
    expect(router.parseUrl(router.url).queryParamMap.get('overlays')).toBe('xx-stations');
  });

  it('describes each overlay to keyboard, touch and screen reader users, not in a title', async () => {
    const { el } = await openGodsEye('/gods-eye', new OverlayDataSource());
    const toggle = panel(el).querySelector<HTMLElement>('.overlay-item mat-slide-toggle')!;
    expect(toggle.getAttribute('title')).toBeNull();
    const button = toggle.querySelector<HTMLButtonElement>('button')!;
    const about = el.querySelector(`#${button.getAttribute('aria-describedby')}`);
    expect(about?.textContent?.trim()).toBe(testOverlay().description);
    const info = panel(el).querySelector<HTMLButtonElement>(
      'button[aria-label="About Weather stations"]',
    )!;
    expect(getDebugNode(info)!.injector.get(MatTooltip).message).toBe(testOverlay().description);
  });

  it('switches an overlay on from its toggle, with its legend, status and attribution', async () => {
    const { el, router, stable } = await openGodsEye('/gods-eye', new OverlayDataSource());
    const toggle = [
      ...panel(el).querySelectorAll<HTMLButtonElement>('mat-slide-toggle button'),
    ].find((b) => b.closest('mat-slide-toggle')?.textContent?.includes('Earthquakes'))!;
    toggle.click();
    await stable();
    const text = panel(el).textContent ?? '';
    expect(router.parseUrl(router.url).queryParamMap.get('overlays')).toBe('xx-quakes');
    expect(text).toContain('1973–2026 · 2 points');
    expect(text).toContain('Partial');
    // The status says what it means in words, not in a hover-only title.
    expect(text).toContain('Some source records could not be used; see the update report.');
    expect(panel(el).querySelector('lx-status-tag[title]')).toBeNull();
    // Size legend: sample magnitudes 3, 5 and 8 → formatted with the property's decimals.
    expect(text).toContain('3.0');
    expect(text).toContain('Source: Test office');
  });

  it('shows everything published about a deep-linked feature, saying what is missing', async () => {
    const { el } = await openGodsEye(
      '/gods-eye?overlays=xx-stations&feature=xx-stations/s1',
      new OverlayDataSource(),
    );
    const card = el.querySelector<HTMLElement>('[aria-label="Map feature details"]')!;
    expect(card.querySelector('h2')?.textContent).toContain('Hilltop');
    expect(card.textContent).toContain('Synoptic');
    expect(card.textContent).toContain('9.8 °C');
    expect(card.textContent).toContain('1 Jan 1961');
    expect(card.querySelector('a[href="https://example.org/s1"]')?.textContent).toContain('Open');
    expect(card.textContent).toContain('Computed by the test from daily values.');
    expect(card.textContent).toContain('Source: Test office');
    TestBed.resetTestingModule();

    const valley = await openGodsEye(
      '/gods-eye?overlays=xx-stations&feature=xx-stations/s2',
      new OverlayDataSource(),
    );
    const missing = valley.el.querySelector('[aria-label="Map feature details"]')!;
    expect(missing.textContent).toContain('Not available');
  });

  it('drops a feature of an overlay that is not switched on', async () => {
    const { el, router } = await openGodsEye(
      '/gods-eye?feature=xx-stations/s1',
      new OverlayDataSource(),
    );
    expect(el.querySelector('[aria-label="Map feature details"]')).toBeNull();
    expect(router.parseUrl(router.url).queryParamMap.get('feature')).toBeNull();
  });

  it('colours an overlay by a declared measure from the URL, with its classes and missing values', async () => {
    const { el, router } = await openGodsEye(
      '/gods-eye?overlays=xx-stations,xx-quakes&measures=xx-quakes:meanTemp,xx-stations:meanTemp',
      new OverlayDataSource(),
    );
    const legend = panel(el).querySelector<HTMLElement>('[aria-label="Mean temperature legend"]')!;
    expect(legend.textContent).toContain('9.8 °C');
    expect(legend.textContent).toContain('No value (1)');
    expect(panel(el).textContent).not.toContain('Synoptic');
    // Earthquakes declare no measures, so only the stations' choice stays in the URL.
    expect(router.parseUrl(router.url).queryParamMap.get('measures')).toBe('xx-stations:meanTemp');
  });

  it('rates a measure that declares bands, in the legend, the tooltip text and the card', async () => {
    const { el } = await openGodsEye(
      '/gods-eye?overlays=xx-stations&measures=xx-stations:meanTemp&feature=xx-stations/s1',
      new RatedOverlayDataSource(),
    );
    const legend = panel(el).querySelector<HTMLElement>('[aria-label="Mean temperature legend"]')!;
    const items = [...legend.querySelectorAll('li')].map((li) =>
      li.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(items).toEqual([
      'Within the test limit · Up to 10 °C (1)',
      'Above the test limit · Over 10 °C (0)',
      'No value (1)',
    ]);
    expect(legend.querySelectorAll('lx-icon').length).toBe(2);
    expect(panel(el).textContent).not.toContain('same number of');
    const card = el.querySelector<HTMLElement>('[aria-label="Map feature details"]')!;
    expect(card.textContent).toContain('9.8 °C');
    expect(card.textContent).toContain('Within the test limit');
  });

  it('switches between categories and a measure from the "Colour by" select', async () => {
    const { el, router, stable } = await openGodsEye(
      '/gods-eye?overlays=xx-stations',
      new OverlayDataSource(),
    );
    const select = () => panel(el).querySelector<HTMLElement>('.overlay-color-by mat-select')!;
    const choose = async (label: string) => {
      select().click();
      await stable();
      [...document.querySelectorAll<HTMLElement>('mat-option')]
        .find((o) => o.textContent?.trim() === label)!
        .click();
      await stable();
    };
    expect(select().textContent).toContain('Station type');

    await choose('Mean temperature');
    expect(router.parseUrl(router.url).queryParamMap.get('measures')).toBe('xx-stations:meanTemp');
    expect(panel(el).querySelector('[aria-label="Mean temperature legend"]')).not.toBeNull();

    await choose('Station type');
    expect(router.parseUrl(router.url).queryParamMap.get('measures')).toBeNull();
    expect(panel(el).textContent).toContain('Synoptic');
  });

  it('shows an overlay by year one year at a time, the latest by default, and keeps another in otime', async () => {
    // ADR-0045: the stations' "since" date stands in for a detection date; the period gives the years.
    const timed = testOverlay({
      period: '1960–1961',
      time: { property: 'since', resolution: 'year' },
    });
    const source = new FakeDataSource({ ...testCatalog(), overlays: [timed] });
    const latest = await openGodsEye('/gods-eye?overlays=xx-stations', source);
    const layer = () =>
      latest
        .map()
        .featureLayers()
        .find((l) => l.id === 'xx-stations');
    expect(layer()?.filter).toEqual({ property: 'since', prefix: '1961' });
    expect(panel(latest.el).textContent).toContain('1961 · 1 in this year');
    expect(latest.router.parseUrl(latest.router.url).queryParamMap.get('otime')).toBeNull();
    expect(panel(latest.el).querySelector('lx-overlay-time')).not.toBeNull();

    (panel(latest.el).querySelector('lx-overlay-time button.back') as HTMLButtonElement).click();
    await latest.stable();
    expect(layer()?.filter).toEqual({ property: 'since', prefix: '1960' });
    expect(panel(latest.el).textContent).toContain('1960 · 0 in this year');
    expect(latest.router.parseUrl(latest.router.url).queryParamMap.get('otime')).toBe(
      'xx-stations:1960',
    );
  });

  it('opens an otime link on its year, and an unknown year on the latest', async () => {
    const timed = testOverlay({
      period: '1960–1961',
      time: { property: 'since', resolution: 'year' },
    });
    const linked = await openGodsEye(
      '/gods-eye?overlays=xx-stations&otime=xx-stations:1960',
      new FakeDataSource({ ...testCatalog(), overlays: [timed] }),
    );
    expect(linked.map().featureLayers()[0]?.filter).toEqual({ property: 'since', prefix: '1960' });
    TestBed.resetTestingModule();
    const unknown = await openGodsEye(
      '/gods-eye?overlays=xx-stations&otime=xx-stations:1900',
      new FakeDataSource({ ...testCatalog(), overlays: [timed] }),
    );
    expect(unknown.map().featureLayers()[0]?.filter).toEqual({ property: 'since', prefix: '1961' });
  });

  it('shows the year of a feature chosen in the search, then the one the reader chooses', async () => {
    const timed = testOverlay({
      period: '1961–1970',
      time: { property: 'since', resolution: 'year' },
    });
    const { map, router, state, stable } = await openGodsEye(
      '/gods-eye',
      new FakeDataSource({ ...testCatalog(), overlays: [timed] }),
    );
    const year = () => map().featureLayers()[0]?.filter?.prefix;
    state(GodsEyeSelection).goToFeature({ layerId: timed.id, id: 's1', position: [0.2, 0.8] });
    await stable();
    await stable();
    expect(year()).toBe('1961');
    const query = () => router.parseUrl(router.url).queryParamMap;
    expect(query().get('otime')).toBe('xx-stations:1961');
    expect(query().get('feature')).toBe('xx-stations/s1');

    state(GodsEyeOverlays).setOverlayYear(timed.id, '1965');
    await stable();
    await stable();
    expect(year()).toBe('1965');
  });

  it('opens a link to a feature on the feature’s year', async () => {
    const timed = testOverlay({
      period: '1961–1970',
      time: { property: 'since', resolution: 'year' },
    });
    const { map, state } = await openGodsEye(
      '/gods-eye?overlays=xx-stations&feature=xx-stations/s1',
      new FakeDataSource({ ...testCatalog(), overlays: [timed] }),
    );
    expect(map().featureLayers()[0]?.filter?.prefix).toBe('1961');
    expect(state(GodsEyeOverlays).selectedFeature()?.featureId).toBe('s1');
  });

  it('draws an overlay without time whole, with no year control', async () => {
    const { el, map } = await openGodsEye(
      '/gods-eye?overlays=xx-stations',
      new OverlayDataSource(),
    );
    expect(map().featureLayers()[0]?.filter).toBeUndefined();
    expect(panel(el).querySelector('lx-overlay-time')).toBeNull();
  });

  it('offers the whole layer as GeoJSON and links the attribution of a layer under its own licence', async () => {
    const licence: Licence = {
      id: 'ODbL-1.0',
      name: 'Open Database License 1.0',
      url: 'https://opendatacommons.org/licenses/odbl/1-0/',
      commercialUse: 'allowed',
    };
    const source = new FakeDataSource({ ...testCatalog(), overlays: [testOverlay({ licence })] });
    const { el, map } = await openGodsEye('/gods-eye?overlays=xx-stations', source);

    const download = panel(el).querySelector<HTMLAnchorElement>('.overlay-download a[download]');
    expect(download?.getAttribute('href')).toBe(source.artifactUrl(testOverlay().path));
    expect(panel(el).querySelector('.overlay-download')?.textContent).toContain(
      'Open Database License 1.0',
    );
    const layer = map()
      .featureLayers()
      .find((l) => l.id === 'xx-stations');
    expect(layer?.attribution).toContain('>Source: Test office<');
    expect(layer?.attribution).toContain('(opens in a new tab)');
    const licenceLink = panel(el).querySelector<HTMLAnchorElement>(
      '.overlay-download a[href="https://opendatacommons.org/licenses/odbl/1-0/"]',
    );
    expect(licenceLink?.target).toBe('_blank');
    expect(licenceLink?.textContent).toContain('(opens in a new tab)');
    expect(layer?.attribution).toContain('href="https://opendatacommons.org/licenses/odbl/1-0/"');
  });

  it('downloads the layer with its source, attribution, licence and disclaimer in the file', async () => {
    const licence: Licence = {
      id: 'ODbL-1.0',
      name: 'Open Database License 1.0',
      url: 'https://opendatacommons.org/licenses/odbl/1-0/',
      commercialUse: 'allowed',
    };
    const source = new FakeDataSource({ ...testCatalog(), overlays: [testOverlay({ licence })] });
    const { el } = await openGodsEye('/gods-eye?overlays=xx-stations', source);
    const blobs: Blob[] = [];
    const names: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });

    const link = panel(el).querySelector<HTMLAnchorElement>('.overlay-download a[download]')!;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    try {
      link.dispatchEvent(event);
      await new Promise((resolve) => setTimeout(resolve));
    } finally {
      vi.restoreAllMocks();
    }

    expect(event.defaultPrevented).toBe(true);
    expect(names).toEqual(['xx-stations.geojson']);
    const file = JSON.parse(await blobs[0].text()) as {
      type: string;
      attribution: string;
      licence: { id: string };
      sources: { id: string; attribution: string; licence: { name: string } }[];
      contents: { type: string; id: string }[];
      disclaimer: string;
      features: unknown[];
    };
    expect(file.type).toBe('FeatureCollection');
    expect(file.features).toHaveLength(2);
    expect(file.attribution).toBe('Source: Test office');
    expect(file.licence.id).toBe('ODbL-1.0');
    expect(file.sources).toEqual([
      expect.objectContaining({
        id: 'src',
        attribution: 'Source: Test office',
        licence: expect.objectContaining({ name: 'CC BY 4.0' }),
      }),
    ]);
    expect(file.contents).toEqual([
      expect.objectContaining({ type: 'overlay', id: 'xx-stations' }),
    ]);
    expect(file.disclaimer).toContain('is not affiliated with or endorsed by the data publishers');
  });

  it('keeps the map layer of an overlay while another is switched on or changed', async () => {
    const { map, state, stable } = await openGodsEye(
      '/gods-eye?overlays=xx-stations',
      new OverlayDataSource(),
    );
    const layer = (id: string) =>
      map()
        .featureLayers()
        .find((l) => l.id === id);
    const stations = layer('xx-stations');
    expect(stations).toBeDefined();
    state(GodsEyeOverlays).toggleOverlay('xx-quakes', true);
    await stable();
    const quakes = layer('xx-quakes');
    expect(quakes).toBeDefined();
    expect(layer('xx-stations')).toBe(stations);
    state(GodsEyeOverlays).setOverlayMeasure('xx-stations', 'meanTemp');
    await stable();
    expect(layer('xx-stations')).not.toBe(stations);
    expect(layer('xx-quakes')).toBe(quakes);
  });

  it('draws a tiled overlay from its archive and never downloads its GeoJSON file', async () => {
    const source = new TiledOverlayDataSource();
    const { el, map } = await openGodsEye('/gods-eye?overlays=xx-areas', source);

    expect(source.requested).toEqual([]);
    const layer = map()
      .featureLayers()
      .find((l) => l.id === 'xx-areas');
    expect(layer?.kind).toBe('polygon');
    expect(layer?.data).toEqual({
      url: new URL('data/overlays/xx-areas/tiles.pmtiles', document.baseURI).href,
      layer: 'xx-areas',
    });
    expect(panel(el).textContent).toContain('2025 · 2 areas');
    expect(panel(el).querySelector('[role="alert"]')).toBeNull();
    expect(layer?.solid).toBe(false);
  });

  describe('a tiled overlay whose file holds its latest year', () => {
    const TILES = {
      url: new URL('data/overlays/xx-fires/tiles.pmtiles', document.baseURI).href,
      layer: 'xx-fires',
    };

    async function openFires(url: string, source: FiresDataSource) {
      const page = await openGodsEye(url, source);
      const layers = () =>
        page
          .map()
          .featureLayers()
          .filter((l) => l.id === 'xx-fires');
      const year = async (y: string) => {
        page.state(GodsEyeOverlays).setOverlayYear('xx-fires', y);
        await page.stable();
      };
      const text = () => panel(page.el).textContent ?? '';
      return { ...page, layers, year, text };
    }

    it('draws the file for that year and the tiles for any other, never both', async () => {
      const source = new FiresDataSource();
      const { layers, year, text, state, stable } = await openFires(
        '/gods-eye?overlays=xx-fires',
        source,
      );
      state(GodsEyeViewport).box.set([0, 0, 1, 1]);
      state(GodsEyeViewport).zoom.set(4);
      await stable();

      expect(source.requested).toEqual(['xx-fires']);
      expect(layers().length).toBe(1);
      expect(layers()[0].data).toHaveProperty('features.length', 2);
      expect(text()).toContain('2025 · 2 in this year');
      expect(text()).toContain('2 in view');
      expect(text()).toContain('2 kB');
      expect(text()).not.toContain('Zoom in to see this layer'); // only the tiles start at zoom 5

      await year('2024');
      expect(layers().length).toBe(1);
      expect(layers()[0].data).toEqual(TILES);
      expect(layers()[0].filter).toEqual({ property: 'since', prefix: '2024' });
      expect(text()).toContain('2024 of 2023–2025');
      expect(text()).toContain('not counted (map tiles)');
      expect(text()).toContain('tiles, up to 8.0 MB');
      expect(text()).toContain('Zoom in to see this layer');

      await year('2025');
      expect(layers().length).toBe(1);
      expect(layers()[0].data).toHaveProperty('features.length', 2);
      expect(source.requested).toEqual(['xx-fires']); // kept from the first time
    });

    it('does not load the file while another year is shown', async () => {
      const source = new FiresDataSource();
      const { layers } = await openFires('/gods-eye?overlays=xx-fires&otime=xx-fires:2023', source);
      expect(source.requested).toEqual([]);
      expect(layers()[0].data).toEqual(TILES);
    });

    it('opens the card of a feature of the file, from a link too, and keeps it over another year', async () => {
      const { el, state, year } = await openFires(
        '/gods-eye?overlays=xx-fires&feature=xx-fires/s1',
        new FiresDataSource(),
      );
      const heading = () => el.querySelector('lx-overlay-feature-card h2')?.textContent;
      expect(heading()).toContain('Hilltop');
      await year('2024');
      expect(heading()).toContain('Hilltop');
      state(GodsEyeOverlays).selectFeature({
        layerId: 'xx-fires',
        featureId: 'old',
        properties: { id: 'old', name: 'Fire of 2024', since: '2024-08-01' },
      });
      await year('2024');
      expect(heading()).toContain('Fire of 2024');
    });

    it('draws the tiles when the file cannot be loaded, and says so only when they fail too', async () => {
      const { layers, el, map, stable } = await openFires(
        '/gods-eye?overlays=xx-fires',
        new FiresDataSource({}, true),
      );
      expect(layers()[0].data).toEqual(TILES);
      expect(panel(el).querySelector('[role="alert"]')).toBeNull();
      map().featureLayerFailed.emit('xx-fires');
      await stable();
      expect(layers()).toEqual([]);
      expect(panel(el).querySelector('[role="alert"]')?.textContent).toContain(
        'Fires could not be loaded.',
      );
    });

    it('draws only tiles when the catalog does not say what the file holds', async () => {
      const source = new FiresDataSource({ filePeriod: undefined, fileFeatureCount: undefined });
      const { layers } = await openFires('/gods-eye?overlays=xx-fires', source);
      expect(source.requested).toEqual([]);
      expect(layers()[0].data).toEqual(TILES);
    });
  });

  it('draws a grid of ordered density classes as a solid layer on one neutral hue', async () => {
    const source = new TiledOverlayDataSource({
      colorBy: 'kind',
      ordered: true,
      categories: [
        { value: 'sparse', label: '1–49 inhabitants per km²' },
        { value: 'dense', label: '5,000 or more inhabitants per km²' },
      ],
    });
    const { el, map } = await openGodsEye('/gods-eye?overlays=xx-areas', source);

    const layer = map()
      .featureLayers()
      .find((l) => l.id === 'xx-areas');
    expect(layer?.solid).toBe(true);
    expect(layer?.color).toEqual({
      property: 'kind',
      colors: { sparse: SEQUENTIAL[0], dense: SEQUENTIAL[SEQUENTIAL.length - 1] },
      fallback: OTHER_COLOR,
    });
    expect(panel(el).textContent).toContain('5,000 or more inhabitants per km²');
  });

  it('reports a tiled overlay whose tiles cannot be read and stops drawing it', async () => {
    const { el, map, stable } = await openGodsEye(
      '/gods-eye?overlays=xx-areas',
      new TiledOverlayDataSource(),
    );
    map().featureLayerFailed.emit('xx-areas');
    await stable();

    expect(panel(el).querySelector('[role="alert"]')?.textContent).toContain(
      'Protected areas could not be loaded.',
    );
    expect(map().featureLayers()).toEqual([]);
  });

  it('reports an overlay that cannot be loaded', async () => {
    const { el } = await openGodsEye(
      '/gods-eye?overlays=xx-stations',
      new OverlayDataSource(['xx-stations']),
    );
    expect(panel(el).querySelector('[role="alert"]')?.textContent).toContain(
      'Weather stations could not be loaded.',
    );
  });
});
