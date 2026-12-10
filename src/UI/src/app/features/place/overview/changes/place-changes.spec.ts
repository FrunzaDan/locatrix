import { IndicatorDefinition, TemporalResolution } from '../../../../interfaces/catalog';
import { RowView } from '../../place-dataset.component';
import { SectionView } from '../../place-page.views';
import { changeYears, moveTone, placeChanges, rowMoves, toneClass } from './place-changes';

type Point = readonly [string, number, string?];

/** A row as the page builds it, with only what the timeline reads. */
function row(
  dataset: string,
  indicator: Partial<IndicatorDefinition> & { id: string },
  points: readonly Point[],
  options: { resolution?: TemporalResolution; from?: boolean; periods?: readonly string[] } = {},
): RowView {
  const definition: IndicatorDefinition = {
    name: indicator.id,
    unit: 'persons',
    aggregation: 'sum',
    decimals: 0,
    derivedLevels: [],
    ...indicator,
  };
  const series = points.map(([period, value, flag]) => ({ period, value, flag: flag ?? null }));
  const last = series.at(-1);
  return {
    row: {
      dataset: {
        id: dataset,
        indicators: [definition],
        sourceIds: [],
        temporalResolution: options.resolution ?? 'annual',
        periods: options.periods ?? [],
        flags: [
          { code: 'p', label: 'provisional' },
          { code: 'b', label: 'break in time series', seriesBreak: true },
        ],
      },
      indicator: definition,
      series,
    },
    latest: last ? { period: last.period, value: last.value, of: 10 } : undefined,
    meter: 0.5,
    explore: null,
    from: options.from ? { id: 'P', name: 'Parent', level: 'nuts3' } : null,
  } as unknown as RowView;
}

function section(id: string, rows: RowView[]): SectionView {
  return {
    id,
    name: id,
    notes: [],
    sources: [],
    datasets: rows.map((r) => ({
      dataset: r.row.dataset,
      rows: [r],
      compositions: [],
      from: r.from,
      sources: [],
    })),
    children: [],
  };
}

const ids = (sections: SectionView[], max?: number, perDataset?: number) =>
  placeChanges(sections, 2026, max, perDataset).moves.map((m) => m.key);

describe('What changed: the moves picked', () => {
  it('computes each move as Explore’s % change, both published values kept', () => {
    const r = row('a', { id: 'x' }, [
      ['2020', 100],
      ['2021', 120],
      ['2022', 90],
    ]);
    const { moves, leftOut } = rowMoves(r, 's', 0);
    expect(leftOut).toEqual([]);
    expect(moves.map((m) => [m.from.value, m.to.value, m.change, m.latest])).toEqual([
      [100, 120, 20, false],
      [120, 90, -25, true],
    ]);
  });

  it('leaves out a pair across a break, with a flag, across a gap or from 0, and counts each', () => {
    const r = row('a', { id: 'x' }, [
      ['2015', 0],
      ['2016', 10],
      ['2018', 12],
      ['2019', 15, 'p'],
      ['2020', 20, 'b'],
      ['2021', 25],
      ['2022', 30],
    ]);
    const changes = placeChanges([section('s', [r])], 2026);
    expect(changes.moves.map((m) => m.to.period)).toEqual(['2022']);
    // 2015→2016 from 0; 2016→2018 a gap; 2018→2019 and 2020→2021 flagged; 2019→2020 across the break.
    expect(changes.leftOut).toEqual({ breaks: 1, flagged: 2, gaps: 1, base: 1 });
    expect(changes.pairs).toBe(6);
    expect(changes.possible).toBe(1);
  });

  it('takes a pair with only unpublished periods between as a move (elections four years apart)', () => {
    const elections = ['2012', '2016', '2020', '2024'];
    const r = row(
      'turnout',
      { id: 'x' },
      [
        ['2016', 50],
        ['2020', 40],
        ['2024', 60],
      ],
      { periods: elections },
    );
    const changes = placeChanges([section('s', [r])], 2026);
    expect(changes.moves.map((m) => `${m.from.period}→${m.to.period}`).sort()).toEqual([
      '2016→2020',
      '2020→2024',
    ]);
    expect(changes.leftOut.gaps).toBe(0);
    const holed = row(
      'turnout',
      { id: 'x' },
      [
        ['2016', 50],
        ['2024', 60],
      ],
      { periods: elections },
    );
    expect(placeChanges([section('s', [holed])], 2026).leftOut.gaps).toBe(1);
  });

  it('takes only the place’s own values the Overview may show', () => {
    const points: Point[] = [
      ['2020', 10],
      ['2021', 20],
    ];
    const sections = [
      section('s', [
        row('own', { id: 'own' }, points),
        row('anc', { id: 'anc' }, points, { from: true }),
        row('sens', { id: 'sens', sensitivity: 'identity' }, points),
        row('cat', { id: 'cat', categories: [{ code: 1, label: 'A' }] }, points),
        row('mod', { id: 'mod', kind: 'modelled' }, points),
      ]),
    ];
    expect(ids(sections)).toEqual(['own/own/2021']);
    expect(placeChanges(sections, 2026).pairs).toBe(1);
  });

  it('picks the largest, at most 2 per dataset and 8 in all, newest first', () => {
    const big = row('a', { id: 'big' }, [
      ['2019', 100],
      ['2020', 200],
      ['2021', 150],
      ['2022', 300],
    ]);
    const small = row('b', { id: 'small' }, [
      ['2020', 100],
      ['2021', 101],
    ]);
    const mid = row('c', { id: 'mid' }, [
      ['2022', 100],
      ['2023', 140],
    ]);
    const sections = [section('s', [big, small]), section('t', [mid])];
    // big: +100 % (2020), −25 % (2021), +100 % latest (2022): two kept; then mid +40 %, then small +1 %.
    expect(ids(sections)).toEqual(['c/mid/2023', 'a/big/2022', 'b/small/2021', 'a/big/2020']);
    expect(ids(sections, 2)).toEqual(['a/big/2022', 'a/big/2020']);
    expect(ids(sections, 8, 1)).toEqual(['c/mid/2023', 'a/big/2022', 'b/small/2021']);
  });

  it('gives a value’s newest move a small priority and breaks ties in page order', () => {
    const older = row('a', { id: 'older' }, [
      ['2018', 100],
      ['2019', 150],
      ['2020', 140],
    ]);
    // +45 % newest counts as 56 %, above an older +50 %.
    const recent = row('b', { id: 'recent' }, [
      ['2020', 100],
      ['2021', 145],
    ]);
    expect(ids([section('s', [older, recent])], 1)).toEqual(['b/recent/2021']);
    // Equal moves: the first in page order wins.
    const first = row('c', { id: 'first' }, [
      ['2020', 100],
      ['2021', 110],
    ]);
    const second = row('d', { id: 'second' }, [
      ['2020', 100],
      ['2021', 110],
    ]);
    expect(ids([section('s', [first]), section('t', [second])], 1)).toEqual(['c/first/2021']);
    // Shown in the same year: page order.
    expect(ids([section('s', [first]), section('t', [second])])).toEqual([
      'c/first/2021',
      'd/second/2021',
    ]);
  });

  it('orders the timeline by the later period and groups it by year', () => {
    const monthly = row(
      'm',
      { id: 'm' },
      [
        ['2023-11', 100],
        ['2023-12', 150],
      ],
      { resolution: 'monthly' },
    );
    const quarterly = row(
      'q',
      { id: 'q' },
      [
        ['2023-Q2', 100],
        ['2023-Q3', 150],
      ],
      { resolution: 'quarterly' },
    );
    const annual = row('y', { id: 'y' }, [
      ['2021', 100],
      ['2022', 150],
    ]);
    const moves = placeChanges([section('s', [annual, quarterly, monthly])], 2026).moves;
    expect(moves.map((m) => m.to.period)).toEqual(['2023-12', '2023-Q3', '2022']);
    expect(changeYears(moves).map((y) => [y.year, y.moves.length])).toEqual([
      ['2023', 2],
      ['2022', 1],
    ]);
  });

  it('says better or worse only with a cited better side, and never red without one', () => {
    const up = (direction?: IndicatorDefinition['direction']) =>
      row('a', { id: 'x', direction }, [
        ['2020', 100],
        ['2021', 120],
      ]);
    const tone = (change: number, direction?: IndicatorDefinition['direction']) =>
      moveTone({ change, view: up(direction) });
    expect(tone(20, 'higher-is-better')).toBe('better');
    expect(tone(-20, 'higher-is-better')).toBe('worse');
    expect(tone(20, 'lower-is-better')).toBe('worse');
    expect(tone(20)).toBe('higher');
    expect(tone(-20)).toBe('lower');
    expect(tone(0)).toBe('same');
    expect(toneClass('worse')).toBe('lx-verdict-worse');
    expect(toneClass('lower')).toBe('lx-verdict-lower');
    expect(toneClass('higher')).toBe('lx-verdict-better');
    expect(toneClass('same')).toBe('');
  });
});
