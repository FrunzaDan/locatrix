import fixture from '../../../../../API/LocatrixApi/Locatrix.Tests/Fixtures/analytics/peers-fixture.json';
import { WrittenView } from '../../core/stores/country-content';
import { GeoLevel } from '../../interfaces/geography';
import { testDataset } from '../../testing/fake-data-source';
import {
  alikeQuery,
  keptTraits,
  outsidePeers,
  peerFinder,
  peerPositions,
  peersLevel,
  peerStanding,
  PeerTrait,
} from './peers';

function trait(id: string, values: readonly (number | null)[], log = false): PeerTrait {
  return { id, values, log };
}

/**
 * The nearest places against the fixture the pipeline's tests read too (ADR-0147): the browser finds the places, the C# tests
 * hold the same numbers.
 */
describe('peers fixture (shared with the pipeline)', () => {
  it('has the same positions: ranks with ties averaged, residents by their logarithm', () => {
    const { axes } = peerPositions(fixture.traits, fixture.places.length);
    expect(fixture.traits.some((t) => t.log)).toBe(true);
    fixture.expected.positions.forEach((expected, t) =>
      expected.values.forEach((position, i) => expect(axes[t][i]).toBeCloseTo(position, 6)),
    );
  });

  it('finds the same places, nearest first, the first id first of two as near', () => {
    const find = peerFinder(fixture, fixture.traits);
    for (const place of fixture.expected.places) {
      const found = find(place.id)!;
      expect(found.at.map((i) => fixture.places[i])).toEqual(place.nearest.map((n) => n.id));
      found.distances.forEach((d, i) => expect(d).toBeCloseTo(place.nearest[i].distance, 6));
    }
  });
});

describe('peerFinder', () => {
  const places = ['A', 'B', 'C', 'D', 'E'];
  const file = { places, count: 2 };
  const size = trait('size', [1, 2, 3, 4, 100]);
  const age = trait('age', [5, 4, 3, 2, null]);

  it('compares only the places that have every kept trait', () => {
    const find = peerFinder(file, [size, age]);
    expect(find('E')).toBeNull();
    expect(find('nowhere')).toBeNull();
    expect(find('A')).toMatchObject({ at: [1, 2], compared: 4 });
    // Without the trait it lacks, E is compared again, and ranks count it.
    const without = peerFinder(file, [size, trait('same', [1, 1, 1, 1, 1])]);
    expect(without('E')).toMatchObject({ at: [3, 2], compared: 5 });
  });

  it('has no logarithm of a 0: the place lacks that trait', () => {
    const find = peerFinder(file, [trait('people', [0, 2, 3, 4, 5], true), size]);
    expect(find('A')).toBeNull();
    expect(find('B')?.compared).toBe(4);
  });

  it('gives as many places as there are when they are fewer than asked', () => {
    expect(peerFinder({ places, count: 20 }, [size, age])('A')?.at).toHaveLength(3);
    expect(peerFinder({ places: ['A'], count: 20 }, [size])('A')).toBeNull();
  });

  it('calls a place unlike the others from 35 with five traits, and in the same measure with fewer', () => {
    // A hundred places in a row: each one is 1 from the next on every trait, so the last of COUNT is COUNT × √traits away.
    const ids = Array.from({ length: 100 }, (_, i) => `P${String(i).padStart(3, '0')}`);
    const row = ids.map((_, i) => i);
    const unlike = (traits: number, count: number) =>
      peerFinder(
        { places: ids, count },
        Array.from({ length: traits }, (_, t) => trait(`t${t}`, row)),
      )('P000')!.unlike;
    // 35 / √5 = 15.65 places away.
    for (const traits of [2, 3, 5]) {
      expect(unlike(traits, 15)).toBe(false);
      expect(unlike(traits, 16)).toBe(true);
    }
  });
});

describe('peerStanding', () => {
  const measure = { values: [5, 1, 2, 5, null, 9, 0] };

  it('counts the peers below and the ones with the same value, and those without any', () => {
    expect(peerStanding(measure, 0, [1, 2, 3, 4, 5])).toEqual({
      own: 5,
      peers: [1, 2, 5, 9],
      without: 1,
      median: 3.5,
      half: { from: 1.75, to: 6 },
      above: 2,
      same: 1,
    });
  });

  it('has the peers’ values also when the place has none', () => {
    expect(peerStanding(measure, 4, [1, 2])).toMatchObject({
      own: null,
      above: null,
      same: null,
      median: 1.5,
    });
    expect(peerStanding(measure, 0, [4])).toMatchObject({ peers: [], without: 1, half: null });
  });

  it('takes a 0 as a value', () => {
    expect(peerStanding(measure, 6, [1, 2])).toMatchObject({ own: 0, above: 0, same: 0 });
  });

  it('says on which side of all of them a place lies', () => {
    expect(outsidePeers(measure, 5, [0, 1, 2])).toBe('above');
    expect(outsidePeers(measure, 6, [0, 1, 2])).toBe('below');
    expect(outsidePeers(measure, 2, [0, 1])).toBeNull();
    expect(outsidePeers(measure, 0, [1, 3])).toBeNull();
    expect(outsidePeers(measure, 4, [0, 1])).toBeNull();
    expect(outsidePeers(measure, 0, [4])).toBeNull();
  });
});

describe('the traits kept', () => {
  const traits = ['a', 'b', 'c'].map((id) => ({ id }));
  const ids = (asked?: string | null) => keptTraits(traits, asked).map((t) => t.id);

  it('are those the address names, in the file’s order, and all of them without two it knows', () => {
    expect(ids()).toEqual(['a', 'b', 'c']);
    expect(ids('c,a')).toEqual(['a', 'c']);
    expect(ids('b')).toEqual(['a', 'b', 'c']);
    expect(ids('b,nothing')).toEqual(['a', 'b', 'c']);
  });

  it('are left out of the address when they are all of them', () => {
    expect(alikeQuery(traits, new Set(['c', 'b', 'a']))).toBeNull();
    expect(alikeQuery(traits, new Set(['c', 'a']))).toBe('a,c');
  });
});

describe('peersLevel', () => {
  const figure = (id: string, group: string, datasetId: string) => ({
    id,
    group,
    refs: [{ datasetId, indicatorId: 'population' }],
    label: null,
    text: () => '',
  });
  const view: WrittenView = {
    text: () => '',
    figures: [
      figure('size', 'trait', 'xx-size'),
      figure('old', 'trait', 'xx-old'),
      figure('far', 'trait', 'xx-far'),
      figure('jobs', 'measure', 'xx-jobs'),
    ],
  };
  const levels: GeoLevel[] = ['country', 'nuts3', 'lau'];
  const everywhere = [
    testDataset({ id: 'xx-size', geoLevels: ['lau', 'nuts3'] }),
    testDataset({ id: 'xx-old', geoLevels: ['nuts3', 'lau'] }),
  ];

  it('is the finest level every published trait has, whatever the measures have', () => {
    const far = (geoLevels: GeoLevel[]) => testDataset({ id: 'xx-far', geoLevels });
    expect(peersLevel(view, everywhere, levels)).toBe('lau');
    expect(peersLevel(view, [...everywhere, far(['lau'])], levels)).toBe('lau');
    expect(peersLevel(view, [...everywhere, far(['nuts3'])], levels)).toBe('nuts3');
    expect(peersLevel(view, [...everywhere, far(['nuts2'])], levels)).toBeNull();
  });

  it('is none without the view or with fewer than two traits', () => {
    expect(peersLevel(undefined, everywhere, levels)).toBeNull();
    expect(peersLevel(view, everywhere.slice(1), levels)).toBeNull();
  });
});
