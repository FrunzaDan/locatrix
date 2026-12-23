import { IndicatorDefinition } from '../../interfaces/catalog';
import { ObservationsArtifact } from '../../interfaces/observations';
import { PlaceArtifact } from '../../interfaces/place';
import { coverageGapCatalog } from '../../testing/flagged-data';
import { quantileScale, unrankedIds } from '../colour/color-scale';
import {
  rankedValues,
  rankedValuesAt,
  splitCoverageGaps,
  unrankedCodes,
  withCoverageGaps,
  withViewedSmallGroups,
} from './coverage-gaps';
import { flagLegend, flagTitle, isJudged, valueFlag } from './flags';
import { ObservationIndex } from './observation-index';
import {
  countOfText,
  countsBehind,
  countUnit,
  isSmallCount,
  pooledCounts,
  pooledText,
  standOutEnd,
} from './small-groups';

const base = coverageGapCatalog().datasets[0];
const dataset = {
  ...base,
  flags: [
    ...(base.flags ?? []),
    { code: 'few', label: 'small group (fewer than 20), not ranked', count: 1, smallGroup: true },
  ],
};
const rows: ObservationsArtifact['rows'] = [
  ['population', 'A', '2024', 10, null],
  ['population', 'B', '2024', 20, 'few'],
  ['population', 'C', '2024', 30, null],
  ['population', 'D', '2024', 0, 'gap'],
];
const index = new ObservationIndex({
  datasetId: dataset.id,
  version: 'test',
  columns: ['indicator', 'geo', 'period', 'value', 'flag'],
  rows,
});
const ids = new Set(['A', 'B', 'C', 'D']);

describe('small groups in rankings (ADR-0103)', () => {
  const split = splitCoverageGaps(
    index.valuesAt('population', '2024', ids),
    index,
    dataset,
    'population',
    '2024',
  );

  it('keeps a small group among the coloured values and out of the ranked ones', () => {
    expect([...split.measured.keys()]).toEqual(['A', 'B', 'C']);
    expect([...split.small!]).toEqual(['B']);
    expect([...rankedValues(split).keys()]).toEqual(['A', 'C']);
    const option = { dataset, indicator: dataset.indicators[0] };
    expect([...rankedValuesAt(index, option, '2024', ids).keys()]).toEqual(['A', 'C']);
    expect([...unrankedCodes(dataset)].sort()).toEqual(['few', 'gap']);
  });

  it('takes the small groups of a computed view from its own flags, either end of a change', () => {
    const few = { code: 'few/x', label: 'few', described: true, smallGroup: true } as const;
    const flag = (id: string) => (id === 'A' ? few : null);
    expect([...withViewedSmallGroups(split, { computed: true, flag }).small!].sort()).toEqual([
      'A',
      'B',
    ]);
    expect(withViewedSmallGroups(split, { computed: false, flag })).toBe(split);
  });

  it('marks the places on the scale, so maps and strips rank and judge neither', () => {
    const scale = withCoverageGaps(quantileScale([...split.measured.values()]), split);
    expect([...unrankedIds(scale)!].sort()).toEqual(['B', 'D']);
    expect(scale.gap?.ids.has('B')).toBe(false);
    expect(unrankedIds(quantileScale([1, 2]))).toBeUndefined();
  });

  it('says what the flag means as the app’s own note, not as a source’s code', () => {
    const flag = valueFlag(dataset, 'few')!;
    expect(flag.smallGroup).toBe(true);
    expect(flagTitle(flag)).toBe('small group (fewer than 20), not ranked');
    expect(flagLegend([flag])).toBe('small group (fewer than 20), not ranked');
    expect(isJudged(flag)).toBe(false);
    expect(isJudged(valueFlag(dataset, 'gap'))).toBe(false);
    expect(isJudged(valueFlag(dataset, 'p'))).toBe(true);
    expect(isJudged(null)).toBe(true);
  });
});

describe('low counts and stand-outs', () => {
  const count = { aggregation: 'sum', decimals: 0 } as const;
  const last = { of: 100, tied: 0, percentile: 0 };

  it('never lets "1 firm" stand out as low', () => {
    expect(standOutEnd(count, { ...last, value: 1 })).toBeNull();
    expect(standOutEnd(count, { ...last, value: 19 })).toBeNull();
    expect(standOutEnd(count, { ...last, value: 20 })).toBe('bottom');
  });

  it('keeps a low count at the top, and a low share or amount', () => {
    expect(standOutEnd(count, { ...last, percentile: 100, value: 3 })).toBe('top');
    expect(standOutEnd({ aggregation: 'none', decimals: 1 }, { ...last, value: 1 })).toBe('bottom');
    expect(isSmallCount({ aggregation: 'sum', decimals: 2 }, 1)).toBe(false);
  });

  it('keeps a balance below 0, which is no count of a few', () => {
    expect(standOutEnd(count, { ...last, value: -4044 })).toBe('bottom');
  });
});

describe('the counts behind a share', () => {
  const share = {
    unit: '%',
    decimals: 1,
    counts: {
      count: { dataset: 'exam', indicator: 'passed' },
      of: { dataset: 'exam', indicator: 'present' },
      scale: 100,
    },
  } as unknown as IndicatorDefinition;
  const place = (present: (number | null)[], passed: (number | null)[]) =>
    ({
      datasets: [
        {
          id: 'exam',
          periods: ['2023', '2024', '2025', '2026'],
          indicators: [
            { id: 'present', values: present },
            { id: 'passed', values: passed },
          ],
        },
      ],
    }) as unknown as PlaceArtifact;
  // Biertan (RO_144198), national evaluation, ro-school-exams.
  const biertan = place([null, 11, 12, 11], [null, 3, 6, 3]);

  it('writes them from the place’s file', () => {
    const counts = countsBehind(biertan, share, '2026')!;
    expect(counts).toEqual({ count: 3, of: 11 });
    expect(countOfText(counts, 'candidates')).toBe('3 of 11 candidates');
  });

  it('adds up three years and divides the sums', () => {
    const pooled = pooledCounts(biertan, share, '2026')!;
    expect({ ...pooled, value: pooled.value.toFixed(1) }).toEqual({
      count: 12,
      of: 34,
      from: '2024',
      to: '2026',
      value: '35.3',
    });
    expect(pooledText(pooled, 'candidates', share)).toMatch(
      /^2024–2026 together: 12 of 34 candidates \(35\.3\s?%\)$/,
    );
  });

  it('says nothing when a count is missing, a year has none or the catalog names none', () => {
    expect(countsBehind(place([1, 2, 3, null], [1, 1, 1, null]), share, '2026')).toBeNull();
    expect(countsBehind(place([0, 0, 0, 0], [0, 0, 0, 0]), share, '2026')).toBeNull();
    expect(pooledCounts(place([5, null, 12, 11], [1, null, 6, 3]), share, '2026')).toBeNull();
    expect(pooledCounts(biertan, share, '2026-05')).toBeNull();
    expect(countsBehind(biertan, {}, '2026')).toBeNull();
    expect(countsBehind(null, share, '2026')).toBeNull();
  });

  it('names what is counted: the catalog’s word, else the second count’s unit', () => {
    const catalog = {
      indicatorOption: () => ({ indicator: { unit: 'candidates' } }),
    } as unknown as Parameters<typeof countUnit>[0];
    expect(countUnit(catalog, share)).toBe('candidates');
    const births = { counts: { ...share.counts!, unit: 'live births' } };
    expect(countUnit(catalog, births)).toBe('live births');
  });
});
