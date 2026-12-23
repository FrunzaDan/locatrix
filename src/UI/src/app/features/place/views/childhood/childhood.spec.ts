import { WrittenFigure, WrittenView } from '../../../../core/stores/country-content';
import { DatasetInfo } from '../../../../interfaces/catalog';
import { PlaceArtifact } from '../../../../interfaces/place';
import {
  averageOf,
  birthYears,
  Childhood,
  childhoodOf,
  childhoodYears,
  isApart,
  leadFigure,
  pickedBirthYear,
} from './childhood';

const DATASETS = [
  {
    id: 'xx-climate',
    sourceIds: ['office'],
    flags: [
      { code: 'new', label: 'another method', count: 1, seriesBreak: true },
      { code: 'gap', label: 'not measured', count: 1, coverageGap: true },
    ],
    indicators: [
      { id: 'hot', name: 'Hot', decimals: 1 },
      { id: 'frost', name: 'Frost', decimals: 1 },
    ],
  },
] as unknown as DatasetInfo[];

const figure = (id: string, more: Partial<WrittenFigure> = {}): WrittenFigure => ({
  id,
  refs: [{ datasetId: 'xx-climate', indicatorId: id }],
  label: null,
  text: () => '',
  ...more,
});
const VIEW: WrittenView = {
  text: () => '',
  figures: [figure('hot', { from: 5, to: 7 }), figure('frost', { op: 'before-break', number: 5 })],
};

/** 2001 to 2020; the method changes in 2019. */
const YEARS = Array.from({ length: 20 }, (_, i) => 2001 + i);
type Value = (year: number) => number | null;
function file(hot: Value, frost: Value = () => 100, flags: Record<number, string> = {}) {
  const flag = YEARS.map((y) => flags[y] ?? (y === 2019 ? 'new' : null));
  return {
    datasets: [
      {
        id: 'xx-climate',
        periods: YEARS.map(String),
        indicators: [
          { id: 'hot', values: YEARS.map(hot), flags: flag },
          { id: 'frost', values: YEARS.map(frost), flags: flag },
        ],
      },
    ],
  } as unknown as PlaceArtifact;
}
const of = (...args: Parameters<typeof file>): Childhood =>
  childhoodOf(VIEW, file(...args), DATASETS)!;

describe('the climate of your childhood (ADR-0104)', () => {
  it('averages the yearly values of a span, and says which years have none', () => {
    const values = [2001, 2002, 2004].map((year) => ({ year, value: year - 2000, flag: null }));
    expect(averageOf(values, { from: 2001, to: 2002 })).toEqual({
      from: 2001,
      to: 2002,
      average: 1.5,
      missing: [],
    });
    expect(averageOf(values, { from: 2002, to: 2005 })).toMatchObject({
      average: null,
      missing: [2003, 2005],
    });
  });

  it('compares as many recent years as the ages cover; a figure can stop before the break', () => {
    const [hot, frost] = of(
      (y) => y - 2000,
      (y) => (y >= 2019 ? 0 : 100),
    ).figures;
    expect(hot).toMatchObject({ breakYear: 2019, stopsAtBreak: false });
    expect(hot.recent).toEqual({ from: 2018, to: 2020, average: 19, missing: [] });
    expect(frost.stopsAtBreak).toBe(true);
    expect(frost.recent).toEqual({ from: 2016, to: 2018, average: 100, missing: [] });
  });

  it('takes a coverage gap as a year without a value', () => {
    const { figures } = of(
      () => 10,
      () => 100,
      { 2020: 'gap' },
    );
    expect(figures[0].recent).toMatchObject({ average: null, missing: [2020] });
  });

  it('starts with the frost days only where hot days are rare in the recent years', () => {
    const lead = (hot: Value) => leadFigure(of(hot).figures).id;
    expect(lead(() => 5)).toBe('hot');
    expect(lead(() => 4.9)).toBe('frost');
    // A cool childhood does not change the order.
    expect(lead((y) => (y < 2018 ? 0 : 6))).toBe('hot');
    expect(lead((y) => (y === 2020 ? null : 0))).toBe('hot');
  });

  it('offers the birth years whose childhood is in the data and ends before the recent years', () => {
    const data = of(() => 10);
    const [hot, frost] = data.figures;
    expect(birthYears(data, hot)).toEqual({ from: 1996, to: 2010 });
    expect(birthYears(data, frost)).toEqual({ from: 1996, to: 2008 });
    expect(childhoodYears(2010, data.ages)).toEqual({ from: 2015, to: 2017 });
    expect(isApart(hot, childhoodYears(2010, data.ages))).toBe(true);
    expect(isApart(frost, childhoodYears(2010, data.ages))).toBe(false);
    expect(birthYears({ ...data, years: { from: 2016, to: 2020 } }, hot)).toBeNull();
  });

  it('takes the birth year of the address only when it is offered', () => {
    const offered = { from: 1956, to: 1999 };
    expect(pickedBirthYear('1970', offered, 2025)).toBe(1970);
    for (const asked of [null, undefined, '', '2005', '1955', '1970-1974', 'abc']) {
      expect(pickedBirthYear(asked, offered, 2025)).toBe(1985);
    }
    expect(pickedBirthYear(null, { from: 1956, to: 1980 }, 2025)).toBe(1980);
  });

  it('is empty without ages in the content or a value of the first figure', () => {
    expect(
      childhoodOf(
        undefined,
        file(() => 1),
        DATASETS,
      ),
    ).toBeNull();
    const ageless = { ...VIEW, figures: [figure('hot')] };
    expect(
      childhoodOf(
        ageless,
        file(() => 1),
        DATASETS,
      ),
    ).toBeNull();
    expect(
      childhoodOf(
        VIEW,
        file(() => null),
        DATASETS,
      ),
    ).toBeNull();
    expect(childhoodOf(VIEW, { datasets: [] }, DATASETS)).toBeNull();
  });
});
