import { IndicatorDefinition } from '../../../interfaces/catalog';
import { RowView } from '../place-dataset.component';
import { SectionView } from '../place-page.views';
import { defaultFigure, figureKey, figureRows } from './place-figure';

function row(
  id: string,
  indicator: Partial<IndicatorDefinition> = {},
  over: Partial<RowView> = {},
): RowView {
  const definition = { id, name: id, unit: 'persons', aggregation: 'sum', decimals: 0 };
  return {
    row: {
      dataset: { id: 'd', indicators: [{ ...definition, ...indicator }] },
      indicator: { ...definition, ...indicator },
      series: [],
    },
    latest: { period: '2025', value: 1 },
    explore: { dataset: 'd' },
    from: null,
    ...over,
  } as unknown as RowView;
}

const section = (rows: RowView[]): SectionView =>
  ({
    id: 's',
    name: 's',
    datasets: [{ dataset: rows[0].row.dataset, rows, compositions: [], from: null }],
    children: [],
  }) as unknown as SectionView;

describe('the figure the Overview looks at (ADR-0121)', () => {
  it('is any of the place’s own latest values the map can draw and size can order', () => {
    const rows = [
      row('people'),
      row('faith', { sensitivity: 'identity' }),
      row('unmapped', {}, { explore: null }),
      row('old', {}, { latest: undefined }),
      row('counties', {}, { from: { id: 'P', name: 'P', level: 'nuts3' } }),
      row('modelled', { kind: 'modelled' }),
    ];
    expect([...figureRows([section(rows)]).keys()]).toEqual(['d/people', 'd/modelled']);
  });

  it('is the population when none is asked for, else the first ranked key value', () => {
    const people = row('people');
    const first = row('first');
    const profile = [{ categoryId: 'c', categoryName: 'c', icon: 'groups' as const, view: first }];
    expect(defaultFigure(people, profile)).toBe(people);
    expect(defaultFigure(row('people', {}, { explore: null }), profile)).toBe(first);
    expect(defaultFigure(null, [])).toBeNull();
    expect(figureKey(first)).toBe('d/first');
  });
});
