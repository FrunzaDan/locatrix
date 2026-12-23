import { testDataset } from '../../testing/fake-data-source';
import { formatDelta } from '../../core/i18n/format';
import { indicatorScale } from '../colour/color-scale';
import { ObservationIndex } from './observation-index';
import { ObservationRow, ObservationsArtifact } from '../../interfaces/observations';
import { DatasetInfo } from '../../interfaces/catalog';
import { ViewContext, ViewedValues, ViewInputs, viewOptions, viewValues } from './value-view';
import {
  difference,
  differenceNeeds,
  differenceOption,
  differenceSize,
  differenceUnit,
  differenceUnitText,
  differenceValues,
  formatDifference,
  isPercentUnit,
} from './value-view-difference';
import {
  nextValueView,
  parseValueView,
  resolveValueView,
  valueViewNotice,
  valueViewQuery,
  viewWithChoice,
} from '../url/value-view-url';

// A share (%) of three Testland regions, 2020 and 2024, with the source's flags.
function setup(overrides: Partial<DatasetInfo['indicators'][number]> = {}) {
  const base = testDataset({
    periods: ['2020', '2022', '2024'],
    flags: [
      { code: 'p', label: 'provisional', count: 2 },
      { code: 'b', label: 'break in series', count: 1, seriesBreak: true },
      { code: 'z', label: 'none mapped', count: 1, coverageGap: true },
    ],
  });
  const indicator = {
    ...base.indicators[0],
    id: 'share',
    name: 'Share',
    unit: '%',
    aggregation: 'none' as const,
    decimals: 1,
    ...overrides,
  };
  const dataset = { ...base, indicators: [indicator] };
  const rows: ObservationRow[] = [
    ['share', 'XX', '2020', 4, null],
    ['share', 'XX', '2024', 6.5, 'p'],
    ['share', 'XX1', '2020', 4, null],
    ['share', 'XX1', '2024', 6, 'p'],
    ['share', 'XX2', '2020', 8.5, null],
    ['share', 'XX2', '2024', 7, null],
    // No change at all.
    ['share', 'XX3', '2020', 5, null],
    ['share', 'XX3', '2024', 5, null],
    // One end only; a series break at the end; a coverage gap at the start.
    ['share', 'XX4', '2024', 9, null],
    ['share', 'XX5', '2020', 1, null],
    ['share', 'XX5', '2024', 2, 'b'],
    ['share', 'XX6', '2020', 0, 'z'],
    ['share', 'XX6', '2024', 3, null],
    ['share', 'XX1', '2022', 5, null],
  ];
  const artifact: ObservationsArtifact = {
    datasetId: dataset.id,
    version: 'test',
    columns: ['indicator', 'geo', 'period', 'value', 'flag'],
    rows,
  };
  const index = new ObservationIndex(artifact);
  const subject = { dataset, indicator, level: 'nuts3', period: '2024' } as const;
  const context: ViewContext = {
    subject,
    periods: ['2024', '2022', '2020'],
    datasets: [dataset],
  };
  const inputs: ViewInputs = {
    ...subject,
    countryCode: 'XX',
    placeIds: new Set(['XX1', 'XX2', 'XX3', 'XX4', 'XX5', 'XX6', 'XX7']),
    index,
    extra: new Map(),
    context,
  };
  return { dataset, indicator, context, inputs, artifact };
}

const { dataset, indicator, context, inputs, artifact } = setup();

function viewed(from: string, over: Partial<ViewInputs> = {}): ViewedValues {
  const result = differenceValues({ kind: 'difference', from }, { ...inputs, ...over });
  if (typeof result === 'string' || 'start' in result) {
    throw new Error(typeof result === 'string' ? result : result.text);
  }
  return result;
}

describe('difference view', () => {
  it('offers "Difference since …" for unaggregated and modelled indicators, not for sums', () => {
    const option = differenceOption(context);
    expect(option?.label).toBe('Difference since …');
    expect(option?.choiceLabel).toBe('Since');
    expect(option?.choices?.map((c) => c.value)).toEqual(['2022', '2020']);
    expect(option?.view).toEqual({ kind: 'difference', from: '2022' });
    expect(viewOptions(context).map((o) => o.kind)).toEqual(['published', 'change', 'difference']);

    const sum = setup({ aggregation: 'sum' }).context;
    expect(differenceOption(sum)).toBeNull();
    expect(viewOptions(sum).map((o) => o.kind)).not.toContain('difference');

    const modelled = setup({ aggregation: 'sum', kind: 'modelled' }).context;
    expect(differenceOption(modelled)?.kind).toBe('difference');

    // The first period has nothing before it.
    expect(
      differenceOption({ ...context, subject: { ...context.subject, period: '2020' } }),
    ).toBeNull();
  });

  it('asks for the `from` period, and of a dataset with a series break for those between', () => {
    expect(differenceNeeds({ kind: 'difference', from: '2020' }, context)).toEqual([
      { datasetId: dataset.id, periods: ['2020', '2022'] },
    ]);
    const plain = { ...dataset, flags: [] };
    const other = { ...context, subject: { ...context.subject, dataset: plain } };
    expect(differenceNeeds({ kind: 'difference', from: '2020' }, other)).toEqual([
      { datasetId: dataset.id, periods: ['2020'] },
    ]);
    expect(differenceNeeds({ kind: 'difference', from: '2024' }, context)).toEqual([]);
  });

  it('computes b − a in percentage points for a percentage, marked as computed', () => {
    const v = viewed('2020');
    expect(v.computed).toBe(true);
    expect(v.unavailable).toBeNull();
    expect(v.value('XX1')).toBe(2);
    expect(v.value('XX2')).toBe(-1.5);
    expect(v.value('XX3')).toBe(0);
    expect([v.unit, v.decimals, v.aggregation]).toEqual(['pp', 1, 'none']);
    expect(v.label).toBe('Difference 2020–2024 (computed)');
    expect([...v.values().keys()]).toEqual(['XX1', 'XX2', 'XX3']);
    expect(v.describe?.('XX1')).toBe('computed from 4.0 % in 2020 and 6.0 % in 2024');
    expect(v.describe?.('XX3')).toBe('no change, 5.0 % in 2020 and 5.0 % in 2024');
    expect(v.describe?.('XX4')).toBeNull();
  });

  it('keeps the indicator’s own unit when it is not a percentage', () => {
    const days = setup({ unit: 'days', decimals: 0 });
    const index = new ObservationIndex({
      ...days.artifact,
      rows: [
        ['share', 'XX1', '2020', 10, null],
        ['share', 'XX1', '2024', 14, null],
      ],
    });
    const result = differenceValues(
      { kind: 'difference', from: '2020' },
      { ...days.inputs, index },
    ) as ViewedValues;
    expect([result.value('XX1'), result.unit, result.decimals]).toEqual([4, 'days', 0]);
    expect([differenceUnit('%'), differenceUnit('percent'), differenceUnit('% of area')]).toEqual([
      'pp',
      'pp',
      'pp of area',
    ]);
    expect([isPercentUnit('%'), isPercentUnit('% of GDP'), isPercentUnit('persons')]).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('leaves out a missing end, a coverage gap and a series break, and counts each', () => {
    const v = viewed('2020');
    for (const id of ['XX4', 'XX5', 'XX6', 'XX7']) {
      expect(v.value(id)).toBeUndefined();
    }
    expect(v.notes[0]).toContain('Computed by Clar from published values');
    expect(v.notes[0]).toContain('b − a');
    expect(v.notes[0]).toContain('percentage points (pp)');
    expect(v.notes[0]).toContain(`${dataset.id}/share`);
    expect(v.notes[1]).toBe(
      'Left out: 1 place with a value in only one of the two periods, 1 place whose value in either period ' +
        'is a coverage gap (not a measured value), 1 place with a series break between the two periods (the ' +
        'two values are not comparable).',
    );
  });

  it('gives both ends’ flags with their periods as one flag', () => {
    const v = viewed('2020');
    expect(v.flag('XX1')).toEqual(
      expect.objectContaining({ code: 'p', label: 'provisional, 2024' }),
    );
    expect(v.flag('XX2')).toBeNull();
    expect(v.flag('XX6')?.coverageGap).toBe(true);
    expect(v.flag('XX5')?.seriesBreak).toBe(true);
  });

  it('compares with the country’s difference computed the same way', () => {
    const v = viewed('2020');
    expect(v.countryValue).toBe(2.5);
    expect(v.notes[2]).toContain('the country’s difference');
    expect(v.notes[2]).toContain('+2.5 pp');
    const scale = indicatorScale(
      [...v.values().values()],
      { direction: indicator.direction, aggregation: v.aggregation },
      { value: v.countryValue, label: 'Testland' },
    );
    expect(scale.reference?.value).toBe(2.5);
    expect(scale.reference?.sense).toBe('above');

    const noCountry = new ObservationIndex({
      ...artifact,
      rows: artifact.rows.filter((r) => r[1] !== 'XX'),
    });
    const w = viewed('2020', { index: noCountry });
    expect(w.countryValue).toBeUndefined();
    expect(w.notes[2]).toContain('average');
  });

  it('writes the three CSV input columns and reads `from` from the extra index', () => {
    const years = (...held: string[]) =>
      new ObservationIndex(
        { ...artifact, rows: artifact.rows.filter((r) => held.includes(r[2])) },
        new Set(held),
      );
    const extra = new Map([[dataset.id, years('2020', '2022')]]);
    const v = viewed('2020', { index: years('2024'), extra });
    expect(v.value('XX1')).toBe(2);
    expect(v.csvColumns.map((c) => c.header)).toEqual([
      'value_a (2020, published)',
      'value_b (2024, published)',
    ]);
    expect(v.csvColumns.map((c) => c.value('XX1'))).toEqual([4, 6]);
    expect(v.csvColumns.map((c) => c.value('XX7'))).toEqual([null, null]);
    expect(
      differenceValues({ kind: 'difference', from: '2020' }, { ...inputs, index: years('2024') }),
    ).toMatch(/could not both be loaded/);
  });

  it('says why it cannot compute, and the page then shows the published values', () => {
    expect(differenceValues({ kind: 'difference', from: '2024' }, inputs)).toMatch(/is not before/);
    const fallback = viewValues({ kind: 'difference', from: '2024' }, inputs);
    expect(fallback.computed).toBe(false);
    expect(fallback.value('XX1')).toBe(6);
    const one = new ObservationIndex({ ...artifact, rows: [['share', 'XX1', '2024', 6, null]] });
    expect(
      differenceValues({ kind: 'difference', from: '2020' }, { ...inputs, index: one }),
    ).toMatch(/No place/);
  });

  it('reads 0 as no change and drops float noise', () => {
    expect(difference(0.1 + 0.2, 0.3)).toBe(0);
    expect(difference(4, 6)).toBe(2);
    expect(formatDifference(0, 'pp', 1)).toBe('no change');
    expect(formatDifference(-1.5, 'pp', 1)).toBe('−1.5 pp');
    expect(formatDifference(2, 'pp', 1)).toBe('+2.0 pp');
  });

  it('writes percentage points with the abbreviation of formatDelta, so the Romanian build translates it', () => {
    expect(formatDifference(-1.5, 'pp', 1)).toBe(formatDelta(-1.5, 'pp', 1));
    expect(formatDifference(2, 'pp of area', 1)).toBe(`${formatDelta(2, 'pp', 1)} of area`);
    expect(formatDifference(2, 'EUR', 1)).toBe('+2.0 EUR');
  });
});

describe('difference view in the URL', () => {
  const option = differenceOption(context)!;
  const options = viewOptions(context);

  it('writes values=diff&from and reads it back', () => {
    const view = { kind: 'difference', from: '2020' } as const;
    expect(valueViewQuery(view)).toEqual({ values: 'diff', from: '2020', pop: null });
    expect(parseValueView({ values: 'diff', from: '2020', pop: null })).toEqual(view);
    expect(parseValueView({ values: 'diff', from: null, pop: null })).toBeNull();
    expect(viewWithChoice(option, '2020')).toEqual(view);
  });

  it('keeps a from among the choices and falls back to the latest otherwise', () => {
    expect(resolveValueView({ kind: 'difference', from: '2020' }, options)).toEqual({
      kind: 'difference',
      from: '2020',
    });
    expect(resolveValueView({ kind: 'difference', from: '1900' }, options)).toEqual({
      kind: 'difference',
      from: '2022',
    });
    // A sum has no difference option: the published values.
    const sum = viewOptions(setup({ aggregation: 'sum' }).context);
    expect(resolveValueView({ kind: 'difference', from: '2020' }, sum).kind).toBe('published');
    expect(nextValueView({ asked: { kind: 'difference', from: '2020' }, options }).kind).toBe(
      'difference',
    );
  });

  it('notices a bad link', () => {
    const params = { values: 'diff', from: null, pop: null };
    expect(valueViewNotice(params, resolveValueView(null, options), options, 'Share')).toContain(
      'not a values setting',
    );
    const asked = { values: 'diff', from: '2020', pop: null };
    const sum = viewOptions(setup({ aggregation: 'sum' }).context);
    expect(
      valueViewNotice(asked, resolveValueView(parseValueView(asked), sum), sum, 'Share'),
    ).toContain('cannot be shown as “values=diff&from=2020”');
    expect(
      valueViewNotice(asked, { kind: 'difference', from: '2020' }, options, 'Share'),
    ).toBeNull();
  });
});

describe('the size and the unit of a difference in words', () => {
  it('writes points for percentages, the own unit otherwise, never a sign', () => {
    expect(differenceSize(10, 'percent', 0)).toBe('10 pp');
    expect(differenceSize(-6.34, '%', 2)).toBe('6.34 pp');
    expect(differenceSize(-1.5, '% of area', 1)).toBe('1.5 pp of area');
    expect(differenceSize(0, '%', 0)).toBe('0 pp');
    expect(differenceSize(-1200, 'EUR', 0)).toBe('1,200 EUR');
  });

  it('names the unit above a table of differences', () => {
    expect(differenceUnitText('percent')).toBe('percentage points (pp)');
    expect(differenceUnitText('% of area')).toBe('percentage points (pp) of area');
    expect(differenceUnitText('persons')).toBe('people');
    expect(differenceUnitText('EUR')).toBe('EUR');
  });
});
