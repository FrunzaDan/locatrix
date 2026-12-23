import { OverlayCollection, OverlayInfo } from '../../interfaces/catalog';
import { TEST_OVERLAY_FEATURES, testOverlay } from '../../testing/fake-data-source';
import { drawnIcons } from '../../shared/map/overlay-format';
import { allKindsBut, overlayEntry, overlayFeatureLayer } from './overlay-entry';

// An overlay's kinds, icons and how close the map must be for them.

/** `perYear` earthquakes in 2025 and a thousand in 2024. */
function quakes(perYear: number): OverlayCollection {
  const one = (i: number, year: string) => ({
    ...TEST_OVERLAY_FEATURES.features[0],
    id: `${year}-${i}`,
    properties: { id: `${year}-${i}`, name: 'Quake', since: `${year}-03-01`, kind: 'synoptic' },
  });
  return {
    type: 'FeatureCollection',
    features: [
      ...Array.from({ length: perYear }, (_, i) => one(i, '2025')),
      ...Array.from({ length: 1000 }, (_, i) => one(i, '2024')),
    ],
  };
}

function entryOf(
  info: OverlayInfo,
  file: OverlayCollection | undefined,
  choices: { hidden?: string[]; yearAsked?: string; measureId?: string } = {},
) {
  return overlayEntry(info, {
    all: [info],
    active: true,
    file,
    tilesFailed: false,
    measureId: choices.measureId,
    yearAsked: choices.yearAsked,
    hidden: choices.hidden,
  });
}

describe('overlay entries', () => {
  it('shows icons early in a sparse year: the features drawn count, not the whole layer', () => {
    const info = testOverlay({
      id: 'xx-earthquakes',
      period: '2024–2025',
      featureCount: 1006,
      time: { property: 'since', resolution: 'year' },
    });
    const zoom = (yearAsked: string) => {
      const file = quakes(6);
      return overlayFeatureLayer(entryOf(info, file, { yearAsked }), file, () => []).iconZoom!;
    };
    expect(zoom('2025')).toBeLessThan(zoom('2024'));
  });

  it('counts a tiled layer whole, as its features are not in the browser', () => {
    const tiles = { path: 'a.pmtiles', layer: 'xx', minZoom: 0, maxZoom: 9 };
    const info = testOverlay({ id: 'xx-hospitals', tiles, featureCount: 50000 });
    const entry = entryOf(info, undefined);
    const layer = overlayFeatureLayer(entry, { url: 'x', layer: 'xx' }, () => []);
    expect(layer.iconZoom).toBeGreaterThan(10);
  });

  const kinds = (entry: ReturnType<typeof entryOf>) => entry.kinds.map((k) => [k.label, k.count]);

  it('lists the kinds the loaded file has, with their counts, and the features without one', () => {
    expect(kinds(entryOf(testOverlay(), TEST_OVERLAY_FEATURES))).toEqual([
      ['Synoptic', 1],
      ['Not stated', 1],
    ]);
    // Every category while nothing is loaded.
    expect(kinds(entryOf(testOverlay(), undefined))).toEqual([
      ['Synoptic', undefined],
      ['Climate', undefined],
    ]);
  });

  it('keeps the colour of a kind when one before it is left out', () => {
    const [climate] = entryOf(testOverlay(), {
      type: 'FeatureCollection',
      features: [
        {
          ...TEST_OVERLAY_FEATURES.features[0],
          properties: { id: 'c', name: 'c', kind: 'climate' },
        },
      ],
    }).kinds;
    expect(climate.color).toBe(entryOf(testOverlay(), undefined).kinds[1].color);
  });

  it('keeps a kind that other years have, with 0 in the year shown', () => {
    const info = testOverlay({
      period: '2024–2025',
      time: { property: 'since', resolution: 'year' },
    });
    const file = quakes(2);
    const mixed: OverlayCollection = {
      ...file,
      features: file.features.map((f, i) =>
        i === file.features.length - 1
          ? { ...f, properties: { ...f.properties, kind: 'climate' } }
          : f,
      ),
    };
    expect(kinds(entryOf(info, mixed, { yearAsked: '2025' }))).toEqual([
      ['Synoptic', 2],
      ['Climate', 0],
    ]);
    // The file of a tiled layer is one of its years: a kind missing there may be in another.
    const tiles = { path: 'a.pmtiles', layer: 'xx', minZoom: 0, maxZoom: 9 };
    const tiled = testOverlay({ ...info, tiles, filePeriod: '2025' });
    expect(kinds(entryOf(tiled, quakes(2), { yearAsked: '2025' }))).toEqual([
      ['Synoptic', 2],
      ['Climate', 0],
    ]);
  });

  it('hides kinds only while the categories colour the layer', () => {
    const info = testOverlay({ style: { ...testOverlay().style, measures: ['meanTemp'] } });
    const file = TEST_OVERLAY_FEATURES;
    const hidden = ['synoptic'];
    const layer = (measureId?: string) =>
      overlayFeatureLayer(entryOf(info, file, { hidden, measureId }), file, () => []);
    expect(layer().hidden).toEqual(['synoptic']);
    expect(layer('meanTemp').hidden).toBeUndefined();
  });

  it('leaves one kind by hiding the others and what has none', () => {
    expect(allKindsBut(entryOf(testOverlay(), undefined), 'climate')).toEqual(['synoptic', '']);
  });

  it('puts icons on lines only where they tell the categories apart', () => {
    const line = (id: string, values: string[]) =>
      drawnIcons({
        id,
        category: 'transport',
        geometry: 'line',
        style: { colorBy: 'stage', categories: values.map((value) => ({ value, label: value })) },
      });
    expect(line('xx-rivers', ['river', 'canal'])).toBeNull();
    expect(line('xx-road-programme', ['in-use', 'being-built'])).toEqual({
      property: 'stage',
      icons: { 'being-built': 'construction' },
      fallback: null,
    });
  });
});
