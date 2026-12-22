import { KnowledgeConcept } from '../../../../interfaces/knowledge';
import { testDataset } from '../../../../testing/fake-data-source';
import { RowView } from '../../place-dataset.component';
import { PlacePoint } from '../../place-file';
import { SectionView } from '../../place-page.views';
import { CorrelationTemplate } from '../../../../core/config/country-content.constants';
import { answerOf, questionOf, sinceOf, themeRows, yearsSpan } from './place-themes';

/** A row of `dataset/value` as the page builds it, with only what the themes read. */
function row(
  dataset: string,
  series: readonly (readonly [string, number, string?])[],
  more: { from?: boolean; indicator?: object; gap?: boolean } = {},
): RowView {
  const points: PlacePoint[] = series.map(([period, value, flag]) => ({
    period,
    value,
    flag: flag ?? null,
  }));
  const info = testDataset({
    id: dataset,
    flags: [
      { code: 'b', label: 'break in series', count: 1, seriesBreak: true },
      { code: 'p', label: 'provisional', count: 1 },
    ],
  });
  const last = points.at(-1);
  return {
    row: {
      dataset: info,
      indicator: { ...info.indicators[0], id: 'value', ...more.indicator },
      series: points,
    },
    latest: last ? { period: last.period, value: last.value, of: 42 } : undefined,
    flag: more.gap ? { code: 'g', label: 'gap', coverageGap: true } : null,
    from: more.from ? { id: 'XX1', name: 'North', level: 'nuts3' } : null,
  } as unknown as RowView;
}

const concept = (lead: string[], indicators = lead): KnowledgeConcept => ({
  id: 'c',
  name: { en: 'C' },
  description: { en: 'C.' },
  lead,
  indicators,
});

const sections = (...rows: RowView[]) =>
  themeRows([
    { datasets: rows.map((r) => ({ from: r.from, rows: [r] })), children: [] },
  ] as unknown as SectionView[]);

describe('place themes: which value answers a step (ADR-0100)', () => {
  it('takes the first leading indicator with a value of the place itself', () => {
    const rows = sections(row('a', []), row('b', [['2024', 1]]), row('c', [['2024', 2]]));
    expect(answerOf(concept(['a/value', 'b/value', 'c/value']), rows)?.row.dataset.id).toBe('b');
  });

  it('then the value of the place it lies in, before another figure of the concept', () => {
    const above = row('county', [['2024', 1]], { from: true });
    const other = row('other', [['2024', 2]]);
    const both = concept(['county/value'], ['county/value', 'other/value']);
    expect(answerOf(both, sections(above, other))?.from?.name).toBe('North');
    // A source added later joins the concept, and answers where no leading one does.
    expect(answerOf(both, sections(other))?.row.dataset.id).toBe('other');
  });

  it('never answers with a modelled, sensitive or part value, or a coverage gap', () => {
    const one = (r: RowView) => answerOf(concept(['gone/value'], ['a/value']), sections(r));
    expect(one(row('a', [['2024', 1]]))).not.toBeNull();
    expect(one(row('a', [['2024', 1]], { indicator: { kind: 'modelled' } }))).toBeNull();
    expect(one(row('a', [['2024', 1]], { indicator: { sensitivity: 'civic' } }))).toBeNull();
    expect(one(row('a', [['2024', 1]], { indicator: { partOf: 'total' } }))).toBeNull();
    expect(one(row('a', [['2024', 1]], { gap: true }))).toBeNull();
  });
});

describe('place themes: how it stood earlier', () => {
  it('sets the latest value against the oldest one within ten years', () => {
    const since = sinceOf(
      row('a', [
        ['2010', 9],
        ['2015', 5],
        ['2020', 7],
        ['2025', 6],
      ]),
    );
    expect(since).toEqual({ from: { period: '2015', value: 5, flag: null }, direction: 'higher' });
  });

  it('says nothing when the years are too close, or the latest value is provisional', () => {
    expect(
      sinceOf(
        row('a', [
          ['2023', 5],
          ['2025', 6],
        ]),
      ),
    ).toBeNull();
    expect(
      sinceOf(
        row('a', [
          ['2018', 5],
          ['2025', 6, 'p'],
        ]),
      ),
    ).toBeNull();
    expect(sinceOf(row('a', []))).toBeNull();
  });

  it('never reaches across a break in the series', () => {
    const broken = sinceOf(
      row('a', [
        ['2016', 5],
        ['2018', 9, 'b'],
        ['2021', 8],
        ['2025', 6],
      ]),
    );
    expect(broken?.from.period).toBe('2018');
    expect(broken?.direction).toBe('lower');
    expect(
      sinceOf(
        row('a', [
          ['2016', 5],
          ['2025', 6, 'b'],
        ]),
      ),
    ).toBeNull();
  });

  it('calls two values that read the same about the same', () => {
    const close = row(
      'a',
      [
        ['2020', 13.84],
        ['2025', 13.81],
      ],
      { indicator: { decimals: 1 } },
    );
    expect(sinceOf(close)?.direction).toBe('same');
  });

  it('compares a month with the same month', () => {
    const since = sinceOf(
      row('a', [
        ['2016-01', 5],
        ['2016-06', 9],
        ['2025-06', 9],
      ]),
    );
    expect(since).toEqual({
      from: { period: '2016-06', value: 9, flag: null },
      direction: 'same',
    });
  });

  it('names the span of the years when they lie three or more apart', () => {
    const at = (year: string) => row('a', [[year, 1]]);
    expect(yearsSpan([at('2021'), null, at('2026')])).toEqual({ from: 2021, to: 2026 });
    expect(yearsSpan([at('2024'), at('2026')])).toBeNull();
    expect(yearsSpan([at('2024')])).toBeNull();
  });
});

describe('place themes: the written question of a step', () => {
  const pair = (
    id: string,
    x: string,
    y: string,
    more: Partial<CorrelationTemplate> = {},
  ): CorrelationTemplate => ({
    id,
    title: `${id}?`,
    question: `${id}?`,
    x: { ref: { datasetId: x, indicatorId: 'value' }, period: '2024' },
    y: { ref: { datasetId: y, indicatorId: 'value' }, period: '2024' },
    level: 'nuts3',
    lookFor: '',
    ...more,
  });
  const at = (id: string, more = {}) => row(id, [['2024', 1]], more);
  const ask = (templates: CorrelationTemplate[], rows: RowView[], used: string[] = []) => {
    const found = questionOf(concept(['exams/value']), sections(...rows), {
      level: 'nuts3',
      templates,
      themeConcepts: new Set(['c', 'spending']),
      // Every other dataset of the test is its own concept.
      conceptOf: (key) => (key.startsWith('exams') ? 'c' : key.split('/')[0]),
      used: new Set(used),
    });
    return found && [found.template.id, found.other.row.dataset.id];
  };

  it('prefers a question inside the theme, from either side, and asks each once', () => {
    const templates = [pair('wealth-first', 'exams', 'wealth'), pair('money', 'spending', 'exams')];
    const rows = [at('exams'), at('wealth'), at('spending')];
    expect(ask(templates, rows)).toEqual(['money', 'spending']);
    expect(ask(templates, rows, ['money'])).toEqual(['wealth-first', 'wealth']);
  });

  it('leaves out a figure the place has no value of, and a sensitive one', () => {
    const templates = [pair('q', 'exams', 'other')];
    expect(ask(templates, [at('exams')])).toBeNull();
    expect(ask(templates, [at('exams'), at('other', { from: true })])).toBeNull();
    expect(
      ask(templates, [at('exams'), at('other', { indicator: { sensitivity: 'identity' } })]),
    ).toBeNull();
  });

  it('leaves out another level, a third axis, a change, a computed axis and two sources of one thing', () => {
    const rows = [at('exams'), at('exams-too'), at('other')];
    const ref = { datasetId: 'other', indicatorId: 'value' };
    const x = pair('q', 'exams', 'other').x;
    expect(ask([pair('q', 'exams', 'other', { level: 'lau' })], rows)).toBeNull();
    expect(ask([pair('q', 'exams', 'other', { z: { ref, period: '2024' } })], rows)).toBeNull();
    expect(ask([pair('q', 'exams', 'other', { yFrom: '2015' })], rows)).toBeNull();
    expect(
      ask([pair('q', 'exams', 'other', { x: { ...x, combine: { op: 'over', with: ref } } })], rows),
    ).toBeNull();
    expect(ask([pair('q', 'exams', 'exams-too')], rows)).toBeNull();
    expect(ask([pair('q', 'exams', 'other')], rows)).toEqual(['q', 'other']);
  });
});
