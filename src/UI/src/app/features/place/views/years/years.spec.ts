import { KeyEvent } from '../../../../core/config/country-content.constants';
import { WrittenView } from '../../../../core/stores/country-content';
import { DatasetInfo } from '../../../../interfaces/catalog';
import { PlaceArtifact } from '../../../../interfaces/place';
import { AGES, testFile, TestPlace, testView } from '../generations/generations-fixture';
import {
  birthYearOf,
  climateFact,
  generationFact,
  livedEvents,
  peopleFact,
  placeYears,
} from './years';

const PEOPLE = 'xx-people';
const FLAGS = [{ code: 'b', label: 'break', count: 1, seriesBreak: true }];
const YEARS = Array.from({ length: 35 }, (_, i) => 1992 + i);
const CLIMATE_YEARS = Array.from({ length: 65 }, (_, i) => 1961 + i);
const DATASETS = [
  { id: AGES, periods: YEARS.map(String), flags: FLAGS, indicators: [] },
  {
    id: PEOPLE,
    periods: YEARS.map(String),
    flags: FLAGS,
    indicators: [{ id: 'all', name: 'People', unit: 'persons', decimals: 0 }],
  },
  { id: 'xx-climate', flags: [], sourceIds: [], indicators: [{ id: 'hot', decimals: 1 }] },
] as unknown as DatasetInfo[];
const words = () => '';
const ONE_PAGE: WrittenView = {
  text: words,
  figures: [
    {
      id: 'people',
      group: 'people',
      refs: [{ datasetId: PEOPLE, indicatorId: 'all' }],
      label: null,
      text: words,
    },
  ],
};
const CHILDHOOD: WrittenView = {
  text: words,
  figures: [
    {
      id: 'hot',
      refs: [{ datasetId: 'xx-climate', indicatorId: 'hot' }],
      label: 'Hot days',
      from: 5,
      to: 15,
      text: words,
    },
  ],
};

function place(ages: TestPlace = {}, breakIn?: number) {
  const { datasets } = testFile(ages);
  const file = {
    datasets: [
      ...datasets,
      {
        id: PEOPLE,
        periods: YEARS.map(String),
        indicators: [
          {
            id: 'all',
            values: YEARS.map((y) => 18 * (ages.count?.(0, y) ?? 100)),
            flags: YEARS.map((y) => (y === breakIn ? 'b' : null)),
          },
        ],
      },
      {
        id: 'xx-climate',
        periods: CLIMATE_YEARS.map(String),
        indicators: [{ id: 'hot', values: CLIMATE_YEARS.map((y) => (y >= 2015 ? 30 : 10)) }],
      },
    ],
  } as unknown as PlaceArtifact;
  return placeYears({
    file,
    datasets: DATASETS,
    generations: testView(),
    childhood: CHILDHOOD,
    onePage: ONE_PAGE,
  });
}

describe('your years in a place (ADR-0138)', () => {
  it('takes the birth years of either view, and nothing else', () => {
    const { offered } = place();
    expect(offered).toEqual({ from: 1931, to: 2020 });
    expect(birthYearOf('1990', offered)).toBe(1990);
    for (const bad of ['1930', '2021', '90', '1990.5', 'x', '', null, undefined]) {
      expect(birthYearOf(bad, offered)).toBeNull();
    }
    expect(birthYearOf('1990', null)).toBeNull();
  });

  it('offers nothing where the country fills none of the views', () => {
    const none = placeYears({
      file: testFile(),
      datasets: DATASETS,
      generations: undefined,
      childhood: undefined,
      onePage: undefined,
    });
    expect(none.offered).toBeNull();
    expect(peopleFact(none, 1990)).toBeNull();
    expect(climateFact(none, 1990)).toBeNull();
  });

  it('finds the five-year generation of a year', () => {
    const fact = generationFact(place(), 1990)!;
    expect(fact.generation.id).toBe('1986-1990');
    expect([fact.compared.then.year, fact.compared.now.year]).toEqual([2001, 2026]);
    expect(generationFact(place(), 1986)?.generation.id).toBe('1986-1990');
    expect(generationFact(place(), 1991)?.generation.id).toBe('1991-1995');
  });

  it('counts the people from the first published year on or after the birth', () => {
    const first = (born: number) => {
      const fact = peopleFact(place(), born);
      return fact && 'people' in fact ? fact.people.years[0].year : null;
    };
    expect(first(1950)).toBe(1992);
    expect(first(1992)).toBe(1992);
    expect(first(2005)).toBe(2005);
    expect(first(2026)).toBeNull();
  });

  it('compares nothing across a split, and does after it', () => {
    const split = place({ count: (_, y) => (y < 2005 ? 200 : 100) });
    expect(peopleFact(split, 1990)).toEqual({
      split: { fromYear: 2004, toYear: 2005, before: 3600, after: 1800 },
    });
    expect(peopleFact(split, 2005)).toMatchObject({ people: { now: { year: 2026 } } });
    // The generation is followed from the first year after it, as its own view does.
    expect(generationFact(split, 1990)?.compared.then.year).toBe(2006);
  });

  it('compares nothing across a break of the series', () => {
    expect(peopleFact(place({}, 2010), 1990)).toBeNull();
    expect(peopleFact(place({}, 2010), 2011)).toMatchObject({ people: { now: { year: 2026 } } });
  });

  it('tells a sudden rise only when it lies between the two years', () => {
    const grown = place({ count: (_, y) => (y < 2010 ? 100 : 150) });
    expect(peopleFact(grown, 2000)).toMatchObject({ people: { rise: { toYear: 2010 } } });
    expect(peopleFact(grown, 2012)).toMatchObject({ people: { rise: null } });
  });

  it('gives the childhood years their averages, and says when they would overlap', () => {
    expect(climateFact(place(), 1990)).toMatchObject({
      then: { from: 1995, to: 2005, average: 10 },
      lead: { recent: { from: 2015, to: 2025, average: 30 } },
    });
    expect(climateFact(place(), 2005)).toBe('overlap');
    expect(climateFact(place(), 1950)).toBe('overlap');
  });

  it('names at most four events, from the year after the birth on', () => {
    const events = [2004, 2005, 2007, 2020, 2024, 2025].map(
      (y) => ({ id: `${y}`, date: `${y}-01-01` }) as KeyEvent,
    );
    const lived = (born: number) => livedEvents(events, born).map((e) => [e.event.id, e.turned]);
    expect(lived(1990)).toEqual([
      ['2004', 14],
      ['2007', 17],
      ['2020', 30],
      ['2025', 35],
    ]);
    expect(lived(2005).map(([id]) => id)).toEqual(['2007', '2020', '2024', '2025']);
    expect(lived(2025)).toEqual([]);
  });
});
