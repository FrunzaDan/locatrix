import { STANDOUTS_FIXTURE } from '../../testing/analytics-fixtures';
import { TEST_STANDOUTS } from '../../testing/test-standouts';
import {
  controlNeeds,
  fitFromValues,
  fitStandouts,
  isControlDataset,
  sharesOneValue,
  furthest,
  MIN_STANDOUT_PLACES,
  percentileRanks,
  placeStandouts,
  senseOf,
  standoutClasses,
  STANDOUT_BANDS,
  standoutClassOf,
  standoutControls,
  standoutsLink,
} from './standouts';

const TOLERANCE = 1e-9;

describe('standouts (ADR-0087)', () => {
  it('turns values into percentile ranks, ties averaged', () => {
    expect(percentileRanks([12, 15.5, 9, 15.5, 8])).toEqual([50, 87.5, 25, 87.5, 0]);
    expect(percentileRanks([7])).toEqual([50]);
  });

  it('reproduces the shared fixture to 1e-9 (the build computes the same)', () => {
    const f = STANDOUTS_FIXTURE;
    const fit = fitStandouts(f.ids, f.y, [f.controls.size, f.controls.wealth]);
    expect(fit).not.toBeNull();
    const e = f.expected;
    expect(fit!.n).toBe(e.n);
    expect(fit!.k).toBe(2);
    expect(Math.abs(fit!.rSquared - e.rSquared)).toBeLessThan(TOLERANCE);
    expect(Math.abs(fit!.residualSd - e.residualSd)).toBeLessThan(TOLERANCE);
    fit!.coefficients.forEach((c, i) =>
      expect(Math.abs(c - e.coefficients[i])).toBeLessThan(TOLERANCE),
    );
    e.places.forEach((p, i) => {
      const got = fit!.places[i];
      expect(got.id).toBe(p.id);
      expect(Math.abs(got.rank - p.rank)).toBeLessThan(TOLERANCE);
      expect(Math.abs(got.expectedRank - p.expectedRank)).toBeLessThan(TOLERANCE);
      expect(Math.abs(got.z - p.z)).toBeLessThan(TOLERANCE);
    });
  });

  it('refuses a fit without enough places, with collinear controls or with no spread', () => {
    expect(
      fitStandouts(
        ['a', 'b', 'c'],
        [1, 2, 3],
        [
          [1, 2, 3],
          [3, 1, 2],
        ],
      ),
    ).toBeNull();
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const size = [1, 2, 3, 4, 5, 6];
    expect(fitStandouts(ids, [3, 1, 4, 1, 5, 9], [size, size])).toBeNull();
    expect(fitStandouts(ids, [2, 2, 2, 2, 2, 2], [size])).toBeNull();
    // A perfect fit leaves no residual to standardise by.
    expect(fitStandouts(ids, [10, 20, 30, 40, 50, 60], [size])).toBeNull();
    expect(() => fitStandouts(ids, [1], [size])).toThrow();
  });

  it('fits only the places with every value, from at least 30 places', () => {
    const y = new Map<string, number>();
    const size = new Map<string, number>();
    for (let i = 0; i < MIN_STANDOUT_PLACES + 1; i++) {
      y.set(`P${i}`, (i * 7) % 11);
      size.set(`P${i}`, i);
    }
    size.delete('P0');
    const { fit, n } = fitFromValues(y, [size]);
    expect(n).toBe(MIN_STANDOUT_PLACES);
    expect(fit?.places.map((p) => p.id)).not.toContain('P0');
    size.delete('P1');
    expect(fitFromValues(y, [size])).toEqual({
      fit: null,
      n: MIN_STANDOUT_PLACES - 1,
      reason: 'too-few',
    });
  });

  it('does not fit an indicator whose one value is held by more than half the fitted places', () => {
    expect(sharesOneValue([0, 0, 0, 1, 2])).toBe(true);
    expect(sharesOneValue([0, 0, 1, 2])).toBe(false);
    expect(sharesOneValue([])).toBe(false);
    const y = new Map<string, number>();
    const size = new Map<string, number>();
    for (let i = 0; i < 40; i++) {
      // 21 of 40 places hold 0: more than half.
      y.set(`P${i}`, i < 21 ? 0 : i);
      size.set(`P${i}`, i);
    }
    expect(fitFromValues(y, [size])).toEqual({ fit: null, n: 40, reason: 'shared-value' });
    y.set('P0', 99);
    expect(fitFromValues(y, [size]).fit).not.toBeNull();
  });

  it('loads each control dataset once with its periods', () => {
    expect(
      controlNeeds([
        { datasetId: 'a', period: '2024' },
        { datasetId: undefined, period: '2024' },
        { datasetId: 'a', period: '2020' },
        { datasetId: 'b', period: '2023' },
      ]),
    ).toEqual([
      { datasetId: 'a', periods: ['2020', '2024'] },
      { datasetId: 'b', periods: ['2023'] },
    ]);
  });

  it('draws its last class from the threshold the build publishes', () => {
    expect(STANDOUT_BANDS[STANDOUT_BANDS.length - 1]).toBe(TEST_STANDOUTS.minAbsZ);
  });

  it('never offers an indicator from the same dataset as a control', () => {
    const controls = TEST_STANDOUTS.controls;
    expect(isControlDataset('xx-density', controls)).toBe(true);
    expect(isControlDataset('xx-doctors', controls)).toBe(false);
  });

  it('lists the places furthest above and below, the largest distance first', () => {
    const f = STANDOUTS_FIXTURE;
    const fit = fitStandouts(f.ids, f.y, [f.controls.size, f.controls.wealth])!;
    expect(furthest(fit.places, 'above').map((p) => p.id)).toEqual(['P9', 'P10']);
    expect(furthest(fit.places, 'below', 3).map((p) => p.id)).toEqual(['P2', 'P1', 'P7']);
  });

  it('colours better green and worse red with a direction, above green and below yellow without', () => {
    const classes = standoutClasses('lower-is-better');
    expect(classes.map((c) => `${c.side}:${c.sense}:${c.from}`)).toEqual([
      'above:worse:3',
      'above:worse:1',
      'close:neutral:0',
      'below:better:1',
      'below:better:3',
    ]);
    expect(standoutClassOf(3, classes)?.from).toBe(3);
    expect(standoutClassOf(2.99, classes)?.from).toBe(1);
    expect(standoutClassOf(-1.2, classes)?.from).toBe(1);
    expect(standoutClassOf(0.99, classes)?.side).toBe('close');
    const plain = standoutClasses();
    expect(plain.map((c) => c.sense)).toEqual(['above', 'above', 'neutral', 'below', 'below']);
    // No red without a direction: below is the yellows, not the rating scale's worse arm.
    const red = standoutClasses('higher-is-better').filter((c) => c.sense === 'worse');
    expect(plain.filter((c) => c.side === 'below').map((c) => c.color)).not.toEqual(
      red.map((c) => c.color),
    );
    expect(senseOf('above', 'higher-is-better')).toBe('better');
    expect(senseOf('below')).toBe('below');
  });

  it('reads the level’s controls from the links and a place’s stand-outs from the file', () => {
    const links = {
      schemaVersion: 5,
      generatedAt: '',
      levels: [
        {
          countryCode: 'XX',
          level: 'nuts3',
          indicatorsTested: 0,
          pairsTested: 0,
          pairsStrong: 0,
          controls: TEST_STANDOUTS.controls,
          links: [],
        },
      ],
    };
    expect(standoutControls(links, 'XX', 'nuts3').map((c) => c.id)).toEqual(['size', 'wealth']);
    expect(standoutControls(links, 'XX', 'lau')).toEqual([]);
    expect(standoutControls(null, 'XX', 'nuts3')).toEqual([]);
    const own = placeStandouts(TEST_STANDOUTS, 'XX1');
    expect(own.map((s) => s.indicator.indicatorId)).toEqual(['doctors', 'schools']);
    expect(own[0].z).toBe(2.41);
    // Largest |z| first, whatever the file's order.
    const reversed = {
      ...TEST_STANDOUTS,
      places: [{ id: 'XX1', standouts: [...TEST_STANDOUTS.places[0].standouts].reverse() }],
    };
    expect(placeStandouts(reversed, 'XX1').map((s) => s.z)).toEqual([2.41, -2.17]);
    expect(placeStandouts(TEST_STANDOUTS, 'XX9')).toEqual([]);
  });

  it('links to the Stand-outs tab on the indicator, level, period and side', () => {
    expect(
      standoutsLink({ datasetId: 'xx-doctors', indicatorId: 'doctors' }, 'nuts3', '2024', 'above'),
    ).toEqual({
      commands: ['/analytics'],
      queryParams: {
        tab: 'standouts',
        soind: 'xx-doctors/doctors',
        solevel: 'nuts3',
        soperiod: '2024',
        sodir: 'above',
      },
    });
  });
});
