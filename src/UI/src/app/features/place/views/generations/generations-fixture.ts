import { WrittenFigure, WrittenView } from '../../../../core/stores/country-content';
import { ContentView } from '../../../../interfaces/content';
import { PlaceArtifact } from '../../../../interfaces/place';

// A made-up place for the specs of this folder: five-year groups from 0–4 to 80–84 and 85 and over, births, 1992 to 2026.

export const AGES = 'xx-ages';
export const BIRTHS = 'xx-births';
const STARTS = Array.from({ length: 18 }, (_, i) => i * 5);

export const TEST_VIEW: ContentView = {
  id: 'generations',
  texts: {
    registered: { en: 'The office counts addresses on paper.' },
    births: { en: 'Counted by the mother’s address.' },
    school: { en: 'School starts in autumn.' },
  },
  figures: [
    ...STARTS.map((from) => ({
      id: `age-${from}`,
      group: 'age',
      from,
      ...(from < 85 ? { to: from + 4 } : {}),
      refs: [{ datasetId: AGES, indicatorId: `a${from}` }],
    })),
    {
      id: 'births',
      group: 'births',
      number: 6,
      refs: [{ datasetId: BIRTHS, indicatorId: 'born' }],
    },
  ],
};

export function testView(): WrittenView {
  return {
    text: () => '',
    figures: TEST_VIEW.figures.map((f): WrittenFigure => ({ ...f, label: null, text: () => '' })),
  };
}

export interface TestPlace {
  readonly from?: number;
  /** The count of an age group in a year; 100 when left out. */
  readonly count?: (age: number, year: number) => number | null;
  readonly flag?: (age: number, year: number) => string | null;
  /** Births by year, from 2015. */
  readonly births?: readonly number[];
}

export function testFile({ from = 1992, count, flag, births = [] }: TestPlace = {}): PlaceArtifact {
  const years = Array.from({ length: 2026 - from + 1 }, (_, i) => from + i);
  const datasets = [
    {
      id: AGES,
      periods: years.map(String),
      indicators: STARTS.map((age) => ({
        id: `a${age}`,
        values: years.map((y) => (count ? count(age, y) : 100)),
        ...(flag ? { flags: years.map((y) => flag(age, y)) } : {}),
      })),
    },
    {
      id: BIRTHS,
      periods: births.map((_, i) => String(2015 + i)),
      indicators: [{ id: 'born', values: births }],
    },
  ];
  return { datasets } as unknown as PlaceArtifact;
}
