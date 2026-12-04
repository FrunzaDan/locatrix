import { TEST_CONFIG, testDataset } from '../testing/fake-data-source';
import { indicatorScale } from './color-scale';
import { ObservationIndex } from './observation-index';
import { ObservationRow, ObservationsArtifact } from '../interfaces/observations';
import { changeNeeds, changeOption, changeValues, oneFlag, placeCount } from './value-view-change';
import { ViewContext, ViewedValues, ViewInputs, viewOptions, viewValues } from './value-view';
import { resolveValueView } from './value-view-url';

// Real-ish numbers: resident population of three Testland regions, 2020 and 2024, with the source's flags.
const dataset = testDataset({
  periods: ['2020', '2022', '2024'],
  flags: [
    { code: 'p', label: 'provisional', count: 2 },
    { code: 'e', label: 'estimated', count: 1 },
    { code: 'z', label: 'none mapped', count: 1, coverageGap: true },
  ],
});
const indicator = dataset.indicators[0];
const rows: ObservationRow[] = [
  ['population', 'XX', '2020', 19_354_339, null],
  ['population', 'XX', '2024', 19_064_409, 'p'],
  // North shrinks, South grows: (b − a) / a × 100.
  ['population', 'XX1', '2020', 691_106, null],
  ['population', 'XX1', '2024', 679_141, 'p'],
  ['population', 'XX2', '2020', 1_829_000, 'e'],
  ['population', 'XX2', '2024', 1_878_000, 'p'],
  // East has no 2020 value; West a base of 0; Centre a coverage gap in 2020.
  ['population', 'XX3', '2024', 50_000, null],
  ['population', 'XX4', '2020', 0, null],
  ['population', 'XX4', '2024', 12, null],
  ['population', 'XX5', '2020', 0, 'z'],
  ['population', 'XX5', '2024', 300, null],
  ['population', 'XX1', '2022', 685_000, null],
];
const artifact: ObservationsArtifact = {
  datasetId: dataset.id,
  version: 'test',
  columns: ['indicator', 'geo', 'period', 'value', 'flag'],
  rows,
};
const index = new ObservationIndex(artifact);
const placeIds = new Set(['XX1', 'XX2', 'XX3', 'XX4', 'XX5', 'XX6']);
const subject = { dataset, indicator, level: 'nuts3', period: '2024' } as const;
const context: ViewContext = {
  subject,
  periods: ['2024', '2022', '2020'],
  content: TEST_CONFIG.countryContent,
  datasets: [dataset],
};
const inputs: ViewInputs = {
  ...subject,
  countryCode: 'XX',
  placeIds,
  index,
  extra: new Map(),
  context,
};

function viewed(from: string, over: Partial<ViewInputs> = {}): ViewedValues {
  const result = changeValues({ kind: 'change', from }, { ...inputs, ...over });
  if (typeof result === 'string') {
    throw new Error(result);
  }
  return result;
}

const pct = (a: number, b: number) => ((b - a) / a) * 100;

describe('change view', () => {
  it('offers "Change since …" with the earlier periods, latest first, starting from the latest', () => {
    const option = changeOption(context);
    expect(option?.label).toBe('Change since …');
    expect(option?.choiceLabel).toBe('Since');
    expect(option?.choices?.map((c) => c.value)).toEqual(['2022', '2020']);
    expect(option?.view).toEqual({ kind: 'change', from: '2022' });
    expect(viewOptions(context).map((o) => o.kind)).toContain('change');
    // A link's `from` among the choices is kept; one that is not falls back to the latest earlier period.
    const options = viewOptions(context);
    expect(resolveValueView({ kind: 'change', from: '2020' }, options)).toEqual({
      kind: 'change',
      from: '2020',
    });
    expect(resolveValueView({ kind: 'change', from: '2024' }, options)).toEqual({
      kind: 'change',
      from: '2022',
    });
  });

  it('is not offered for the first period, where nothing comes before', () => {
    expect(changeOption({ ...context, subject: { ...subject, period: '2020' } })).toBeNull();
  });

  it('asks for the main dataset in the `from` period only', () => {
    expect(changeNeeds({ kind: 'change', from: '2020' }, context)).toEqual([
      { datasetId: dataset.id, periods: ['2020'] },
    ]);
    expect(changeNeeds({ kind: 'change', from: '2024' }, context)).toEqual([]);
  });

  it('computes (b − a) / a × 100 of two published values, marked as computed', () => {
    const v = viewed('2020');
    expect(v.computed).toBe(true);
    expect(v.unavailable).toBeNull();
    expect(v.value('XX1')).toBeCloseTo(pct(691_106, 679_141), 10);
    expect(v.value('XX1')).toBeCloseTo(-1.731, 3);
    expect(v.value('XX2')).toBeCloseTo(pct(1_829_000, 1_878_000), 10);
    expect([...v.values().keys()]).toEqual(['XX1', 'XX2']);
    expect(v.label).toBe('% change 2020–2024 (computed)');
    expect([v.unit, v.decimals, v.aggregation]).toEqual(['percent', 1, 'none']);
    expect(v.describe?.('XX1')).toBe(
      'computed from 691,106 people in 2020 and 679,141 people in 2024',
    );
    expect(v.describe?.('XX3')).toBeNull();
  });

  it('leaves out a missing end, a base of 0 and a coverage gap, and counts each in the notes', () => {
    const v = viewed('2020');
    for (const id of ['XX3', 'XX4', 'XX5', 'XX6']) {
      expect(v.value(id)).toBeUndefined();
    }
    expect(v.notes[0]).toContain('Computed by Locatrix from published values');
    expect(v.notes[0]).toContain('(b − a) / a × 100');
    expect(v.notes[0]).toContain(`${dataset.id}/population`);
    expect(v.notes[0]).toContain('from 2020 (a) to 2024 (b)');
    expect(v.notes[1]).toBe(
      'Left out: 1 place with a value in only one of the two periods, 1 place with a 2020 value of 0 or ' +
        'below, 1 place whose value in either period is a coverage gap (not a measured value).',
    );
  });

  it('writes counts of places in the plural form', () => {
    expect([0, 1, 2, 1200].map(placeCount)).toEqual([
      '0 places',
      '1 place',
      '2 places',
      '1,200 places',
    ]);
  });

  it('gives both ends’ flags with their periods as one flag', () => {
    const v = viewed('2020');
    // One end flagged.
    expect(v.flag('XX1')).toEqual(
      expect.objectContaining({ code: 'p', label: 'provisional, 2024', described: true }),
    );
    // Both ends, different codes.
    expect(v.flag('XX2')).toEqual(
      expect.objectContaining({ code: 'e/p', label: 'estimated, 2020; provisional, 2024' }),
    );
    // The gap end keeps its gap mark, so the table says why there is no value.
    expect(v.flag('XX5')?.coverageGap).toBe(true);
    expect(v.flag('XX4')).toBeNull();
    // Same code at both ends: one entry naming both periods.
    const both = new ObservationIndex({
      ...artifact,
      rows: [
        ['population', 'XX1', '2020', 100, 'p'],
        ['population', 'XX1', '2024', 110, 'p'],
      ],
    });
    expect(viewed('2020', { index: both }).flag('XX1')?.label).toBe('provisional, 2020 and 2024');
  });

  it('joins flags keeping a series break or a coverage gap', () => {
    expect(oneFlag([])).toBeNull();
    const one = { code: 'b', label: 'break, 2024', described: true, seriesBreak: true as const };
    expect(oneFlag([one])).toBe(one);
    expect(
      oneFlag([one, { code: 'x', label: 'flag “x”, 2020', described: false }])?.seriesBreak,
    ).toBe(true);
  });

  it('compares with the country’s change computed the same way, not the mean of the places', () => {
    const v = viewed('2020');
    expect(v.countryValue).toBeCloseTo(pct(19_354_339, 19_064_409), 10);
    expect(v.notes[2]).toContain('the country’s % change');
    const scale = indicatorScale(
      [...v.values().values()],
      { direction: indicator.direction, aggregation: v.aggregation },
      { value: v.countryValue, label: 'Testland' },
    );
    expect(scale.reference?.value).toBe(v.countryValue);
    expect(scale.reference?.label).toBe('Testland');
    // No direction: green above, yellow below, never red.
    expect(scale.reference?.sense).toBe('above');

    // Without the country's values, the average of the places shown.
    const noCountry = new ObservationIndex({
      ...artifact,
      rows: rows.filter((r) => r[1] !== 'XX'),
    });
    const w = viewed('2020', { index: noCountry });
    expect(w.countryValue).toBeUndefined();
    expect(w.notes[2]).toContain('average');
  });

  it('reads the `from` period from the extra index when the main one holds only the shown year', () => {
    const year2024 = new ObservationIndex(
      { ...artifact, rows: rows.filter((r) => r[2] === '2024') },
      new Set(['2024']),
    );
    const year2020 = new ObservationIndex(
      { ...artifact, rows: rows.filter((r) => r[2] === '2020') },
      new Set(['2020']),
    );
    const v = viewed('2020', { index: year2024, extra: new Map([[dataset.id, year2020]]) });
    expect(v.value('XX1')).toBeCloseTo(pct(691_106, 679_141), 10);
    expect(v.csvColumns.map((c) => c.header)).toEqual([
      'value_a (2020, published)',
      'value_b (2024, published)',
    ]);
    expect(v.csvColumns.map((c) => c.value('XX1'))).toEqual([691_106, 679_141]);
    expect(v.csvColumns.map((c) => c.value('XX6'))).toEqual([null, null]);

    // Not loaded: a reason, and the page shows the published values.
    expect(changeValues({ kind: 'change', from: '2020' }, { ...inputs, index: year2024 })).toMatch(
      /could not both be loaded/,
    );
  });

  it('says why it cannot compute: `from` not before the period, or no place with both values', () => {
    expect(changeValues({ kind: 'change', from: '2024' }, inputs)).toMatch(/is not before/);
    const fallback = viewValues({ kind: 'change', from: '2024' }, inputs);
    expect(fallback.computed).toBe(false);
    expect(fallback.unavailable).toMatch(/is not before/);
    expect(fallback.value('XX1')).toBe(679_141);
    const zeros = new ObservationIndex({
      ...artifact,
      rows: [
        ['population', 'XX1', '2020', 0, null],
        ['population', 'XX1', '2024', 5, null],
      ],
    });
    expect(changeValues({ kind: 'change', from: '2020' }, { ...inputs, index: zeros })).toMatch(
      /No place/,
    );
  });
});
