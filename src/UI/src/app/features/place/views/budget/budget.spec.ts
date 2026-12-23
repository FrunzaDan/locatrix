import { WrittenFigure, WrittenView } from '../../../../core/stores/country-content';
import { ContentFigure } from '../../../../interfaces/content';
import { PlaceArtifact } from '../../../../interfaces/place';
import {
  budgetPerHead,
  budgetSums,
  budgetYears,
  fileReader,
  MOST_PARTS,
  othersTogether,
  sizeOf,
  splitBudget,
  topBudgetParts,
} from './budget';

const ref = (indicatorId: string, datasetId = 'xx-budget') => ({ datasetId, indicatorId });
const figure = (f: ContentFigure, label: string | null = null): WrittenFigure => ({
  ...f,
  label,
  text: (key) => (key === 'about' && f.id === 'roads' ? 'streets' : ''),
});
const part = (id: string, ...indicators: string[]) =>
  figure({ id, group: 'part', refs: indicators.map((i) => ref(i)) }, id.toUpperCase());

const VIEW: WrittenView = {
  text: () => '',
  figures: [
    figure({ id: 'total', refs: [ref('total')], from: 2023 }),
    figure({ id: 'population', group: 'population', refs: [ref('people', 'xx-people')] }),
    part('roads', 'roads'),
    part('school', 'school', 'kindergarten'),
    part('health', 'health'),
    figure({ id: 'size-0', group: 'size', refs: [ref('people', 'xx-people')], from: 0, to: 999 }),
    figure({ id: 'size-1000', group: 'size', refs: [ref('people', 'xx-people')], from: 1000 }),
  ],
};
const YEARS = ['2021', '2022', '2023', '2024', '2025'];
type Values = readonly (number | null)[];
const file = (budget: Record<string, Values>, people: Values = [1, 1, 100, 100, 100]) =>
  ({
    datasets: [
      {
        id: 'xx-budget',
        periods: YEARS,
        indicators: Object.entries(budget).map(([id, values]) => ({ id, values })),
      },
      { id: 'xx-people', periods: YEARS, indicators: [{ id: 'people', values: people }] },
    ],
  }) as unknown as PlaceArtifact;
/** 2021 and 2022 would change every share, if they were counted. */
const FILE = file({
  total: [900, 900, 100, 200, 700],
  roads: [900, 900, 40, 60, 400],
  school: [0, 0, 20, 30, 50],
  kindergarten: [0, 0, 10, 40, 50],
  health: [0, 0, 0, 1, 2],
});
const split = (f: PlaceArtifact) => {
  const { used } = budgetYears(VIEW, f);
  const sums = budgetSums(VIEW, used, fileReader(f));
  return sums && splitBudget(VIEW, sums);
};

describe('the parts of a local budget', () => {
  it('adds up the latest three years from the first year the country names', () => {
    expect(budgetYears(VIEW, FILE)).toEqual({ used: ['2023', '2024', '2025'], leftOut: [] });
    const result = split(FILE)!;
    expect(result.total).toBe(1000);
    expect(result.rows.map((r) => [r.id, r.amount, r.share])).toEqual([
      ['roads', 500, 50],
      ['school', 200, 20],
    ]);
    expect(result.rows[0].about).toBe('streets');
  });

  it('puts what is left of the published total, small parts included, in the rest', () => {
    const { rest, zero } = split(FILE)!;
    expect(rest).toEqual({ amount: 300, share: 30, others: null, labels: ['HEALTH'] });
    expect(zero).toEqual([]);
  });

  it('names the parts that are 0 at the source, and has no rest when nothing is left', () => {
    const result = split(
      file({
        total: [0, 0, 10, 10, 10],
        roads: [0, 0, 10, 10, 10],
        school: [0, 0, 0, 0, 0],
        kindergarten: [0, 0, 0, 0, 0],
        health: [0, 0, 0, 0, 0],
      }),
    )!;
    expect(result.rest).toBeNull();
    expect(result.zero).toEqual(['SCHOOL', 'HEALTH']);
  });

  it('leaves out a year whose total is withheld or that lacks an amount, and says which', () => {
    const gaps = file({
      total: [1, 1, null, 200, null],
      roads: [1, 1, 40, 60, null],
      school: [0, 0, 20, 30, null],
      kindergarten: [0, 0, 10, 40, null],
      health: [0, 0, 0, 1, null],
    });
    expect(budgetYears(VIEW, gaps)).toEqual({
      used: ['2024'],
      leftOut: [
        { year: '2023', why: 'withheld' },
        { year: '2025', why: 'missing' },
      ],
    });
    expect(split(gaps)!.total).toBe(200);
  });

  it('counts a year without one part as missing: a gap is not a 0', () => {
    const gap = file({
      total: [1, 1, 100, 200, 700],
      roads: [1, 1, 40, 60, 400],
      school: [0, 0, 20, 30, 50],
      kindergarten: [0, 0, null, 40, 50],
      health: [0, 0, 0, 1, 2],
    });
    expect(budgetYears(VIEW, gap).leftOut).toEqual([{ year: '2023', why: 'missing' }]);
  });

  it('splits nothing without a year, or when the parts come to more than the total', () => {
    expect(split(file({ total: [1, 1, null, null, null] }))).toBeNull();
    expect(splitBudget(VIEW, { total: 0, parts: [0, 0, 0] })).toBeNull();
    // An amount below zero: 60 + 50 − 10 = 100.
    expect(splitBudget(VIEW, { total: 100, parts: [60, 50, -10] })).toBeNull();
    // Less than half of a hundredth below zero reads as 0 and hides nothing.
    const tiny = splitBudget(VIEW, { total: 1000, parts: [602, 400, -2] })!;
    expect(tiny.rest).toMatchObject({ amount: -2, labels: ['HEALTH'] });
  });

  it('shows the largest parts by name and folds the others into the rest', () => {
    const ids = Array.from({ length: MOST_PARTS + 2 }, (_, i) => `p${i}`);
    const many: WrittenView = {
      text: () => '',
      figures: [VIEW.figures[0], ...ids.map((id) => part(id, id))],
    };
    const amounts = ids.map((_, i) => i + 1);
    const total = amounts.reduce((a, b) => a + b, 0);
    const result = splitBudget(many, { total, parts: amounts })!;
    expect(result.rows).toHaveLength(MOST_PARTS);
    expect(result.rows[0].id).toBe(ids.at(-1));
    expect(result.rest).toMatchObject({ amount: 3, labels: ['P1', 'P0'] });
  });

  it('divides the total by the people of the same years', () => {
    const years = ['2023', '2024', '2025'];
    const sums = budgetSums(VIEW, years, fileReader(FILE))!;
    expect(budgetPerHead(VIEW, sums, years, fileReader(FILE))).toBeCloseTo(1000 / 300);
    const noPeople = file({}, [1, 1, 100, null, 100]);
    expect(budgetPerHead(VIEW, sums, years, fileReader(noPeople))).toBeNull();
  });

  it('puts a population in one of the country’s sizes', () => {
    expect(sizeOf(VIEW, 999)?.id).toBe('size-0');
    expect(sizeOf(VIEW, 1000)?.id).toBe('size-1000');
    expect(sizeOf(VIEW, NaN)).toBeUndefined();
  });

  it('adds the money of the other places together, without the places that lack a total', () => {
    const files: Record<string, PlaceArtifact> = {
      a: FILE,
      b: file({
        total: [1, 1, 1, 1, 300],
        roads: [0, 0, 0, 0, 0],
        school: [0, 0, 0, 0, 100],
        kindergarten: [0, 0, 0, 0, 0],
        health: [0, 0, 0, 0, 200],
      }),
      c: file({ total: [1, 1, 1, 1, null] }),
    };
    const others = othersTogether(VIEW, ['a', 'b', 'c'], '2025', (id) => fileReader(files[id]));
    expect(others).toEqual({ count: 2, leftOut: 1, sums: { total: 1000, parts: [400, 200, 202] } });
    expect(othersTogether(VIEW, [], '2025', () => () => 1).sums).toBeNull();

    // A part that is small here but not elsewhere is shown, so both sides can be read.
    const own = budgetSums(VIEW, ['2025'], fileReader(FILE))!;
    const result = splitBudget(VIEW, own, others.sums)!;
    expect(result.rows.map((r) => [r.id, r.others])).toEqual([
      ['roads', 40],
      ['school', 20],
      ['health', expect.closeTo(20.2)],
    ]);
    expect(result.rest?.others).toBeCloseTo(19.8);
  });

  it('gives the largest parts for a short summary', () => {
    expect(topBudgetParts(VIEW, FILE, 1)).toEqual({
      years: ['2023', '2024', '2025'],
      parts: [{ label: 'ROADS', perHundred: 50 }],
    });
    expect(topBudgetParts(undefined, FILE)).toBeNull();
    expect(topBudgetParts(VIEW, file({}))).toBeNull();
  });
});
