import { AGES, BIRTHS, testFile, TestPlace, testView } from './generations-fixture';
import {
  ageFigures,
  childrenAndOlder,
  childrenComing,
  comparison,
  defaultGeneration,
  earlierYears,
  generations,
  largestRise,
} from './generations';

const FLAGS = [
  { code: 'g', label: 'not counted', coverageGap: true },
  { code: 'b', label: 'break', seriesBreak: true },
  { code: 'p', label: 'provisional' },
];
const DATASETS = [{ id: AGES, flags: FLAGS }, { id: BIRTHS }] as Parameters<typeof ageFigures>[2];
const figures = (place?: TestPlace) => ageFigures(testView(), testFile(place), DATASETS);
const born = (place: TestPlace | undefined, id: string) =>
  generations(figures(place)).find((g) => g.id === id)!;

describe('a generation followed through the age groups (ADR-0104)', () => {
  it('uses only the years whose groups hold the same five birth years', () => {
    const g = born(undefined, '1996-2000');
    expect(g.points.map((p) => [p.year, p.from, p.to])).toEqual([
      [2001, 0, 4],
      [2006, 5, 9],
      [2011, 10, 14],
      [2016, 15, 19],
      [2021, 20, 24],
      [2026, 25, 29],
    ]);
    // Ages are completed years on 1 January.
    expect(g.points.every((p) => p.year - 1 - p.to === 1996 && p.year - 1 - p.from === 2000)).toBe(
      true,
    );
  });

  it('stops before the open group and offers nobody older than 94', () => {
    const old = born(undefined, '1936-1940');
    expect(old.endsEarly).toBe(true);
    expect(old.points.at(-1)).toMatchObject({ year: 2021, from: 80, to: 84 });
    const all = generations(figures());
    expect(all[0].id).toBe('2016-2020');
    expect(all.at(-1)?.id).toBe('1931-1935');
    expect(all.filter((g) => !g.endsEarly).every((g) => g.points.at(-1)!.year === 2026)).toBe(true);
  });

  it('starts with the generation shown from its first years of life for the longest', () => {
    expect(defaultGeneration(generations(figures()))?.id).toBe('1991-1995');
    // A place whose figures start in 2005.
    expect(defaultGeneration(generations(figures({ from: 2005 })))?.id).toBe('2001-2005');
    expect(defaultGeneration([])).toBeUndefined();
  });

  it('compares with the year it was 10 to 14, else with its first year', () => {
    const at = comparison(born(undefined, '1996-2000'));
    expect([at.then.year, at.now.year, at.childhood, at.small]).toEqual([2011, 2026, true, false]);
    const grown = comparison(born(undefined, '1961-1965'));
    expect([grown.then.year, grown.then.from, grown.childhood]).toEqual([1996, 30, false]);
    // 10 to 14 today: its own first year, never the same year twice.
    expect(comparison(born(undefined, '2011-2015')).then.year).toBe(2016);
  });

  it('calls either count below 20 small; 20 is not', () => {
    const now = (value: number) => ({
      count: (age: number, year: number) => (age === 25 && year === 2026 ? value : 100),
    });
    expect(comparison(born(now(19), '1996-2000')).small).toBe(true);
    expect(comparison(born(now(20), '1996-2000')).small).toBe(false);
  });

  it('keeps a missing value and a coverage gap out, and 0 in', () => {
    const count = (age: number, year: number) =>
      age === 10 && year === 2011 ? null : age === 15 && year === 2016 ? 0 : 100;
    const points = born({ count }, '1996-2000').points;
    expect(points.map((p) => p.year)).not.toContain(2011);
    expect(points.find((p) => p.year === 2016)?.value).toBe(0);
    const flag = (age: number, year: number) => (age === 10 && year === 2011 ? 'g' : null);
    expect(born({ flag }, '1996-2000').points.map((p) => p.year)).not.toContain(2011);
  });

  it('keeps the flag of a value it shows', () => {
    const flag = (age: number, year: number) => (age === 25 && year === 2026 ? 'p' : null);
    expect(born({ flag }, '1996-2000').points.at(-1)?.flag?.label).toBe('provisional');
  });
});

describe('years that may describe another area', () => {
  it('leaves out the years before a sudden fall and says between which years it was', () => {
    const split = figures({ count: (_, year) => (year < 2005 ? 100 : 40) });
    expect(split.years[0]).toBe(2005);
    expect(split.cut).toEqual({ fromYear: 2004, toYear: 2005, before: 1800, after: 720 });
    expect(generations(split).find((g) => g.id === '1996-2000')?.points[0].year).toBe(2006);
  });

  it('reads no fall from a few people, nor from a slow decline', () => {
    expect(figures({ count: (_, y) => (y < 2005 ? 6 : 5) }).cut).toBeNull();
    expect(figures({ count: (_, y) => 1000 - (y - 1992) * 20 }).cut).toBeNull();
    // Many people registered and then not any more: the count stays above the one it started with.
    const wave = (_: number, y: number) => (y < 2015 ? 100 : y < 2025 ? 300 : 250);
    expect(figures({ count: wave }).cut).toBeNull();
  });

  it('starts again at a break of the series', () => {
    expect(figures({ flag: (_, y) => (y === 2012 ? 'b' : null) }).years[0]).toBe(2012);
  });

  it('names the largest sudden rise', () => {
    const count = (_: number, y: number) => (y < 2015 ? 100 : y < 2025 ? 125 : 250);
    expect(largestRise(figures({ count }))).toMatchObject({ fromYear: 2024, toYear: 2025 });
    expect(largestRise(figures())).toBeNull();
  });
});

describe('the age chart and the sums', () => {
  it('offers the first year and one fifteen years back', () => {
    expect(earlierYears(figures())).toEqual([1992, 2011]);
    expect(earlierYears(figures({ from: 2011 }))).toEqual([2011]);
    expect(earlierYears(figures({ from: 2026 }))).toEqual([]);
  });

  it('adds up 0 to 14 and 65 and over, the open group included', () => {
    const count = (age: number, year: number) => age + (year === 2026 ? 1 : 0);
    expect(childrenAndOlder(testView(), testFile({ count }), DATASETS)).toEqual({
      first: { year: 1992, children: 15, older: 65 + 70 + 75 + 80 + 85 },
      last: { year: 2026, children: 18, older: 375 + 5 },
      cut: null,
    });
    expect(childrenAndOlder(testView(), testFile({ from: 2026 }), DATASETS)).toBeNull();
  });
});

describe('the children coming', () => {
  const coming = (births: readonly number[]) =>
    childrenComing(testView(), testFile({ births }), DATASETS);

  it('lists the births whose children turn 6 after the latest year of births', () => {
    const c = coming([40, 30, 36, 38, 28, 25, 30, 28, 15, 21, 24])!;
    expect(c.coming.map((b) => [b.born, b.value, b.turns])).toEqual([
      [2020, 25, 2026],
      [2021, 30, 2027],
      [2022, 28, 2028],
      [2023, 15, 2029],
      [2024, 21, 2030],
      [2025, 24, 2031],
    ]);
    expect(c.change).toMatchObject({ first: { born: 2015 }, last: { born: 2025 } });
  });

  it('keeps 0 births as 0 and compares no small numbers', () => {
    const c = coming([0, 1, 0, 2])!;
    expect(c.coming.map((b) => b.value)).toEqual([0, 1, 0, 2]);
    expect(c.change).toBeNull();
    expect(coming([])).toBeNull();
  });
});
