import { TEST_SEARCH_INDEX } from '../../testing/test-search-index';
import { FeatureEntry, featureEntries, matchFeatures } from './feature-search';

// The search of overlay features (ADR-0075): the index's entries and their ranking.

const byName = (a: string, b: string) => a.localeCompare(b, 'ro');
const entries = featureEntries(TEST_SEARCH_INDEX, new Set(['xx-stations', 'xx-quakes']));

describe('feature search', () => {
  it('keeps only the layers the catalog lists, with folded names', () => {
    expect(entries.map((e) => `${e.layerId}/${e.id}`)).toEqual([
      'xx-stations/s1',
      'xx-stations/s2',
      'xx-quakes/q1',
      'xx-quakes/q2',
      'xx-quakes/q3',
    ]);
    expect(entries.find((e) => e.id === 'q2')).toMatchObject({
      key: 'm 4.4 - valcele',
      place: 'XX1',
      position: [0.5, 0.6],
    });
  });

  it('ranks names starting with the text, then a word starting with it, then containing it', () => {
    expect(matchFeatures(entries, 'val', byName).map((e) => e.name)).toEqual([
      'Valley',
      'Valea Mare',
      'M 4.4 - Vâlcele',
      'M 4.1 - Intervale',
    ]);
  });

  it('ignores diacritics and case in both the text and the names', () => {
    expect(matchFeatures(entries, 'VÂLC', byName).map((e) => e.id)).toEqual(['q2']);
    expect(matchFeatures(entries, 'valc', byName).map((e) => e.id)).toEqual(['q2']);
  });

  it('lists nothing for an empty text or no match, and at most the limit', () => {
    expect(matchFeatures(entries, '  ', byName)).toEqual([]);
    expect(matchFeatures(entries, 'zzz', byName)).toEqual([]);
    expect(matchFeatures(entries, 'a', byName, 0)).toEqual([]);
    expect(matchFeatures(entries, 'l', byName, 2).map((e) => e.name)).toEqual([
      'Valley',
      'Hilltop',
    ]);
  });

  it('puts a rarer layer first on a tie and shows one line per layer, name and place', () => {
    const entry = (
      id: string,
      layerId: string,
      layerSize: number,
      place?: string,
    ): FeatureEntry => ({
      layerId,
      id,
      name: 'Gara',
      key: 'gara',
      position: [0, 0],
      place,
      layerSize,
    });
    const stops = [entry('s1', 'stops', 900, 'XX1'), entry('s2', 'stops', 900, 'XX1')];
    const found = matchFeatures(
      [...stops, entry('s3', 'stops', 900, 'XX2'), entry('r1', 'rail', 9, 'XX1')],
      'gara',
      byName,
    );

    expect(found.map((e) => e.id)).toEqual(['r1', 's1', 's3']);
  });

  it('keeps the best 8 of many matches in order, the same as sorting them all', () => {
    const many: FeatureEntry[] = Array.from({ length: 5000 }, (_, i) => {
      const name = `${['Gara', 'Halta', 'Stația'][i % 3]} ${i % 97} ${['Nord', 'Sud'][i % 2]}`;
      return {
        layerId: 'xx-quakes',
        id: `f${i}`,
        name,
        key: name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, ''),
        position: [0, 0],
        place: `XX_${i}`,
        layerSize: 5000,
      };
    });
    const best = matchFeatures(many, 'nord', byName);
    const all = matchFeatures(many, 'nord', byName, many.length);

    expect(best).toHaveLength(8);
    expect(best).toEqual(all.slice(0, 8));
    expect(best[0].name).toBe('Gara 0 Nord');
  });
});
