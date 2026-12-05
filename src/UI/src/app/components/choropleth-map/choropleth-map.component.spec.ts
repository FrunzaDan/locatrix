import { TestBed } from '@angular/core/testing';
import { BoundaryCollection } from '../../interfaces/geography';
import { quantileScale, referenceScale } from '../../utils/color-scale';
import {
  RATING,
  RATING_DARK,
  SEQUENTIAL_ORANGE,
  SEQUENTIAL_ORANGE_DARK,
} from '../../utils/palette';
import {
  boundarySource,
  ChoroplethMapComponent,
  hatchImage,
  isTiled,
  themedExpression,
  layerSource,
  MapFeatureLayer,
  onlyFeaturesChanged,
  shownFilter,
  valueTooltipLines,
} from './choropleth-map.component';

describe('map tooltip text', () => {
  const format = (v: number) => `${v.toLocaleString('en-GB')} people`;

  it('says the source flag of a value in words', () => {
    expect(valueTooltipLines(100, 'provisional', format, undefined)).toEqual([
      '100 people (provisional)',
    ]);
    expect(valueTooltipLines(100, null, format, undefined)).toEqual(['100 people']);
    expect(valueTooltipLines(undefined, 'provisional', format, undefined)).toEqual(['No data']);
  });

  it('keeps the better/worse line under a flagged value', () => {
    const reference = { value: 300, label: 'Testland', direction: 'higher-is-better' as const };
    const [value, verdict] = valueTooltipLines(100, 'estimated', format, reference);
    expect(value).toBe('100 people (estimated)');
    expect(verdict).toContain('Testland');
    expect(verdict).toContain('(300 people)');
  });
});

describe('map boundary sources', () => {
  const tiles = { url: 'https://example.org/data/geo/XX/boundaries-lau.pmtiles', layer: 'lau' };

  it('reads tiled boundaries through the pmtiles protocol, promoting the id for feature-state', () => {
    expect(isTiled(tiles)).toBe(true);
    expect(boundarySource(tiles, 'Test boundaries')).toEqual({
      type: 'vector',
      url: 'pmtiles://https://example.org/data/geo/XX/boundaries-lau.pmtiles',
      promoteId: 'id',
      attribution: 'Test boundaries',
    });
    expect(layerSource('lx-boundaries', tiles)).toEqual({
      source: 'lx-boundaries',
      'source-layer': 'lau',
    });
  });

  it('keeps GeoJSON boundaries as a GeoJSON source without a source layer', () => {
    const collection = { type: 'FeatureCollection' as const, features: [] };
    expect(isTiled(collection)).toBe(false);
    expect(boundarySource(collection, '')).toEqual({
      type: 'geojson',
      data: collection,
      promoteId: 'id',
      attribution: '',
    });
    expect(layerSource('lx-boundaries', null)).toEqual({ source: 'lx-boundaries' });
  });
});

describe('map keyboard and screen reader use', () => {
  const boundaries: BoundaryCollection = {
    type: 'FeatureCollection',
    features: [
      ['XX1', 'North'],
      ['XX2', 'South'],
      ['XX3', 'West'],
    ].map(([id, name]) => ({
      type: 'Feature' as const,
      id,
      properties: { id, name },
      geometry: { type: 'Polygon' as const, coordinates: [] },
    })),
  };
  const values = new Map([
    ['XX1', 100],
    ['XX2', 200],
  ]);
  const key = (k: string) => ({ key: k, altKey: false, ctrlKey: false, metaKey: false });

  async function render() {
    const fixture = TestBed.createComponent(ChoroplethMapComponent);
    const ref = fixture.componentRef;
    ref.setInput('boundaries', boundaries);
    ref.setInput('values', values);
    ref.setInput('scale', quantileScale([...values.values()]));
    ref.setInput('format', (v: number) => `${v} people`);
    ref.setInput('flagOf', (id: string) => (id === 'XX1' ? 'provisional' : null));
    await fixture.whenStable();
    const requested: string[] = [];
    fixture.componentInstance.placeRequested.subscribe((id) => requested.push(id));
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      map: fixture.componentInstance,
      requested,
      said: () => el.querySelector('[role="status"][aria-live="polite"]')!.textContent!.trim(),
      select: async (id: string | null) => {
        ref.setInput('selectedId', id);
        await fixture.whenStable();
      },
    };
  }

  it('says which place was selected, with its value, flag and rank in words', async () => {
    const { said, select } = await render();
    expect(said()).toBe('');
    await select('XX1');
    expect(said()).toBe('Selected North: 100 people (provisional); 2nd highest of 2.');
    await select('XX3');
    expect(said()).toBe('Selected West: No data.');
    await select(null);
    expect(said()).toBe('Selection cleared.');
  });

  it('says better or worse than the reference and ranks the best first for an indicator with a direction', async () => {
    const { fixture, said, select } = await render();
    fixture.componentRef.setInput(
      'scale',
      referenceScale([...values.values()], {
        value: 150,
        label: 'Testland',
        direction: 'lower-is-better',
      }),
    );
    fixture.componentRef.setInput('direction', 'lower-is-better');
    await select('XX1');
    expect(said()).toBe(
      'Selected North: 100 people (provisional); Better than Testland (150 people); best of 2.',
    );
  });

  it('moves to the next and previous place in rank order with N and P, then to places without a value', async () => {
    const { map, requested, select } = await render();
    const press = (k: string) => map['handleKey'](key(k));
    expect(press('n')).toBe(true);
    expect(requested).toEqual(['XX2']); // highest value first
    await select('XX2');
    press('N');
    await select('XX1');
    press('n');
    await select('XX3');
    press('n');
    expect(requested).toEqual(['XX2', 'XX1', 'XX3', 'XX2']); // West has no value: last, then wrap
    await select('XX2');
    press('p');
    expect(requested.at(-1)).toBe('XX3');
  });

  it('steps a quick second key from the place the first asked for, before the page passes it back', async () => {
    const { map, requested, select } = await render();
    const press = (k: string) => map['handleKey'](key(k));
    await select('XX1');
    press('n'); // XX1 → XX3, not yet shown
    press('p'); // from XX3 (asked for), not from XX1 (still shown): back to XX1
    expect(requested).toEqual(['XX3', 'XX1']);
    press('p'); // the request is still pending: from XX1 → XX2
    expect(requested.at(-1)).toBe('XX2');
    await select('XX2');
    press('n'); // caught up: from the place shown
    expect(requested.at(-1)).toBe('XX1');
  });

  it('leaves the camera keys to MapLibre and ignores keys with modifiers', async () => {
    const { map, requested } = await render();
    expect(map['handleKey'](key('ArrowLeft'))).toBe(false);
    expect(map['handleKey'](key('+'))).toBe(false);
    expect(map['handleKey']({ ...key('n'), ctrlKey: true })).toBe(false);
    expect(requested).toEqual([]);
  });

  // The dialog itself needs WebGL (no map, no keys): e2e/map-keys-help.spec.ts opens and closes it in a browser.
  it('takes ? as the key for the list of keys, and closing it returns focus to what opened it', async () => {
    const { map } = await render();
    const opener = document.createElement('button');
    document.body.append(opener);
    expect(map['helpOpen']()).toBe(false);
    expect(map['handleKey'](key('?'))).toBe(true);
    expect(map['helpOpen']()).toBe(true);
    map['closeHelp']();
    expect(map['helpOpen']()).toBe(false);
    map['toggleHelp'](opener);
    expect(map['helpOpen']()).toBe(true);
    map['closeHelp']();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('orders places by name and gives no rank in bivariate mode, where the values are colour cells', async () => {
    const { fixture, map, requested, said, select } = await render();
    fixture.componentRef.setInput('describePlace', (id: string) => [`Both values of ${id}`]);
    await fixture.whenStable();
    map['handleKey'](key('n'));
    expect(requested).toEqual(['XX1']); // North, South, West
    await select('XX2');
    expect(said()).toBe('Selected South: Both values of XX2.');
  });

  it('uses the page’s place names when the boundaries are tiles', async () => {
    const { fixture, said, select } = await render();
    fixture.componentRef.setInput('boundaries', {
      url: 'https://example.org/b.pmtiles',
      layer: 'lau',
      ids: ['XX1', 'XX2', 'XX3'],
    });
    fixture.componentRef.setInput('placeName', (id: string) => `Place ${id}`);
    await select('XX2');
    expect(said()).toBe('Selected Place XX2: 200 people; highest of 2.');
  });
});

describe('map colours in dark mode (D12)', () => {
  it('draws every palette colour of a layer expression in its dark counterpart, and nothing else', () => {
    const expression = [
      'case',
      ['==', ['typeof', ['get', 'level']], 'number'],
      ['step', ['get', 'level'], SEQUENTIAL_ORANGE[0], 10, RATING[3]],
      '#123456',
    ];
    expect(themedExpression(expression, 'light')).toEqual(expression);
    expect(themedExpression(expression, 'dark')).toEqual([
      'case',
      ['==', ['typeof', ['get', 'level']], 'number'],
      ['step', ['get', 'level'], SEQUENTIAL_ORANGE_DARK[0], 10, RATING_DARK[3]],
      '#123456',
    ]);
    expect(themedExpression(RATING[0], 'dark')).toBe(RATING_DARK[0]);
    expect(themedExpression(0.5, 'dark')).toBe(0.5);
  });

  it('hatches coverage gaps in a light grey on the dark map', () => {
    const light = hatchImage();
    const dark = hatchImage('dark');
    const firstInk = (data: Uint8Array) => [...data.slice(0, 3)];
    expect(firstInk(light.data)).toEqual([0x66, 0x66, 0x66]);
    expect(firstInk(dark.data)).toEqual([0xbd, 0xbd, 0xbd]);
    expect(dark.width).toBe(8);
  });
});

describe('feature layer year filter (ADR-0045)', () => {
  const layer = (filter?: MapFeatureLayer['filter']): MapFeatureLayer => ({
    id: 'fires',
    kind: 'point',
    data: { url: 'https://example.org/t.pmtiles', layer: 'fires' },
    color: '#000',
    describe: () => [],
    filter,
  });

  it('keeps the features whose property starts with the year, on tiles as on GeoJSON', () => {
    expect(shownFilter(layer({ property: 'date', prefix: '2019' }))).toEqual([
      '==',
      ['slice', ['to-string', ['get', 'date']], 0, 4],
      '2019',
    ]);
    expect(shownFilter(layer())).toBeUndefined();
  });
});

describe('feature layers kept or rebuilt', () => {
  const geo = (id: string, n = 0): MapFeatureLayer => ({
    id,
    kind: 'point',
    data: { type: 'FeatureCollection', features: Array.from({ length: n }, () => null as never) },
    color: '#000',
    describe: () => [],
  });

  it('keeps the layers when only their features changed (trains moving)', () => {
    const a = geo('trains', 1);
    expect(onlyFeaturesChanged([a], [{ ...a, data: geo('trains', 2).data }])).toBe(true);
  });

  it('rebuilds when the last overlay is switched off, so it does not stay drawn', () => {
    expect(onlyFeaturesChanged([geo('stations')], [])).toBe(false);
  });

  it('rebuilds when the last of several overlays is switched off', () => {
    const a = geo('stations');
    expect(onlyFeaturesChanged([a, geo('quakes')], [a])).toBe(false);
  });

  it('rebuilds when an overlay is switched on', () => {
    const a = geo('stations');
    expect(onlyFeaturesChanged([a], [a, geo('quakes')])).toBe(false);
    expect(onlyFeaturesChanged([], [a])).toBe(false);
  });
});
