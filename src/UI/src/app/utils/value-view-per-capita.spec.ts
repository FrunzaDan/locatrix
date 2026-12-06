import { DatasetInfo, IndicatorConcept } from '../interfaces/catalog';
import { testDataset } from '../testing/fake-data-source';
import { ObservationIndex } from './observation-index';
import {
  chooseScale,
  perAreaOption,
  perCapitaNeeds,
  perCapitaOption,
  populationPeriodsFor,
  scaledDecimals,
  usedPopulationPeriod,
} from './value-view-per-capita';
import { viewNeeds, viewOptions, viewValues, ViewContext, ViewInputs } from './value-view';

const sumIndicator = (id: string, name = id, concept?: IndicatorConcept) => ({
  id,
  name,
  description: '',
  unit: 'EUR',
  aggregation: 'sum' as const,
  decimals: 0,
  derivedLevels: [],
  ...(concept ? { concept } : {}),
});

const spend = testDataset({
  id: 'xx-spend',
  title: 'Spending',
  geoLevels: ['country', 'nuts3', 'lau'],
  periods: ['2023', '2024'],
  indicators: [sumIndicator('spend', 'Spending')],
});
const pop = testDataset({
  id: 'xx-pop',
  title: 'Population',
  geoLevels: ['country', 'nuts3', 'lau'],
  periods: ['2022', '2023'],
  flags: [{ code: 'p', label: 'provisional', count: 1 }],
  indicators: [sumIndicator('population', 'Population', 'population.domicile')],
});
const census = testDataset({
  id: 'xx-census',
  title: 'Census',
  geoLevels: ['country', 'lau'],
  periods: ['2021'],
  indicators: [sumIndicator('residents', 'Residents', 'population.resident')],
});
const area = testDataset({
  id: 'xx-area',
  title: 'Area',
  geoLevels: ['country', 'lau', 'nuts3'],
  periods: ['2020', '2021'],
  indicators: [sumIndicator('area_km2', 'Area', 'area.km2')],
});
const datasets: readonly DatasetInfo[] = [spend, pop, census, area];
const content = {
  levelPlurals: {},
  dashboard: { kpis: [], rankings: [] },
  correlationTemplates: async () => [],
};

function contextFor(
  dataset: DatasetInfo,
  level: ViewContext['subject']['level'],
  period = '2024',
): ViewContext {
  return {
    subject: { dataset, indicator: dataset.indicators[0], level, period },
    periods: [period],
    content,
    datasets,
  };
}

const col = ['indicator', 'geo', 'period', 'value', 'flag'] as const;
const spendIndex = new ObservationIndex({
  datasetId: 'xx-spend',
  version: 't',
  columns: col,
  rows: [
    ['spend', 'XX', '2024', 3000, null],
    ['spend', 'A', '2024', 1000, 'e'],
    ['spend', 'B', '2024', 2000, null],
    ['spend', 'C', '2024', 500, null],
    ['spend', 'D', '2024', 700, null],
    ['spend', 'E', '2024', 900, null],
  ],
});
const popIndex = new ObservationIndex({
  datasetId: 'xx-pop',
  version: 't',
  columns: col,
  rows: [
    ['population', 'XX', '2023', 3000, null],
    ['population', 'A', '2023', 100, 'p'],
    ['population', 'B', '2023', 400, null],
    ['population', 'D', '2023', 0, null],
    ['population', 'A', '2022', 90, null],
  ],
});
const areaIndex = new ObservationIndex({
  datasetId: 'xx-area',
  version: 't',
  columns: col,
  rows: [
    ['area_km2', 'A', '2020', 5, null],
    ['area_km2', 'A', '2021', 10, null],
    ['area_km2', 'B', '2021', 8, null],
    ['area_km2', 'XX', '2021', 100, null],
  ],
});

function inputs(view: 'pop' | 'area', period = '2024'): ViewInputs {
  const context = contextFor(spend, 'nuts3', period);
  return {
    ...context.subject,
    countryCode: 'XX',
    placeIds: new Set(['A', 'B', 'C', 'D', 'E']),
    index: spendIndex,
    extra: new Map([
      [view === 'pop' ? 'xx-pop' : 'xx-area', view === 'pop' ? popIndex : areaIndex],
    ]),
    context,
  };
}

describe('per inhabitant and per km² options', () => {
  it('offers both for a sum at a level that has the population and the area', () => {
    const kinds = viewOptions(contextFor(spend, 'nuts3')).map((o) => o.kind);
    expect(kinds).toContain('perCapita');
    expect(kinds).toContain('perArea');
  });

  it('lists the level population indicators as choices, the first as default', () => {
    const option = perCapitaOption(contextFor(spend, 'lau'));
    expect(option?.choices?.map((c) => c.value)).toEqual([
      'xx-pop/population',
      'xx-census/residents',
    ]);
    expect(option?.view).toEqual({
      kind: 'perCapita',
      population: { datasetId: 'xx-pop', indicatorId: 'population' },
    });
  });

  it('lists only the population indicators whose dataset has the level', () => {
    const option = perCapitaOption(contextFor(spend, 'nuts3'));
    expect(option?.choices?.map((c) => c.value)).toEqual(['xx-pop/population']);
  });

  it('is never offered for a population or an area indicator itself', () => {
    for (const d of [pop, census, area]) {
      expect(perCapitaOption(contextFor(d, 'lau'))).toBeNull();
      expect(perAreaOption(contextFor(d, 'lau'))).toBeNull();
    }
  });

  it('is not offered for a rate (aggregation other than sum)', () => {
    const rate = testDataset({
      id: 'xx-rate',
      geoLevels: ['nuts3'],
      indicators: [{ ...sumIndicator('rate'), aggregation: 'none' }],
    });
    expect(perCapitaOption(contextFor(rate, 'nuts3'))).toBeNull();
    expect(perAreaOption(contextFor(rate, 'nuts3'))).toBeNull();
  });

  it('offers no per km² at a level without an area dataset', () => {
    const region = testDataset({
      id: 'xx-region',
      geoLevels: ['nuts2'],
      indicators: [sumIndicator('x')],
    });
    const regionPop = { ...pop, geoLevels: ['nuts2' as const] };
    const context = { ...contextFor(region, 'nuts2'), datasets: [region, regionPop, area] };
    expect(perCapitaOption(context)).not.toBeNull();
    expect(perAreaOption(context)).toBeNull();
  });
});

describe('population periods', () => {
  it('asks for every period up to the year (the level one and each place fallback)', () => {
    expect(populationPeriodsFor(['2020', '2022', '2023', '2025'], '2023')).toEqual([
      '2020',
      '2022',
      '2023',
    ]);
    expect(populationPeriodsFor(['2020', '2022'], '2024')).toEqual(['2020', '2022']);
    expect(populationPeriodsFor(['2025'], '2024')).toEqual([]);
  });

  it('uses the same year when held, else the latest earlier one, never a later one', () => {
    expect(usedPopulationPeriod(['2022', '2023'], '2023')).toBe('2023');
    expect(usedPopulationPeriod(['2022', '2023'], '2024')).toBe('2023');
    expect(usedPopulationPeriod(['2025'], '2024')).toBeNull();
  });

  it('needs the population dataset with those periods, the area dataset whole', () => {
    const context = contextFor(spend, 'nuts3');
    const capita = viewNeeds(
      { kind: 'perCapita', population: { datasetId: 'xx-pop', indicatorId: 'population' } },
      context,
    );
    expect(capita).toEqual([{ datasetId: 'xx-pop', periods: ['2022', '2023'] }]);
    expect(perCapitaNeeds({ kind: 'perArea' }, context)).toEqual([
      { datasetId: 'xx-area', periods: null },
    ]);
  });
});

describe('scale', () => {
  it('picks the smallest multiplier that makes the median at least 1', () => {
    expect(chooseScale([5, 7, 9])).toBe(1);
    expect(chooseScale([0.3, 0.4, 0.5])).toBe(1000);
    expect(chooseScale([0.0004, 0.0005, 0.0006])).toBe(100000);
    expect(chooseScale([0, 0])).toBe(1);
    expect(chooseScale([0.0000001])).toBe(100000);
  });

  it('shows fewer decimals for larger values', () => {
    expect([scaledDecimals(250), scaledDecimals(12), scaledDecimals(1.5)]).toEqual([0, 1, 2]);
  });
});

describe('per inhabitant values', () => {
  const view = {
    kind: 'perCapita' as const,
    population: { datasetId: 'xx-pop', indicatorId: 'population' },
  };

  it('divides by the population of the latest earlier year and names it', () => {
    const viewed = viewValues(view, inputs('pop'));
    expect(viewed.unavailable).toBeNull();
    expect(viewed.computed).toBe(true);
    // A: 1000/100 = 10, B: 2000/400 = 5; median 7.5 >= 1 so scale 1.
    expect([...viewed.values()]).toEqual([
      ['A', 10],
      ['B', 5],
    ]);
    expect(viewed.label).toContain('population 2023');
    expect(viewed.label).toContain('(computed)');
    expect(viewed.label).toContain('per inhabitant');
    expect(viewed.unit).toContain('per inhabitant');
    expect(viewed.aggregation).toBe('none');
    expect(viewed.countryValue).toBe(1);
  });

  it('uses the same year when the population has it', () => {
    const viewed = viewValues(view, inputs('pop', '2023'));
    // the spend index has no 2023 values: nothing to compute, but the population period is the same year
    expect(viewed.values().size).toBe(0);
  });

  it('counts the places left out: no population and a population of 0', () => {
    const viewed = viewValues(view, inputs('pop'));
    expect(viewed.value('C')).toBeUndefined();
    expect(viewed.value('D')).toBeUndefined();
    const notes = viewed.notes.join('\n');
    expect(notes).toContain('Places left out, no denominator published: 2');
    expect(notes).toMatch(/Places left out, the denominator is 0: 1/);
    expect(notes).toContain('latest earlier');
  });

  it('writes the value and the population, with periods, into the CSV columns', () => {
    const viewed = viewValues(view, inputs('pop'));
    expect(viewed.csvColumns.map((c) => c.header)).toEqual([
      'Spending (published)',
      'Population',
      'Population period',
    ]);
    expect(viewed.csvColumns.map((c) => c.value('A'))).toEqual([1000, 100, '2023']);
    expect(viewed.csvColumns.map((c) => c.value('C'))).toEqual([500, null, null]);
  });

  it('keeps the value flag and the population flag, with periods', () => {
    const flag = viewValues(view, inputs('pop')).flag('A');
    expect(flag?.label).toContain('e');
    expect(flag?.label).toContain('provisional');
    expect(flag?.label).toContain('2023');
    expect(viewValues(view, inputs('pop')).flag('B')).toBeNull();
  });

  it('multiplies small ratios so they read well', () => {
    const small = new ObservationIndex({
      datasetId: 'xx-spend',
      version: 't',
      columns: col,
      rows: [
        ['spend', 'A', '2024', 30, null],
        ['spend', 'B', '2024', 80, null],
      ],
    });
    const viewed = viewValues(view, { ...inputs('pop'), index: small });
    // 0.3 and 0.2 per inhabitant -> per 1,000
    expect([...viewed.values()].map(([id, v]) => [id, Math.round(v)])).toEqual([
      ['A', 300],
      ['B', 200],
    ]);
    expect(viewed.label).toContain('1,000');
  });

  it('divides a place without the level population year by its own latest earlier one, and says so', () => {
    const later = new ObservationIndex({
      datasetId: 'xx-pop',
      version: 't',
      columns: col,
      rows: [
        ['population', 'XX', '2023', 3000, null],
        ['population', 'A', '2023', 100, null],
        ['population', 'B', '2021', 250, 'p'],
        ['population', 'B', '2022', 200, null],
      ],
    });
    const viewed = viewValues(view, { ...inputs('pop'), extra: new Map([['xx-pop', later]]) });
    expect(viewed.value('A')).toBe(10);
    expect(viewed.value('B')).toBe(10); // 2000 / 200 (2022, B's latest), not 2021
    expect(viewed.label).toContain('population 2023');
    expect(viewed.notes.join('\n')).toContain(
      'Places with no value for 2023, divided by their own latest earlier one (the oldest 2022): 1.',
    );
    expect(viewed.csvColumns[2].value('A')).toBe('2023');
    expect(viewed.csvColumns[2].value('B')).toBe('2022');
    expect(viewed.describe?.('B')).toContain('200 (Population 2022)');
    expect(viewed.describe?.('C')).toBeNull();
  });

  it('says why when no population is published for or before the year', () => {
    const viewed = viewValues(view, inputs('pop', '2021'));
    expect(viewed.unavailable).toContain('2021');
    expect(viewed.computed).toBe(false);
  });
});

describe('per km² values', () => {
  it('divides by the area of its latest period and says which', () => {
    const viewed = viewValues({ kind: 'perArea' }, inputs('area'));
    expect(viewed.unavailable).toBeNull();
    expect([...viewed.values()]).toEqual([
      ['A', 100],
      ['B', 250],
    ]);
    expect(viewed.label).toContain('km²');
    expect(viewed.label).toContain('area 2021');
    expect(viewed.label).toContain('(computed)');
    expect(viewed.countryValue).toBe(30);
    expect(viewed.notes.join('\n')).toContain('latest period');
    expect(viewed.csvColumns.map((c) => c.value('A'))).toEqual([1000, 10, '2021']);
  });

  it('is unavailable when the area is not loaded', () => {
    const viewed = viewValues({ kind: 'perArea' }, { ...inputs('area'), extra: new Map() });
    expect(viewed.unavailable).not.toBeNull();
  });
});

describe('denominators found from the catalog concepts (ADR-0057)', () => {
  const view = {
    kind: 'perCapita' as const,
    population: { datasetId: 'xx-pop', indicatorId: 'population' },
  };
  /** A resident population published by region only, like a county-only population. */
  const regional = testDataset({
    id: 'xx-regional',
    title: 'Regional population',
    geoLevels: ['country', 'nuts3'],
    periods: ['2023', '2024'],
    indicators: [sumIndicator('population', 'Residents', 'population.resident')],
  });
  const regionalView = {
    kind: 'perCapita' as const,
    population: { datasetId: 'xx-regional', indicatorId: 'population' },
  };

  it('prefers the resident population when it holds the same year as the population by domicile', () => {
    const context = contextFor(spend, 'lau', '2021');
    const both = { ...pop, periods: ['2021', '2022', '2023'] };
    const option = perCapitaOption({ ...context, datasets: [spend, both, census, area] });
    // Same year (2021) in both: resident before domicile.
    expect(option?.choices?.map((c) => c.value)).toEqual([
      'xx-census/residents',
      'xx-pop/population',
    ]);
    // 2024: the population by domicile holds a later year (2023) than the census (2021), so it comes first.
    expect(
      perCapitaOption({ ...context, subject: { ...context.subject, period: '2024' } })?.view,
    ).toEqual(view);
  });

  it('never takes a population of another country, nor an indicator without a concept', () => {
    const elsewhere = { ...census, id: 'yy-census', countryCode: 'YY' };
    const plain = testDataset({
      id: 'xx-plain',
      geoLevels: ['nuts3', 'lau'],
      indicators: [sumIndicator('people', 'People')],
    });
    const context = { ...contextFor(spend, 'lau'), datasets: [spend, elsewhere, plain] };
    expect(perCapitaOption(context)).toBeNull();
    expect(perAreaOption(context)).toBeNull();
  });

  it('divides a level that lacks the chosen population by its own one, and says so', () => {
    // The county map chose the regional population; the drill-down's municipalities divide by theirs.
    const all = [spend, pop, census, area, regional];
    const lau = { ...contextFor(spend, 'lau'), datasets: all };
    expect(perCapitaNeeds(regionalView, lau)).toEqual([
      { datasetId: 'xx-pop', periods: ['2022', '2023'] },
    ]);
    const viewed = viewValues(regionalView, {
      ...inputs('pop'),
      ...lau.subject,
      context: lau,
    });
    expect(viewed.unavailable).toBeNull();
    expect(viewed.values().get('A')).toBe(10); // 1000 / 100 (xx-pop 2023), as with xx-pop chosen
    expect(viewed.notice).toBe(
      'Residents (Regional population) is not published for these places; they are divided by their own Population (Population).',
    );
    expect(viewed.notes).toContain(viewed.notice!);
    // At the level that publishes the chosen population there is nothing to say.
    expect(viewValues(view, inputs('pop')).notice).toBeNull();
  });

  it('says why when the level publishes no population at all', () => {
    const nuts2 = { ...contextFor(spend, 'nuts2'), datasets: [spend, regional] };
    expect(perCapitaNeeds(regionalView, nuts2)).toEqual([]);
    const viewed = viewValues(regionalView, {
      ...inputs('pop'),
      ...nuts2.subject,
      context: nuts2,
    });
    expect(viewed.computed).toBe(false);
    expect(viewed.unavailable).toBe(
      'No population is published for these places, so they cannot be divided by Residents (Regional population) or any other population.',
    );
  });
});
