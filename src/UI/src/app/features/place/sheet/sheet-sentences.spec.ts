import { WrittenFigure } from '../../../core/stores/country-content';
import { Reading } from '../overview/here/here-items';
import { AgesAt, ExamResult, RegisteredPeople } from './one-page';
import {
  agesSentence,
  birthsDeathsSentence,
  budgetSentence,
  examSentence,
  peopleNotes,
  peopleSentence,
  rankSentence,
  yearsText,
} from './sheet-sentences';

const people = (then: number, now: number, extra: Partial<RegisteredPeople> = {}) =>
  ({
    years: [
      { year: 1992, value: then },
      { year: 2026, value: now },
    ],
    now: { year: 2026, value: now },
    tableStart: 1992,
    cut: null,
    rise: null,
    rank: null,
    used: { datasetId: 'd', periods: [] },
    ...extra,
  }) as RegisteredPeople;

describe('the sentences of the printed page', () => {
  it('sets the registered people beside the first year', () => {
    expect(peopleSentence(people(2887, 2962))).toBe(
      'In 2026, 2,962 people are registered here, about as many as in 1992 (2,887).',
    );
    expect(peopleSentence(people(3568, 2962))).toBe(
      'In 2026, 2,962 people are registered here, 17 % fewer than in 1992 (3,568).',
    );
    expect(peopleSentence(people(2000, 2962))).toContain('48 % more than in 1992 (2,000)');
    expect(peopleSentence(people(1000, 5100))).toContain('5.1 times as many as in 1992 (1,000)');
    expect(peopleSentence(people(2389, 4795))).toContain('here, 2 times as many as in 1992');
  });

  it('says nothing about people when the latest count is not usable or too small', () => {
    expect(peopleSentence(people(2887, 2962, { now: null }))).toBeNull();
    expect(peopleSentence(people(300, 15))).toBeNull();
    expect(
      peopleSentence(
        people(1, 1, { years: [{ year: 2026, value: 90 }], now: { year: 2026, value: 90 } }),
      ),
    ).toBe('In 2026, 90 people are registered here.');
  });

  it('tells a split place, a late first year and a sudden rise', () => {
    const jump = { fromYear: 2004, toYear: 2005, before: 4687, after: 1139 };
    expect(peopleNotes(people(1139, 1100, { cut: jump, tableStart: 1990 }))).toEqual([
      expect.stringContaining('may describe a larger area'),
    ]);
    expect(peopleNotes(people(900, 1100, { tableStart: 1990 }))).toEqual([
      'The first figure for this place is of 1992.',
    ]);
    expect(peopleNotes(people(900, 1100, { rise: jump }))[0]).toContain('rose from 4,687');
    expect(peopleNotes(people(900, 1100))).toEqual([]);
  });

  it('gives the position by registered people, and none for the country', () => {
    const p = people(1, 1, { rank: { rank: 1627, of: 3181 } });
    expect(rankSentence(p, '3,181 municipalities')).toBe(
      'By number of people, it is number 1,627 of 3,181 municipalities (number 1 has the most).',
    );
    expect(rankSentence(people(1, 1), '1 country')).toBeNull();
  });

  it('compares older people with children, then with the first year when it was the reverse', () => {
    const at = (year: number, children: number, older: number): AgesAt => ({
      year,
      children,
      older,
      adults: 0,
    });
    const used = { datasetId: 'd', periods: [] };
    expect(agesSentence({ first: at(1992, 680, 314), last: at(2026, 400, 426), used })).toBe(
      'Among the people registered here in 2026 there are more aged 65 and over (426) than children up to 14 (400). In 1992 it was the other way round: 314 and 680.',
    );
    expect(agesSentence({ first: at(1992, 680, 700), last: at(2026, 600, 300), used })).toBe(
      'Among the people registered here in 2026 there are more children up to 14 (600) than people aged 65 and over (300).',
    );
    expect(agesSentence({ first: null, last: at(2026, 400, 410), used })).toContain(
      'about as many',
    );
    expect(agesSentence({ first: null, last: at(2026, 12, 300), used })).toBeNull();
  });

  it('says births and deaths of the same year, from 20 up', () => {
    const r = (value: number, period = '2025'): Reading => ({ value, period, flag: null });
    expect(birthsDeathsSentence(r(24), r(28))).toBe(
      'In 2025, 24 births and 28 deaths were counted among the people from here.',
    );
    expect(birthsDeathsSentence(r(24), r(19))).toBeNull();
    expect(birthsDeathsSentence(r(24), r(28, '2024'))).toBeNull();
    expect(birthsDeathsSentence(null, r(28))).toBeNull();
  });

  it('says an exam with its counts, beside the country or as three years together', () => {
    const exam = (extra: Partial<ExamResult>, words: Record<string, string> = { did: 'passed' }) =>
      ({
        figure: { text: (key: string) => words[key] ?? '' } as WrittenFigure,
        period: '2026',
        counts: { count: 3, of: 11 },
        value: 27.27,
        small: true,
        pooled: null,
        country: null,
        series: { indicator: { unit: '%', decimals: 1 } },
        ...extra,
      }) as ExamResult;
    expect(examSentence(exam({}), 'candidates')).toBeNull();
    const pooled = { count: 14, of: 34, from: '2024', to: '2026', value: 41.18 };
    expect(examSentence(exam({ pooled }), 'candidates')).toBe(
      'In 2024–2026 together, 14 of 34 candidates from the schools here passed (41.2 %).',
    );
    expect(examSentence(exam({ pooled: { ...pooled, of: 19 } }), 'candidates')).toBeNull();
    const large = { small: false, counts: { count: 1, of: 40 }, value: 2.5 };
    expect(examSentence(exam({ ...large, country: 79.1 }), 'candidates')).toBe(
      'In 2026, 1 of 40 candidates from the schools here passed (2.5 %; in the whole country 79.1 %).',
    );
    expect(examSentence(exam(large, { did: 'have', 'did-one': 'has' }), 'candidates')).toContain(
      'here has (2.5 %)',
    );
    expect(examSentence(exam(large, {}), 'candidates')).toBeNull();
  });

  it('names the largest parts of the budget', () => {
    const budget = {
      years: ['2023', '2024', '2025'],
      parts: [
        { label: 'Roads', perHundred: 33.6 },
        { label: 'Education', perHundred: 12.2 },
      ],
    };
    expect(budgetSentence(budget, 'lei', true)).toBe(
      'Of every 100 lei spent from the local budget in 2023–2025, the most went to roads (34) and education (12).',
    );
    expect(budgetSentence(budget, 'lei', false)).toContain('from all the local budgets here');
    expect(budgetSentence({ years: [], parts: [] }, 'lei', true)).toBeNull();
    expect(yearsText(['2023', '2025'])).toBe('2023 and 2025');
    expect(yearsText(['2025'])).toBe('2025');
  });
});
