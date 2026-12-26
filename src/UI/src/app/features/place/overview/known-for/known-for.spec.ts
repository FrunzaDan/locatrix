import type { IndicatorDefinition } from '../../../../interfaces/catalog';
import type { RowView } from '../../place-dataset.component';
import type { SectionView, StandOutView } from '../../place-page.views';
import { knownFor } from './known-for';

interface Given {
  readonly meter?: number;
  readonly period?: string;
  readonly flag?: boolean;
}

function fact(id: string, indicator: Partial<IndicatorDefinition> = {}, given: Given = {}) {
  const view = {
    row: {
      dataset: { id: `set-${id}` },
      indicator: { id, unit: '%', aggregation: 'none', ...indicator },
    },
    latest: { period: given.period ?? '2025' },
    meter: given.meter ?? 1,
    flag: given.flag ? { code: 'e' } : null,
    from: null,
  } as unknown as RowView;
  return { view, text: '', icon: null, tone: '' } satisfies StandOutView;
}

function section(id: string, facts: readonly StandOutView[]): SectionView {
  return {
    id,
    datasets: facts.map((f) => ({ rows: [f.view], from: null })),
    children: [],
  } as unknown as SectionView;
}

const picked = (sections: Record<string, StandOutView[]>) =>
  knownFor(
    Object.values(sections).flat(),
    Object.entries(sections).map(([id, facts]) => section(id, facts)),
    2026,
  ).map((s) => s.view.row.indicator.id);

describe('knownFor', () => {
  it('takes the most extreme of each category, three at most', () => {
    expect(
      picked({
        a: [fact('a1', {}, { meter: 0.95 }), fact('a2', {}, { meter: 0.99 })],
        b: [fact('b1', {}, { meter: 1 })],
        c: [fact('c1', {}, { meter: 0.92 })],
        d: [fact('d1', {}, { meter: 0.91 })],
      }),
    ).toEqual(['b1', 'a2', 'c1']);
  });

  it('leaves out totals, low values, old and flagged ones, and all where lower is better', () => {
    expect(
      picked({
        a: [fact('total', { unit: 'persons', aggregation: 'sum' })],
        b: [fact('low', {}, { meter: 0.02 })],
        c: [fact('old', {}, { period: '2019' })],
        d: [fact('flagged', {}, { flag: true })],
        e: [fact('deaths', { direction: 'lower-is-better' })],
        f: [fact('pass', { direction: 'higher-is-better' })],
      }),
    ).toEqual(['pass']);
  });
});
