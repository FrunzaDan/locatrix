import { SceneInfo } from '../../../interfaces/catalog';
import { TraitsOf } from '../../../shared/indicators/indicator-traits';
import { framesByValues, highest, sceneFrame } from './scene-frame';

/** `n` places p0, p1, … valued by their number. */
const ranked = (n: number, value: (i: number) => number = (i) => i) =>
  new Map(Array.from({ length: n }, (_, i) => [`p${i}`, value(i)] as const));

describe('highest', () => {
  it('takes the highest share of the places, never more', () => {
    expect([...highest(ranked(40), 1 / 10)]).toEqual(['p36', 'p37', 'p38', 'p39']);
    expect(highest(ranked(49), 1 / 10).size).toBe(4);
  });

  it('leaves out a group of equal values that does not fit whole', () => {
    // Two places at 100, then five at 50 where only two would fit.
    const values = ranked(40, (i) => (i < 2 ? 100 : i < 7 ? 50 : 0));
    expect([...highest(values, 1 / 10)]).toEqual(['p0', 'p1']);
    expect(
      highest(
        ranked(40, () => 0),
        1 / 10,
      ).size,
    ).toBe(0);
  });

  it('finds none among too few places', () => {
    expect(highest(ranked(19), 1 / 5).size).toBe(0);
  });
});

describe('sceneFrame', () => {
  const larger = ['A', 'B'];
  /** The first half of 40 places lies in A, the rest in B. */
  const halfOf = (id: string) => (Number(id.slice(1)) < 20 ? 'A' : 'B');

  it('goes to the larger place with the most of the highest tenth of one indicator', () => {
    expect(sceneFrame([ranked(40)], larger, halfOf)).toEqual({
      placeId: 'B',
      count: 4,
      both: false,
    });
  });

  it('counts places in the highest fifth of both indicators', () => {
    // The fill is highest in p32–p39, the compared one in p35–p39 and p0–p2.
    const second = ranked(40, (i) => (i >= 35 ? 100 + i : i < 3 ? 90 + i : i));
    expect(sceneFrame([ranked(40), second], larger, halfOf)).toEqual({
      placeId: 'B',
      count: 5,
      both: true,
    });
    const opposite = ranked(40, (i) => -i);
    expect(sceneFrame([ranked(40), opposite], larger, halfOf)).toBeNull();
  });

  it('settles a tie by the published order, and wants more than a place or two', () => {
    const even = (id: string) => (Number(id.slice(1)) % 2 === 0 ? 'A' : 'B');
    const eighty = ranked(80);
    expect(sceneFrame([eighty], ['A', 'B'], even)?.placeId).toBe('A');
    expect(sceneFrame([eighty], ['B', 'A'], even)?.placeId).toBe('B');
    expect(sceneFrame([ranked(40)], larger, even)).toBeNull();
    expect(sceneFrame([ranked(40)], larger, () => null)).toBeNull();
  });
});

describe('framesByValues', () => {
  const view: SceneInfo['view'] = {
    level: 'lau',
    fill: { datasetId: 'd', indicatorId: 'plain' },
  };
  const applies = (
    change: Partial<SceneInfo['view']>,
    traits: Record<string, TraitsOf | undefined> = { plain: {} as TraitsOf },
  ) =>
    framesByValues(
      { view: { ...view, ...change } } as SceneInfo,
      'lau',
      (i) => traits[i.indicatorId],
    );

  it('leaves alone a scene with its own area, a coarser level or computed values', () => {
    expect(applies({})).toBe(true);
    expect(applies({ place: 'X' })).toBe(false);
    expect(applies({ bbox: [0, 0, 1, 1] })).toBe(false);
    expect(applies({ level: 'nuts3' })).toBe(false);
    expect(applies({ values: 'change' })).toBe(false);
  });

  it('never frames sensitive or categorical data, or an indicator the catalog lacks (ADR-0048)', () => {
    const compare = { datasetId: 'd', indicatorId: 'other' };
    const plain = {} as TraitsOf;
    expect(applies({ compare }, { plain, other: plain })).toBe(true);
    expect(applies({ compare }, { plain, other: { sensitivity: 'justice' } as TraitsOf })).toBe(
      false,
    );
    expect(
      applies({}, { plain: { categories: [{ code: 1, label: 'One' }] } as unknown as TraitsOf }),
    ).toBe(false);
    expect(applies({ compare }, { plain })).toBe(false);
  });
});
