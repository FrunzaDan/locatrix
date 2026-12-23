import { firstValueFrom, Observable, of } from 'rxjs';
import { DatasetInfo, IndicatorConcept } from '../../../interfaces/catalog';
import { testDataset } from '../../../testing/fake-data-source';
import { withCoverageGaps } from '../../analytics/coverage-gaps';
import { DatasetOutline } from '../../analytics/dataset-outline';
import { ObservationIndex } from '../../analytics/observation-index';
import { ObservationStore } from '../../analytics/observation-store.service';
import { categoryScale, quantileScale } from '../../colour/color-scale';
import {
  colourShares,
  countedPopulation,
  countFlags,
  nearestPeriod,
  populationCandidates,
  shareText,
  signedFormat,
  widestDifference,
} from './people-bars';

const LEVEL = 'nuts3';

function population(
  id: string,
  concept: IndicatorConcept,
  periods: string[],
  status: DatasetInfo['status'] = 'published',
): DatasetInfo {
  return testDataset({
    id,
    status,
    periods,
    geoLevels: ['country', LEVEL],
    indicators: [{ ...testDataset().indicators[0], id: 'people', concept }],
  });
}

const ids = (candidates: ReturnType<typeof populationCandidates>) =>
  candidates.map((c) => `${c.source.dataset.id} ${c.distance}`);

describe('nearestPeriod', () => {
  it('takes the nearest year, the earlier of two as near', () => {
    expect(nearestPeriod(['2011', '2021'], '2018')).toBe('2021');
    expect(nearestPeriod(['2010', '2020'], '2015')).toBe('2010');
    expect(nearestPeriod(['1992', '1993'], '1970')).toBe('1992');
    expect(nearestPeriod(['1992', '2026'], '2071-2100')).toBe('2026');
    expect(nearestPeriod([], '2020')).toBeNull();
  });

  it('takes the last period of the nearest year', () => {
    expect(nearestPeriod(['2020-Q1', '2020-Q4', '2021-Q1'], '2020')).toBe('2020-Q4');
  });
});

describe('populationCandidates', () => {
  const datasets = [
    population('registered', 'population.domicile', ['1992', '2021', '2025']),
    population('census', 'population.resident', ['2021']),
  ];

  it('puts the nearest year first, residents before registered when as near', () => {
    expect(ids(populationCandidates(datasets, 'XX', LEVEL, '2025'))).toEqual([
      'registered 0',
      'census 4',
    ]);
    expect(ids(populationCandidates(datasets, 'XX', LEVEL, '2021'))).toEqual([
      'census 0',
      'registered 0',
    ]);
    expect(ids(populationCandidates(datasets, 'XX', LEVEL, '1990'))[0]).toBe('registered 2');
  });

  it('counts the people of a population map with that population', () => {
    const mapped = { dataset: datasets[0], indicator: datasets[0].indicators[0] };
    expect(ids(populationCandidates(datasets, 'XX', LEVEL, '2021', mapped))[0]).toBe(
      'registered 0',
    );
  });

  it('has none where no population is published', () => {
    expect(populationCandidates(datasets, 'XX', 'lau', '2021')).toEqual([]);
    expect(populationCandidates(datasets, 'YY', LEVEL, '2021')).toEqual([]);
  });
});

/** Datasets whose rows are given; what was asked of the store is kept. */
class Store {
  readonly asked: string[] = [];
  constructor(
    private readonly rows: Readonly<Record<string, [string, string, number, string?][]>>,
  ) {}
  outline(datasetId: string): Observable<DatasetOutline> {
    this.asked.push(`outline ${datasetId}`);
    const rows = this.rows[datasetId];
    return of({
      datasetId,
      perYear: true,
      periods: (_i, _l, places) => [
        ...new Set(rows.filter((r) => places.has(r[0])).map((r) => r[1])),
      ],
    });
  }
  years(datasetId: string, years: Iterable<string>): Observable<ObservationIndex> {
    this.asked.push(`years ${datasetId} ${[...years].join()}`);
    return of(
      new ObservationIndex({
        schemaVersion: 5,
        datasetId,
        version: '1',
        attribution: '',
        columns: ['indicator', 'geo', 'period', 'value', 'flag'],
        rows: this.rows[datasetId].map(([geo, period, value, flag]) =>
          flag ? ['people', geo, period, value, flag] : ['people', geo, period, value],
        ),
      } as unknown as ConstructorParameters<typeof ObservationIndex>[0]),
    );
  }
}

describe('countedPopulation', () => {
  const places = new Set(['A', 'B']);
  const load = (store: Store, datasets: DatasetInfo[], period: string) =>
    firstValueFrom(
      countedPopulation(
        store as unknown as Pick<ObservationStore, 'outline' | 'years'>,
        populationCandidates(datasets, 'XX', LEVEL, period),
        LEVEL,
        places,
        period,
      ),
    );

  it('reads one dataset and one year when it holds the year', async () => {
    const store = new Store({
      census: [
        ['A', '2021', 5],
        ['B', '2021', 7],
      ],
    });
    const counted = await load(
      store,
      [
        population('census', 'population.resident', ['2021']),
        population('registered', 'population.domicile', ['2021']),
      ],
      '2021',
    );
    expect(counted?.concept).toBe('population.resident');
    expect([...counted!.values]).toEqual([
      ['A', 5],
      ['B', 7],
    ]);
    expect(store.asked).toEqual(['outline census', 'years census 2021']);
  });

  it('passes over a year the dataset holds only for the country', async () => {
    const store = new Store({
      residents: [
        ['XX', '2026', 12],
        ['A', '2025', 5],
        ['B', '2025', 6],
      ],
      registered: [
        ['A', '2026', 8],
        ['B', '2026', 9, 'p'],
      ],
    });
    const registered = {
      ...population('registered', 'population.domicile', ['2026']),
      flags: [{ code: 'p', label: 'provisional', count: 1 }],
    };
    const counted = await load(
      store,
      [population('residents', 'population.resident', ['2025', '2026']), registered],
      '2026',
    );
    expect(counted?.source.dataset.id).toBe('registered');
    expect(counted?.period).toBe('2026');
    expect(counted?.flags).toEqual([{ label: 'provisional', count: 1 }]);
  });

  it('is null without a population', async () => {
    expect(await load(new Store({}), [], '2021')).toBeNull();
    const country = new Store({ residents: [['XX', '2021', 12]] });
    expect(
      await load(country, [population('residents', 'population.resident', ['2021'])], '2021'),
    ).toBeNull();
  });
});

describe('colourShares', () => {
  const places = new Set(['A', 'B', 'C', 'D', 'E']);
  const people = new Map([
    ['A', 100],
    ['B', 200],
    ['C', 300],
    ['D', 400],
  ]);

  it('puts every place in one colour, with no data and coverage gaps apart, and adds up', () => {
    const values = new Map([
      ['A', 1],
      ['B', 1],
      ['C', 9],
      ['D', 0],
    ]);
    const scale = withCoverageGaps(quantileScale([1, 2, 8, 9], 2), {
      measured: values,
      gaps: new Set(['D']),
      labels: ['none mapped'],
    });
    const shares = colourShares(scale, values, people, places);
    expect(shares.rows.map((r) => [r.entry, r.places, r.people])).toEqual([
      ['c0', 2, 300],
      ['c1', 1, 300],
      ['noData', 1, 0],
      ['gap', 1, 400],
    ]);
    // Its places all have 1: never "1 – 5", where the next colour starts.
    expect(shares.rows.map((r) => r.extent)).toEqual([[1, 1], [9, 9], null, null]);
    expect(shares.places).toBe(5);
    expect(shares.people).toBe(1000);
    expect(shares.uncounted).toBe(1);
    const total = (key: 'placeShare' | 'peopleShare') =>
      shares.rows.reduce((sum, r) => sum + r[key], 0);
    expect(total('placeShare')).toBeCloseTo(1);
    expect(total('peopleShare')).toBeCloseTo(1);
  });

  it('keeps apart two categories drawn in one colour, and an unknown code as no data', () => {
    const scale = categoryScale([
      { code: 1, label: 'one', color: '#d62b2b' },
      { code: 2, label: 'two', color: '#d62b2b' },
      { code: 3, label: 'three', color: '#1f5fbf' },
    ]);
    const values = new Map([
      ['A', 1],
      ['B', 2],
      ['C', 2],
      ['D', 8],
    ]);
    const shares = colourShares(scale, values, people, places);
    expect(shares.rows.map((r) => [r.range?.label ?? r.entry, r.places])).toEqual([
      ['one', 1],
      ['two', 2],
      ['noData', 2],
    ]);
  });

  it('names the colour with many places and few people, never the places without a value', () => {
    const values = new Map([
      ['A', 1],
      ['B', 1],
      ['C', 9],
    ]);
    const shares = colourShares(quantileScale([1, 2, 8, 9], 2), values, people, places);
    // No data: 2 of 5 places and 400 of 1,000 people; the low colour: 2 of 5 and 300.
    expect(widestDifference(shares)?.places).toBe(2);
    expect(widestDifference(shares)?.people).toBe(300);
    // Only the places without a value have fewer people than places: the colour that differs is named.
    const crowded = colourShares(quantileScale([9]), new Map([['D', 9]]), people, places);
    expect(widestDifference(crowded)?.people).toBe(400);
    const even = colourShares(
      quantileScale([1]),
      new Map([...places].map((id) => [id, 1])),
      people,
      places,
    );
    expect(widestDifference(even)).toBeNull();
  });
});

describe('countFlags', () => {
  it('counts each flag in words and leaves out coverage gaps', () => {
    const flags = { A: 'small', B: 'small', C: 'gap', D: null } as const;
    expect(
      countFlags(['A', 'B', 'C', 'D'], (id) => {
        const label = flags[id as keyof typeof flags];
        return label
          ? {
              code: label,
              label,
              described: true,
              ...(label === 'gap' ? { coverageGap: true as const } : {}),
            }
          : null;
      }),
    ).toEqual([{ label: 'small', count: 2 }]);
  });
});

describe('signedFormat', () => {
  it('writes the sign of a change, and none when it rounds to zero', () => {
    const days = signedFormat((v) => `${v.toFixed(1)} days`);
    expect([-24.1, 2, 0, 0.04, -0.04].map(days)).toEqual([
      '−24.1 days',
      '+2.0 days',
      '0.0 days',
      '0.0 days',
      '0.0 days',
    ]);
  });
});

describe('shareText', () => {
  it('never says nothing or everything for a share that is not', () => {
    const text = (share: number) => shareText(share).replace(/\s/g, ' ');
    expect(text(0.3593)).toMatch(/^35\.9 ?%$/);
    expect(text(0)).toMatch(/^0\.0/);
    expect(text(0.0001)).toMatch(/^< 0\.1/);
    expect(text(0.9999)).toMatch(/^> 99\.9/);
    expect(text(1)).toMatch(/^100\.0/);
  });
});
