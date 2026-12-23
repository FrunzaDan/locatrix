import { signal } from '@angular/core';
import { DatasetInfo } from '../../interfaces/catalog';
import { PlaceArtifact, PlaceIndicator, PlaceLatest } from '../../interfaces/place';
import { decimalsApart, PlaceViewContext, rowView } from './place-row-view';

/** The exam pass rate of a small place, as `ro-school-exams` publishes it (Biertan, 2026). */
function passRate(latest: Partial<PlaceLatest>) {
  const dataset = {
    id: 'exam',
    title: 'Exam',
    sourceIds: [],
    geoLevels: ['lau'],
    flags: [{ code: 'few', label: 'small group, not ranked', count: 1, smallGroup: true }],
  } as unknown as DatasetInfo;
  const indicator = {
    id: 'rate',
    name: 'Average at least 5',
    unit: '%',
    decimals: 1,
    aggregation: 'none' as const,
    direction: 'higher-is-better' as const,
    derivedLevels: [],
    counts: {
      count: { dataset: 'exam', indicator: 'passed' },
      of: { dataset: 'exam', indicator: 'present' },
      scale: 100,
    },
  };
  const entry = {
    id: 'rate',
    values: [27.3, 50, 27.3],
    latest: { period: '2026', value: 27.3, of: 1300, countryValue: 70.1, ...latest },
  } as unknown as PlaceIndicator;
  const file = {
    datasets: [
      {
        id: 'exam',
        periods: ['2024', '2025', '2026'],
        indicators: [
          entry,
          { id: 'present', values: [11, 12, 11] },
          { id: 'passed', values: [3, 6, 3] },
        ],
      },
    ],
    peers: { count: 1300 },
  } as unknown as PlaceArtifact;
  const context = {
    catalog: {
      boundaryLevels: () => ['lau'],
      levelCount: () => '',
      indicatorOption: () => ({ indicator: { unit: 'candidates' } }),
    },
    entity: signal({ id: 'P', name: 'P', level: 'lau', parentId: 'C', countryCode: 'XX' }),
    level: signal('lau'),
    levelNoun: signal('UATs'),
    place: signal(file),
    isCountry: signal(false),
    countryName: signal('Testland'),
  } as unknown as PlaceViewContext;
  return { context, row: { dataset, indicator, entry, series: [] } };
}

describe('rowView: the counts behind a share (ADR-0103)', () => {
  it('writes a small group’s counts and three years together, and judges it nowhere', () => {
    const { context, row } = passRate({ flag: 'few' });
    const view = rowView(context, row);
    expect(view.counts).toBe('3 of 11 candidates');
    expect(view.pooled).toContain('2024–2026 together: 12 of 34 candidates (35.3');
    expect([view.comparison, view.rank, view.percentile, view.meter]).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(view.flag?.label).toBe('small group, not ranked');
  });

  it('writes the counts of a large enough group, with its rank and comparison and no pooled share', () => {
    const { context, row } = passRate({ rank: 1290, percentile: 0.8 });
    const view = rowView(context, row);
    expect(view.counts).toBe('3 of 11 candidates');
    expect(view.pooled).toBeNull();
    expect(view.comparison?.text).toContain('Testland');
    expect(view.percentile).toContain('UATs');
  });

  it('gives no counts for a larger area’s value: they are not in the place’s file', () => {
    const { context, row } = passRate({});
    const view = rowView(context, row, { id: 'C', name: 'County', level: 'nuts3' });
    expect([view.counts, view.pooled]).toEqual([null, null]);
  });
});

describe('decimalsApart', () => {
  it('keeps the indicator’s decimals when the two already read differently, or are equal', () => {
    expect(decimalsApart(7, 3.9, 0)).toEqual({ value: 0, reference: 0 });
    expect(decimalsApart(0, 0, 0)).toEqual({ value: 0, reference: 0 });
  });

  it('gives the reference the decimals it needs', () => {
    // "0 units, lower than the average (0.03 units)".
    expect(decimalsApart(0, 0.03, 0)).toEqual({ value: 0, reference: 2 });
    expect(decimalsApart(0, 0.004, 1)).toEqual({ value: 1, reference: 3 });
    expect(decimalsApart(18.34, 18.27, 1)).toEqual({ value: 1, reference: 2 });
  });

  it('gives the value more only when its own rounding hides the side it lies on', () => {
    // 0.19 beside "higher than (0.191)" would contradict itself: 0.194 beside 0.191.
    expect(decimalsApart(0.1944, 0.1911, 2)).toEqual({ value: 3, reference: 3 });
  });

  it('keeps the indicator’s decimals for a difference too small to write', () => {
    expect(decimalsApart(1, 1 + 1e-9, 0)).toEqual({ value: 0, reference: 0 });
  });
});
