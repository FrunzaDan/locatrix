import { DatasetInfo, Licence } from '../../interfaces/catalog';
import { testCatalog, testDataset, testDetails, testOverlay } from '../../testing/fake-data-source';
import {
  collectFlags,
  computedIndicators,
  derivedLevelCounts,
  directedIndicators,
  ownLicences,
  privacyNotes,
  sourceUses,
  statusCounts,
} from './methodology';

const ODBL: Licence = {
  id: 'odbl',
  name: 'Open Database License',
  url: 'https://opendatacommons.org/licenses/odbl/1-0/',
  commercialUse: 'allowed',
};

const indicator = (
  overrides: Partial<DatasetInfo['indicators'][number]>,
): DatasetInfo['indicators'][number] => ({
  ...testDataset().indicators[0],
  ...overrides,
});

const rates = testDataset({
  id: 'xx-rates',
  title: 'Rates',
  indicators: [
    indicator({ id: 'unemployment', name: 'Unemployment rate', aggregation: 'none' }),
    indicator({
      id: 'deaths',
      name: 'Deaths per 1,000',
      aggregation: 'none',
      direction: 'lower-is-better',
      formula: 'deaths ÷ population × 1,000',
      derivedLevels: ['nuts3', 'country'],
    }),
    indicator({ id: 'income', name: 'Income', direction: 'higher-is-better' }),
  ],
  flags: [
    { code: 'p', label: 'provisional', count: 3 },
    { code: 'b', label: 'break in time series', count: 1, seriesBreak: true },
  ],
  status: 'partial',
});

const counts = testDataset({
  id: 'xx-counts',
  title: 'Counts',
  indicators: [indicator({ id: 'shops', name: 'Shops', derivedLevels: ['country'] })],
  flags: [
    { code: 'p', label: 'provisional (estimate)', count: 2 },
    { code: 'none', label: 'none mapped', count: 5, coverageGap: true },
    { code: 'x', count: 1 },
  ],
  licence: ODBL,
});

/** The details of `counts` (ADR-0044: the notes are there, not in the catalog). */
const COUNTS_NOTES = [
  'Privacy: a value from fewer than 10 people is withheld.',
  'Places are matched by name.',
];

describe('methodology', () => {
  it('lists each flag code once, coverage gaps and breaks first, with every label and dataset', () => {
    const flags = collectFlags([rates, counts]);
    expect(flags.map((f) => f.code)).toEqual(['none', 'b', 'p', 'x']);
    const p = flags.find((f) => f.code === 'p')!;
    expect(p.labels).toEqual(['provisional', 'provisional (estimate)']);
    expect(p.count).toBe(5);
    expect(p.datasets.map((d) => d.id)).toEqual(['xx-rates', 'xx-counts']);
    expect(flags[0]).toMatchObject({ coverageGap: true, seriesBreak: false });
    expect(flags[1]).toMatchObject({ coverageGap: false, seriesBreak: true });
    expect(flags.find((f) => f.code === 'x')!.labels).toEqual([]);
    expect(collectFlags([testDataset()])).toEqual([]);
  });

  it('groups indicators with a direction by dataset and leaves the others out', () => {
    expect(directedIndicators([rates, counts])).toEqual([
      {
        dataset: { id: 'xx-rates', title: 'Rates' },
        indicators: [
          { id: 'deaths', name: 'Deaths per 1,000', direction: 'lower-is-better' },
          { id: 'income', name: 'Income', direction: 'higher-is-better' },
        ],
      },
    ]);
  });

  it('lists the formulas of computed indicators by dataset', () => {
    expect(computedIndicators([counts, rates])).toEqual([
      {
        dataset: { id: 'xx-rates', title: 'Rates' },
        indicators: [
          { id: 'deaths', name: 'Deaths per 1,000', formula: 'deaths ÷ population × 1,000' },
        ],
      },
    ]);
  });

  it('counts the indicators computed from smaller areas per level, sums apart from rates', () => {
    expect(derivedLevelCounts([rates, counts], ['country', 'nuts3', 'lau'])).toEqual([
      { level: 'country', sums: 1, rates: 1 },
      { level: 'nuts3', sums: 0, rates: 1 },
    ]);
  });

  it('gathers datasets and overlays under their own licence', () => {
    const layer = testOverlay({ licence: ODBL });
    expect(ownLicences([rates, counts], [layer, testOverlay({ id: 'other' })])).toEqual([
      {
        licence: ODBL,
        datasets: [{ id: 'xx-counts', title: 'Counts' }],
        overlays: [{ id: 'xx-stations', title: 'Weather stations' }],
      },
    ]);
    expect(ownLicences([rates], [])).toEqual([]);
  });

  it('counts the datasets and overlays of every source, unused sources included', () => {
    const catalog = testCatalog();
    const unused = { ...catalog.sources[0], id: 'boundaries' };
    expect(
      sourceUses([...catalog.sources, unused], [rates, counts], [testOverlay()]).map((u) => [
        u.source.id,
        u.datasets,
        u.overlays,
      ]),
    ).toEqual([
      ['src', 2, 1],
      ['boundaries', 0, 0],
    ]);
  });

  it('quotes the notes that state suppression, matching any term without case', () => {
    const layer = testOverlay();
    const details = testDetails(testCatalog([rates, counts]), {
      'xx-counts': COUNTS_NOTES,
    });
    const withLayer = {
      ...details,
      overlays: [{ id: layer.id, sourceUrls: [], notes: ['Some values are CONFIDENTIAL.'] }],
    };
    const notes = privacyNotes([rates, counts], [layer], withLayer, [
      'withheld',
      ' confidential ',
      '',
    ]);
    expect(notes).toEqual([
      {
        item: { id: 'xx-counts', title: 'Counts' },
        kind: 'dataset',
        notes: ['Privacy: a value from fewer than 10 people is withheld.'],
      },
      {
        item: { id: 'xx-stations', title: 'Weather stations' },
        kind: 'overlay',
        notes: ['Some values are CONFIDENTIAL.'],
      },
    ]);
    expect(privacyNotes([counts], [], withLayer, [])).toEqual([]);
  });

  it('counts statuses in a fixed order and leaves absent ones out', () => {
    expect(statusCounts([rates, counts, testOverlay()])).toEqual([
      { status: 'published', count: 2 },
      { status: 'partial', count: 1 },
    ]);
  });
});
