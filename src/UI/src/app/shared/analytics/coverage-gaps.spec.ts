import { ObservationsArtifact } from '../../interfaces/observations';
import { coverageGapCatalog } from '../../testing/flagged-data';
import { quantileScale } from '../colour/color-scale';
import {
  coverageGapCodes,
  mergeGaps,
  splitCoverageGaps,
  upperFirst,
  withCoverageGaps,
} from './coverage-gaps';
import { valueFlag } from './flags';
import { rankAt } from './insights';
import { ObservationIndex } from './observation-index';
import { rankedPlaceIds } from '../map/map-places';
import { placeProfile } from './place-profile';

/**
 * Shaped like ro-osm-pharmacies-per-10k: about three in four places have nothing mapped (0, flagged; 2,429 of 3,181
 * UATs), the others a real ratio. Without the split the zeros fill the low quantiles and the legend collapses.
 */
const dataset = coverageGapCatalog().datasets[0];
const rows: ObservationsArtifact['rows'] = [
  ['population', 'XX', '2024', 9, null],
  ...Array.from({ length: 24 }, (_, i) => ['population', `G${i}`, '2024', 0, 'gap'] as const),
  ['population', 'M1', '2024', 0.8, null],
  ['population', 'M2', '2024', 1.6, null],
  ['population', 'M3', '2024', 2.4, null],
  ['population', 'M4', '2024', 3.1, null],
  ['population', 'M5', '2024', 4.5, null],
  ['population', 'M6', '2024', 6.2, null],
  ['population', 'M7', '2024', 9.9, null],
];
const index = new ObservationIndex({
  datasetId: dataset.id,
  version: 'test',
  columns: ['indicator', 'geo', 'period', 'value', 'flag'],
  rows,
});
const places = [
  ...Array.from({ length: 24 }, (_, i) => `G${i}`),
  'M1',
  'M2',
  'M3',
  'M4',
  'M5',
  'M6',
  'M7',
];

describe('coverage gaps (ADR-0027)', () => {
  const values = index.valuesAt('population', '2024', places);

  it('reads the gap codes from the catalog, not from the code itself', () => {
    expect([...coverageGapCodes(dataset)]).toEqual(['gap']);
    expect(coverageGapCodes({ flags: [{ code: 'gap', label: 'x', count: 1 }] }).size).toBe(0);
    expect(valueFlag(dataset, 'gap')).toEqual({
      code: 'gap',
      label: 'none recorded in the volunteer map',
      described: true,
      coverageGap: true,
      explained: { datasetId: dataset.id, code: 'gap' },
    });
  });

  it('keeps flagged zeros out of the colour classes, so the classes do not collapse', () => {
    expect(quantileScale([...values.values()]).classes.length).toBeLessThanOrEqual(2);

    const split = splitCoverageGaps(values, index, dataset, 'population', '2024');
    expect(split.gaps.size).toBe(24);
    expect([...split.measured.keys()]).toEqual(['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7']);
    expect(split.labels).toEqual(['none recorded in the volunteer map']);

    const scale = withCoverageGaps(quantileScale([...split.measured.values()]), split);
    expect(scale.classes.length).toBe(7);
    expect(scale.classes[0].from).toBe(0.8);
    expect(scale.gap?.ids.has('G0')).toBe(true);
    expect(scale.gap?.label).toBe('none recorded in the volunteer map');
    expect(upperFirst(scale.gap!.label)).toBe('None recorded in the volunteer map');
  });

  it('changes nothing for a dataset without gap flags or an index of another dataset', () => {
    const plain = splitCoverageGaps(values, index, { id: dataset.id }, 'population', '2024');
    expect(plain.measured).toBe(values);
    expect(plain.gaps.size).toBe(0);
    const other = splitCoverageGaps(
      values,
      index,
      { ...dataset, id: 'other' },
      'population',
      '2024',
    );
    expect(other.gaps.size).toBe(0);
    const scale = quantileScale([1, 2]);
    expect(withCoverageGaps(scale, plain)).toBe(scale);
  });

  it('merges the gaps of two indicators (a bivariate map)', () => {
    const a = { measured: new Map(), gaps: new Set(['A']), labels: ['none mapped'] };
    const b = {
      measured: new Map(),
      gaps: new Set(['B']),
      labels: ['none mapped', 'not surveyed'],
    };
    const merged = mergeGaps(a, b);
    expect([...merged.gaps]).toEqual(['A', 'B']);
    expect(merged.labels).toEqual(['none mapped', 'not surveyed']);
    expect(withCoverageGaps(quantileScale([1]), merged).gap?.label).toBe(
      'none mapped or not surveyed',
    );
  });

  it('ranks measured values only: a flagged zero is never a real low', () => {
    const ranked = rankAt(
      index,
      'population',
      '2024',
      places,
      undefined,
      coverageGapCodes(dataset),
    );
    expect(ranked.map((r) => r.geoId)).toEqual(['M7', 'M6', 'M5', 'M4', 'M3', 'M2', 'M1']);
    // Without the codes every zero is ranked last, as before.
    expect(rankAt(index, 'population', '2024', places).length).toBe(31);
    // Map keyboard order and God's Eye ranks use the measured values.
    const split = splitCoverageGaps(values, index, dataset, 'population', '2024');
    expect(rankedPlaceIds(split.measured).at(-1)).toBe('M1');
  });

  it('gives a gap no rank in a place profile, but keeps its value and flag', () => {
    const [group] = placeProfile({
      placeId: 'G3',
      peerIds: new Set(places),
      countryId: 'XX',
      datasets: [dataset],
      indexes: new Map([[dataset.id, index]]),
    });
    const row = group.rows[0];
    expect(row.value).toBe(0);
    expect(row.rank).toBeNull();
    expect(row.of).toBe(7);
    expect(row.flag?.coverageGap).toBe(true);

    const [measured] = placeProfile({
      placeId: 'M1',
      peerIds: new Set(places),
      countryId: 'XX',
      datasets: [dataset],
      indexes: new Map([[dataset.id, index]]),
    });
    expect([measured.rows[0].rank, measured.rows[0].of]).toEqual([7, 7]);
  });
});
