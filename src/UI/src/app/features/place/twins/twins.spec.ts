import { TwinsArtifact } from '../../../interfaces/twins';
import { CATEGORICAL, SEQUENTIAL_NEUTRAL } from '../../../core/theme/palette';
import {
  defaultTwinIndicator,
  PATH_DATASET_LIMIT,
  pathSource,
  placeTwins,
  twinColors,
  twinsPartOf,
} from './twins';

const ARTIFACT: TwinsArtifact = {
  schemaVersion: 4,
  generatedAt: '2026-12-06T00:00:00Z',
  countryCode: 'XX',
  level: 'nuts3',
  startYear: 2014,
  toleranceYears: 1,
  basis: [
    { datasetId: 'xx-population', indicatorId: 'population', period: '2014' },
    { datasetId: 'xx-income', indicatorId: 'income', period: '2013' },
  ],
  placesWithout: 1,
  places: [
    {
      id: 'A',
      values: [100, 5],
      twins: [
        { id: 'B', distance: 3.2 },
        { id: 'C', distance: 7 },
      ],
    },
    { id: 'B', values: [110, 6], twins: [{ id: 'A', distance: 3.2 }] },
    { id: 'C', values: [300, 1], twins: [{ id: 'A', distance: 7 }] },
  ],
};

describe('placeTwins', () => {
  it('lists the place first, then its twins nearest first with their own start values', () => {
    const view = placeTwins(ARTIFACT, 'A');
    expect(view.kind).toBe('twins');
    expect(view.kind === 'twins' ? view.rows : []).toEqual([
      { id: 'A', values: [100, 5], distance: null, self: true },
      { id: 'B', values: [110, 6], distance: 3.2, self: false },
      { id: 'C', values: [300, 1], distance: 7, self: false },
    ]);
  });

  it('says a place the file does not list is missing a start value', () => {
    expect(placeTwins(ARTIFACT, 'Z')).toEqual({ kind: 'missing', basis: ARTIFACT.basis });
  });

  it('reads a part’s twins under other parents from its `others` (wave F2)', () => {
    const part: TwinsArtifact = {
      ...ARTIFACT,
      parentId: 'P1',
      places: [ARTIFACT.places[0]],
      others: [
        { id: 'B', values: [110, 6] },
        { id: 'C', values: [300, 1] },
      ],
    };
    const view = placeTwins(part, 'A');
    expect(view.kind === 'twins' ? view.rows.map((r) => r.values) : []).toEqual([
      [100, 5],
      [110, 6],
      [300, 1],
    ]);
    expect(placeTwins(part, 'B').kind).toBe('missing');
  });
});

describe('twinsPartOf', () => {
  const index: TwinsArtifact = {
    ...ARTIFACT,
    places: [],
    parts: [{ parentId: 'P1', path: 'twins/XX/lau/P1.json', places: 2, hash: '0000abcd' }],
  };

  it('finds the part of the place’s parent; none for a whole file, no parent or a parent without a part', () => {
    expect(twinsPartOf(index, 'P1')?.path).toBe('twins/XX/lau/P1.json');
    expect(twinsPartOf(index, 'P2')).toBeNull();
    expect(twinsPartOf(index, undefined)).toBeNull();
    expect(twinsPartOf(ARTIFACT, 'P1')).toBeNull();
  });
});

describe('pathSource', () => {
  it('reads a small dataset whole and a large one from the places’ files', () => {
    expect(pathSource(1206)).toBe('dataset');
    expect(pathSource(PATH_DATASET_LIMIT)).toBe('dataset');
    expect(pathSource(PATH_DATASET_LIMIT + 1)).toBe('places');
    expect(pathSource(undefined)).toBe('places');
  });
});

describe('defaultTwinIndicator', () => {
  const featured = [{ datasetId: 'f', indicatorId: 'one' }];
  const basis = [{ datasetId: 'b', indicatorId: 'pop' }];

  it('opens on the first headline indicator offered, else the first basis indicator, else the first offered', () => {
    expect(defaultTwinIndicator(['x/y', 'b/pop', 'f/one'], featured, basis)).toBe('f/one');
    expect(defaultTwinIndicator(['x/y', 'b/pop'], featured, basis)).toBe('b/pop');
    expect(defaultTwinIndicator(['x/y'], featured, basis)).toBe('x/y');
    expect(defaultTwinIndicator([], featured, basis)).toBeNull();
  });
});

describe('twinColors', () => {
  it('gives each place its own categorical slot, the place first', () => {
    expect(twinColors(3, false)).toEqual([CATEGORICAL[0], CATEGORICAL[1], CATEGORICAL[2]]);
  });

  it('draws a sensitive indicator in the neutral violet only, the place darkest', () => {
    const colors = twinColors(3, true);
    expect(colors[0]).toBe(SEQUENTIAL_NEUTRAL[SEQUENTIAL_NEUTRAL.length - 1]);
    expect(new Set(colors.slice(1)).size).toBe(1);
    expect(colors.every((c) => (SEQUENTIAL_NEUTRAL as readonly string[]).includes(c))).toBe(true);
  });
});
