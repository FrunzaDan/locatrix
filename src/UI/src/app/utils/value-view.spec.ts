import { flaggedCatalog } from '../testing/flagged-data';
import { TEST_CONFIG } from '../testing/fake-data-source';
import { ObservationIndex } from './observation-index';
import {
  joinNeeds,
  PUBLISHED,
  sameNeeds,
  sameView,
  ViewContext,
  viewChoice,
  ViewInputs,
  viewNeeds,
  viewOptions,
  viewValues,
} from './value-view';

const dataset = flaggedCatalog().datasets[0];
const indicator = dataset.indicators[0];
const index = new ObservationIndex({
  datasetId: dataset.id,
  version: 'test',
  columns: ['indicator', 'geo', 'period', 'value', 'flag'],
  rows: [
    ['population', 'XX', '2024', 300, 'e'],
    ['population', 'XX1', '2024', 100, 'p'],
    ['population', 'XX2', '2024', 200, null],
    ['population', 'XX1', '2023', 90, null],
  ],
});
const subject = { dataset, indicator, level: 'nuts3', period: '2024' } as const;
const context: ViewContext = {
  subject,
  periods: ['2024', '2023'],
  content: TEST_CONFIG.countryContent,
  datasets: flaggedCatalog().datasets,
};
const inputs: ViewInputs = {
  ...subject,
  countryCode: 'XX',
  placeIds: new Set(['XX1', 'XX2', 'XX3']),
  index,
  extra: new Map(),
  context,
};

describe('value view', () => {
  it('gives the published values exactly as the index holds them', () => {
    const viewed = viewValues(PUBLISHED, inputs);
    expect(viewed.unavailable).toBeNull();
    expect(viewed.computed).toBe(false);
    expect([...viewed.values()]).toEqual([
      ['XX1', 100],
      ['XX2', 200],
    ]);
    expect(viewed.value('XX1')).toBe(100);
    expect(viewed.value('XX3')).toBeUndefined();
    expect(viewed.flag('XX1')?.label).toBe('provisional');
    expect(viewed.flag('XX2')).toBeNull();
    expect(viewed.countryValue).toBe(300);
    expect(viewed.label).toBeNull();
    expect([viewed.unit, viewed.decimals, viewed.aggregation]).toEqual(['persons', 0, 'sum']);
    expect(viewed.csvColumns).toEqual([]);
    expect(viewed.notes).toEqual([]);
  });

  it('holds no value for a period the index has not loaded, nor for another dataset', () => {
    const otherYear = new ObservationIndex(index.artifact, new Set(['2023']));
    expect(viewValues(PUBLISHED, { ...inputs, index: otherYear }).values().size).toBe(0);
    expect(viewValues(PUBLISHED, { ...inputs, index: otherYear }).value('XX1')).toBeUndefined();
    const other = new ObservationIndex({ ...index.artifact, datasetId: 'xx-other' });
    expect(viewValues(PUBLISHED, { ...inputs, index: other }).countryValue).toBeUndefined();
  });

  it('falls back to the published values, saying why, for a view whose branch cannot compute it', () => {
    const viewed = viewValues({ kind: 'perArea' }, inputs);
    expect(viewed.unavailable).toBeTruthy();
    expect(viewed.computed).toBe(false);
    expect(viewed.value('XX1')).toBe(100);
  });

  it('offers "As published" first, and only what a branch can compute here', () => {
    const options = viewOptions(context);
    expect(options[0]).toEqual(expect.objectContaining({ kind: 'published', view: PUBLISHED }));
    expect(viewOptions(null).map((o) => o.kind)).toEqual(['published']);
    expect(viewNeeds(PUBLISHED, context)).toEqual([]);
  });

  it('offers no % change for a modelled indicator (ADR-0041)', () => {
    const observed = viewOptions(context).map((o) => o.kind);
    expect(observed).toContain('change');
    const modelled = { ...indicator, kind: 'modelled' as const, scenario: 'RCP4.5' };
    const options = viewOptions({ ...context, subject: { ...subject, indicator: modelled } });
    // The % change gives way to the difference, which ADR-0030 offers for every modelled indicator.
    expect(options.map((o) => o.kind)).toEqual(
      observed.map((k) => (k === 'change' ? 'difference' : k)),
    );
  });

  it('offers only "As published" for a categorical indicator: codes have no computed view (ADR-0048)', () => {
    const party = { ...indicator, categories: [{ code: 1, label: 'A' }] };
    expect(
      viewOptions({ ...context, subject: { ...subject, indicator: party } }).map((o) => o.kind),
    ).toEqual(['published']);
    // A sensitive number keeps its views (a share of a census group per 1,000 people is still a number).
    const sensitive = { ...indicator, sensitivity: 'identity' as const };
    expect(viewOptions({ ...context, subject: { ...subject, indicator: sensitive } }).length).toBe(
      viewOptions(context).length,
    );
  });

  it('joins the needs of several levels, one per dataset, and compares them by content', () => {
    const joined = joinNeeds(
      [{ datasetId: 'a', periods: ['2024'] }],
      [
        { datasetId: 'a', periods: ['2020', '2024'] },
        { datasetId: 'b', periods: null },
      ],
      [{ datasetId: 'b', periods: ['2024'] }],
    );
    expect(joined).toEqual([
      { datasetId: 'a', periods: ['2020', '2024'] },
      { datasetId: 'b', periods: null },
    ]);
    expect(sameNeeds(joined, joinNeeds(joined))).toBe(true);
    expect(sameNeeds(joined, [{ datasetId: 'a', periods: ['2024'] }])).toBe(false);
  });

  it('names a view by its kind and its choice', () => {
    const population = { datasetId: 'xx-population', indicatorId: 'population' };
    expect(viewChoice({ kind: 'change', from: '2020' })).toBe('2020');
    expect(viewChoice({ kind: 'perCapita', population })).toBe('xx-population/population');
    expect(viewChoice({ kind: 'perArea' })).toBeNull();
    expect(sameView({ kind: 'change', from: '2020' }, { kind: 'change', from: '2020' })).toBe(true);
    expect(sameView({ kind: 'change', from: '2020' }, { kind: 'change', from: '2021' })).toBe(
      false,
    );
    expect(sameView(PUBLISHED, { kind: 'perArea' })).toBe(false);
  });
});
