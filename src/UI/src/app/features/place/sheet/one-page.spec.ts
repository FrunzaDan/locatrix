import { WrittenFigure, WrittenView } from '../../../core/stores/country-content';
import { DatasetInfo, SourceInfo } from '../../../interfaces/catalog';
import { PlaceArtifact, PlaceDataset, PlaceLatest } from '../../../interfaces/place';
import { testDataset } from '../../../testing/fake-data-source';
import { AGES, testFile, testView } from '../views/generations/generations-fixture';
import {
  agesOf,
  creditText,
  examResults,
  moreRows,
  plainReading,
  registeredPeople,
  sourcesUsed,
} from './one-page';

const figure = (id: string, group: string, datasetId: string): WrittenFigure => ({
  id,
  group,
  refs: [{ datasetId, indicatorId: id }],
  label: null,
  text: () => '',
});
const VIEW: WrittenView = {
  text: () => '',
  figures: [
    figure('people', 'people', 'xx-people'),
    figure('passed', 'exam', 'xx-exam'),
    figure('births', 'births', 'xx-births'),
    figure('area', 'more', 'xx-area'),
  ],
};

const indicator = (id: string, unit = 'persons', decimals = 0, extra = {}) => ({
  id,
  name: id,
  unit,
  aggregation: 'sum' as const,
  decimals,
  derivedLevels: [],
  ...extra,
});
const years = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
const EXAM_COUNTS = {
  counts: {
    count: { dataset: 'xx-exam', indicator: 'passers' },
    of: { dataset: 'xx-exam', indicator: 'takers' },
    scale: 100,
  },
};
const FLAGS = [
  { code: 'small', label: 'small group', count: 1, smallGroup: true },
  { code: 'b', label: 'break', count: 1, seriesBreak: true },
  { code: 'p', label: 'provisional', count: 1 },
];
const DATASETS: DatasetInfo[] = [
  testDataset({ id: AGES, periods: years(1992, 2026) }),
  testDataset({
    id: 'xx-people',
    periods: years(1992, 2026),
    indicators: [indicator('people')],
    flags: FLAGS,
  }),
  testDataset({
    id: 'xx-exam',
    sourceIds: ['school'],
    periods: years(2020, 2026),
    indicators: [
      indicator('passed', '%', 1, EXAM_COUNTS),
      indicator('passers'),
      indicator('takers'),
    ],
    flags: FLAGS,
  }),
  testDataset({
    id: 'xx-births',
    periods: ['2025'],
    indicators: [indicator('births')],
    flags: FLAGS,
  }),
  testDataset({ id: 'xx-area', periods: ['2026'], indicators: [indicator('area', 'km²', 2)] }),
];

type Column = readonly (number | null)[];
const dataset = (
  id: string,
  periods: readonly string[],
  values: Readonly<Record<string, Column>>,
  extra: { flags?: (string | null)[]; latest?: Partial<PlaceLatest> } = {},
) =>
  ({
    id,
    version: '1',
    periods,
    indicators: Object.entries(values).map(([name, v], i) => ({
      id: name,
      values: v,
      ...(i === 0 ? extra : {}),
    })),
  }) as unknown as PlaceDataset;
const place = (...datasets: PlaceDataset[]) => ({ datasets }) as unknown as PlaceArtifact;

describe('the numbers of the printed page', () => {
  it('reads the registered people of every year, the latest one and the rank', () => {
    const file = place(
      dataset(
        'xx-people',
        ['1992', '2026'],
        { people: [100, 90] },
        {
          latest: { period: '2026', value: 90, rank: 3, of: 5 },
        },
      ),
    );
    expect(registeredPeople(VIEW, undefined, file, DATASETS)).toMatchObject({
      years: [
        { year: 1992, value: 100 },
        { year: 2026, value: 90 },
      ],
      now: { year: 2026, value: 90 },
      tableStart: 1992,
      cut: null,
      rank: { rank: 3, of: 5 },
    });
    expect(registeredPeople(VIEW, undefined, place(), DATASETS)).toBeNull();
  });

  it('leaves out the years before a split or a break, and a latest value that is old or flagged', () => {
    const split = testFile({ count: (_, year) => (year < 2005 ? 400 : 100) });
    const people = dataset('xx-people', years(1992, 2026), {
      people: years(1992, 2026).map((y) => (Number(y) < 2005 ? 7200 : 1800)),
    });
    const cut = registeredPeople(VIEW, testView(), place(...split.datasets, people), DATASETS);
    expect(cut?.years[0]).toEqual({ year: 2005, value: 1800 });
    expect(cut?.cut).toMatchObject({ toYear: 2005, before: 7200, after: 1800 });

    const broken = place(
      dataset(
        'xx-people',
        ['1992', '2010', '2026'],
        { people: [9, 5, 6] },
        {
          flags: [null, 'b', 'p'],
        },
      ),
    );
    const own = registeredPeople(VIEW, undefined, broken, DATASETS);
    expect(own?.years.map((y) => y.year)).toEqual([2010, 2026]);
    expect(own?.now).toBeNull();
    const old = place(dataset('xx-people', ['1992', '2020'], { people: [9, 5] }));
    expect(registeredPeople(VIEW, undefined, old, DATASETS)?.now).toBeNull();
  });

  it('splits the ages in three, in the first and the last year', () => {
    const ages = agesOf(testView(), testFile(), DATASETS);
    // Three groups up to 14, ten from 15 to 64, five from 65; 100 people in each.
    expect(ages?.first).toEqual({ year: 1992, children: 300, adults: 1000, older: 500 });
    expect(ages?.last.year).toBe(2026);
    expect(agesOf(testView(), testFile({ from: 2026 }), DATASETS)?.first).toBeNull();
    expect(agesOf(undefined, testFile(), DATASETS)).toBeNull();
    expect(agesOf(testView(), place(), DATASETS)).toBeNull();
  });

  it('gives an exam its counts, the country for a large group, three years together for a small one', () => {
    const exam = (takers: Column, flags?: (string | null)[]) =>
      place(
        dataset(
          'xx-exam',
          years(2024, 2026),
          { passed: [50, 50, 50], passers: takers.map((t) => (t ?? 0) / 2), takers },
          { flags, latest: { period: '2026', value: 50, of: 9, countryValue: 70 } },
        ),
      );
    const [large] = examResults(VIEW, exam([40, 40, 40]), DATASETS, false);
    expect(large).toMatchObject({
      counts: { count: 20, of: 40 },
      small: false,
      pooled: null,
      country: 70,
      used: { periods: ['2026'] },
    });
    expect(examResults(VIEW, exam([40, 40, 40]), DATASETS, true)[0].country).toBeNull();
    const [small] = examResults(VIEW, exam([12, 10, 8], [null, null, 'small']), DATASETS, false);
    expect(small).toMatchObject({
      small: true,
      country: null,
      pooled: { count: 15, of: 30, from: '2024', to: '2026', value: 50 },
      used: { periods: ['2024', '2026'] },
    });
    expect(examResults(VIEW, place(), DATASETS, false)).toEqual([]);
  });

  it('keeps a flag beside a figure and out of a sentence', () => {
    const file = place(
      dataset('xx-births', ['2025'], { births: [24] }, { flags: ['p'] }),
      dataset('xx-area', ['2026'], { area: [97.1] }),
    );
    expect(plainReading(VIEW, 'births', file, DATASETS)).toBeNull();
    expect(
      moreRows(VIEW, ['more', 'births'], file, DATASETS).map((r) => [r.id, r.value, r.period]),
    ).toEqual([
      ['births', '24 people (provisional)', '2025'],
      ['area', '97.10 km²', '2026'],
    ]);
  });

  it('names each source once with the years used', () => {
    const used = [
      { datasetId: 'xx-people', periods: ['1992', '2026'] },
      { datasetId: 'xx-births', periods: ['2025'] },
      { datasetId: 'xx-exam', periods: ['2026-2027'] },
      { datasetId: 'xx-area', periods: [] },
    ];
    const sources = (ids: readonly string[]) =>
      ids.map((id) => ({ id, attribution: 'Office' }) as SourceInfo);
    expect(sourcesUsed(used, DATASETS, sources)).toEqual([
      { sourceId: 'src', years: '1992–2026' },
      { sourceId: 'school', years: '2026' },
    ]);
    // A source of other years than those used is not named.
    const old = (ids: readonly string[]) =>
      ids.map(
        (id) => ({ id, attribution: id === 'src' ? 'Old files 1970–1980' : '' }) as SourceInfo,
      );
    expect(
      sourcesUsed(
        [{ datasetId: 'xx-people', periods: ['1992'] }],
        [{ ...DATASETS.find((d) => d.id === 'xx-people')!, sourceIds: ['src', 'school'] }],
        old,
      ).map((s) => s.sourceId),
    ).toEqual(['school']);
  });

  it('names a licence once, by its id when the attribution has it', () => {
    const licence = {
      id: 'CC-BY-4.0',
      name: 'Creative Commons Attribution 4.0',
      url: '',
      commercialUse: 'allowed' as const,
    };
    expect(creditText({ attribution: 'Office (CC BY 4.0)', licence }, '2025')).toBe(
      'Office (CC BY 4.0) · 2025',
    );
    expect(creditText({ attribution: 'Office', licence }, '')).toBe(
      'Office · Creative Commons Attribution 4.0',
    );
    const unstated = {
      id: 'not-stated',
      name: 'No licence given (site.org names none); public, reusable with credit',
    } as SourceInfo['licence'];
    const attribution = 'Office (no licence; public, reusable with credit)';
    expect(creditText({ attribution, licence: unstated }, '2025')).toBe(`${attribution} · 2025`);
    // It says its own years: the years used would contradict them.
    expect(creditText({ attribution: 'Budgets 1999–2014 (CC BY 4.0)', licence }, '2025')).toBe(
      'Budgets 1999–2014 (CC BY 4.0)',
    );
  });
});
