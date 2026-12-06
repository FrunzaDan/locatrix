import { Licence, SourceInfo } from '../../interfaces/catalog';
import { testDataset, testOverlay } from '../../testing/fake-data-source';
import {
  attributionText,
  boundaryCredit,
  creditLines,
  credits,
  dataDisclaimer,
  datasetCredit,
  downloadCredits,
  fileCredits,
  jsonCredits,
  overlayCredit,
} from '../../core/data/download-credits';
import { toCsv } from './export';

const ccBy: Licence = {
  id: 'cc-by-4.0',
  name: 'CC BY 4.0',
  url: 'https://creativecommons.org/licenses/by/4.0/',
  commercialUse: 'allowed',
};
const odbl: Licence = {
  id: 'ODbL-1.0',
  name: 'Open Database License 1.0',
  url: 'https://opendatacommons.org/licenses/odbl/1-0/',
  commercialUse: 'allowed',
};
const office: SourceInfo = {
  id: 'office',
  name: 'Test statistics',
  publisher: 'Test office',
  url: 'https://example.org',
  licence: ccBy,
  attribution: 'Source: Test office, yearly tables',
};
const osm: SourceInfo = {
  id: 'osm',
  name: 'OpenStreetMap',
  publisher: 'OpenStreetMap contributors',
  url: 'https://www.openstreetmap.org/copyright',
  licence: odbl,
  attribution: '© OpenStreetMap contributors',
};
const mapping: SourceInfo = {
  ...office,
  id: 'mapping',
  name: 'Test mapping agency',
  attribution: 'Boundaries: Test mapping agency',
};
const levelNames: Record<string, string> = { nuts3: 'Region', country: 'Country' };
const levelName = (l: string) => levelNames[l] ?? l;

/** Pharmacies (OpenStreetMap, under ODbL) per 10,000 inhabitants (official statistics): a ratio inherits the ODbL. */
const pharmacies = testDataset({
  id: 'xx-pharmacies-per-10k',
  title: 'Pharmacies per inhabitant',
  sourceIds: ['osm', 'office'],
  licence: odbl,
  indicators: [
    {
      ...testDataset().indicators[0],
      id: 'pharmacies_per_10000',
      name: 'Pharmacies per 10,000 inhabitants',
      formula: 'pharmacies ÷ population × 10,000',
    },
  ],
});
/** Population, summed by Locatrix from municipalities for regions and the country. */
const population = testDataset({
  indicators: [{ ...testDataset().indicators[0], derivedLevels: ['nuts3', 'country'] }],
});

describe('download credits', () => {
  it('names each source, its attribution and licence, the dataset’s own licence and computed values', () => {
    const c = credits(
      [datasetCredit(pharmacies, [osm, office], { appName: 'TestApp', levelName })],
      'TestApp',
    );
    expect(creditLines(c)).toEqual([
      'Dataset “Pharmacies per inhabitant” (xx-pharmacies-per-10k); licence of this data: Open Database License 1.0 ' +
        '(https://opendatacommons.org/licenses/odbl/1-0/); keep it and the attributions below with any copy; ' +
        'sources: OpenStreetMap; Test statistics.',
      'Source “OpenStreetMap” (OpenStreetMap contributors, https://www.openstreetmap.org/copyright); attribution: ' +
        '“© OpenStreetMap contributors”; licence: Open Database License 1.0 (https://opendatacommons.org/licenses/odbl/1-0/).',
      'Source “Test statistics” (Test office, https://example.org); attribution: “Source: Test office, yearly ' +
        'tables”; licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).',
      'Computed: Pharmacies per 10,000 inhabitants: computed by TestApp: pharmacies ÷ population × 10,000.',
      dataDisclaimer('TestApp'),
    ]);
  });

  it('writes one note row per modelled indicator in the file, none for observed ones (ADR-0041)', () => {
    const base = testDataset().indicators[0];
    const climate = testDataset({
      id: 'xx-climate',
      indicators: [
        { ...base, id: 'heat_rcp45', name: 'Hot days', kind: 'modelled', scenario: 'RCP4.5' },
        { ...base, id: 'heat_rcp85', name: 'Hot days', kind: 'modelled', scenario: 'RCP8.5' },
        { ...base, id: 'heat_observed', name: 'Hot days observed' },
      ],
    });
    const part = datasetCredit(climate, [office], {
      appName: 'TestApp',
      indicatorIds: ['heat_rcp45', 'heat_observed'],
    });
    expect(part.modelled).toEqual([
      'Hot days: Modelled (RCP4.5), values from a model, not measurements',
    ]);
    const lines = creditLines(credits([part], 'TestApp'));
    expect(lines.at(-2)).toBe(
      'Hot days: Modelled (RCP4.5), values from a model, not measurements.',
    );
    expect(datasetCredit(population, [office], { appName: 'TestApp' }).modelled).toBeUndefined();
  });

  it('says each source’s licence applies when the dataset has none of its own', () => {
    const lines = creditLines(
      credits([datasetCredit(population, [office], { appName: 'TestApp' })], 'TestApp'),
    );
    expect(lines[0]).toContain('licence: each source’s licence below applies');
  });

  it('notes sums computed by the app only at the levels in the file, by their catalog names', () => {
    const at = (levels?: readonly ('nuts3' | 'country' | 'lau')[]) =>
      datasetCredit(population, [office], { appName: 'TestApp', levels, levelName }).computed;
    expect(at()).toEqual([
      'Population: Region, Country values computed by TestApp as sums of smaller areas',
    ]);
    expect(at(['nuts3'])).toEqual([
      'Population: Region values computed by TestApp as sums of smaller areas',
    ]);
    expect(at(['lau'])).toEqual([]);
    expect(
      datasetCredit(population, [office], { appName: 'TestApp', indicatorIds: ['other'] }).computed,
    ).toEqual([]);
  });

  it('lists a dataset named twice once, with the notes of both indicators, and each source once', () => {
    const two = testDataset({
      indicators: [
        { ...testDataset().indicators[0], id: 'a', name: 'A', formula: 'x ÷ y' },
        { ...testDataset().indicators[0], id: 'b', name: 'B', formula: 'y ÷ z' },
      ],
    });
    const c = credits(
      [
        datasetCredit(two, [office], { appName: 'TestApp', indicatorIds: ['a'] }),
        datasetCredit(two, [office], { appName: 'TestApp', indicatorIds: ['b'] }),
        null,
      ],
      'TestApp',
    );
    expect(c.parts).toHaveLength(1);
    expect(c.parts[0].computed).toEqual([
      'A: computed by TestApp: x ÷ y',
      'B: computed by TestApp: y ÷ z',
    ]);
    expect(creditLines(c).filter((l) => l.startsWith('Source '))).toHaveLength(1);
  });

  it('credits the boundaries of a level when the catalog names their source', () => {
    expect(boundaryCredit('nuts3', 'Region', mapping)).toEqual({
      kind: 'boundaries',
      id: 'nuts3',
      title: 'Region boundaries',
      sources: [mapping],
      computed: [],
    });
    expect(boundaryCredit('nuts3', 'Region', undefined)).toBeNull();
  });

  it('gives JSON and GeoJSON downloads top-level attribution, licence, sources, contents and disclaimer', () => {
    const c = credits(
      [
        datasetCredit(pharmacies, [osm, office], { appName: 'TestApp' }),
        boundaryCredit('nuts3', 'Region', mapping),
      ],
      'TestApp',
    );
    const json = jsonCredits(c);
    expect(json.attribution).toBe(
      '© OpenStreetMap contributors · Source: Test office, yearly tables · Boundaries: Test mapping agency',
    );
    expect(json.licence).toEqual({ id: odbl.id, name: odbl.name, url: odbl.url });
    expect(json.sources.map((s) => s.id)).toEqual(['osm', 'office', 'mapping']);
    expect(json.sources[0].licence).toEqual({ ...odbl });
    expect(json.contents).toEqual([
      {
        type: 'dataset',
        id: 'xx-pharmacies-per-10k',
        title: 'Pharmacies per inhabitant',
        licence: { id: odbl.id, name: odbl.name, url: odbl.url },
        sources: ['osm', 'office'],
        computed: [
          'Pharmacies per 10,000 inhabitants: computed by TestApp: pharmacies ÷ population × 10,000',
        ],
      },
      { type: 'boundaries', id: 'nuts3', title: 'Region boundaries', sources: ['mapping'] },
    ]);
    expect(json.disclaimer).toBe(dataDisclaimer('TestApp'));
  });

  it('names no file-wide licence when no part has its own', () => {
    const json = jsonCredits(credits([overlayCredit(testOverlay(), [office])], 'TestApp'));
    expect(json.licence).toBeUndefined();
    expect(json.contents[0]).toEqual({
      type: 'overlay',
      id: 'xx-stations',
      title: 'Weather stations',
      sources: ['office'],
    });
    expect(
      attributionText(credits([overlayCredit(testOverlay(), [office, office])], 'TestApp')),
    ).toBe('Source: Test office, yearly tables');
  });

  it('writes the credits after the table as “#” rows that keep the header on line 1', () => {
    const c = credits(
      [datasetCredit(pharmacies, [osm, office], { appName: 'TestApp' })],
      'TestApp',
    );
    const csv = toCsv(['geo_id', 'value'], [['XX1', 1.5]], creditLines(c));
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('geo_id,value');
    expect(lines[1]).toBe('XX1,1.5');
    // The marker cell is never quoted, so the line starts with "#" (pandas comment='#', R comment.char='#').
    expect(lines.slice(2).every((l) => l.startsWith('#,'))).toBe(true);
    expect(lines[2]).toBe(
      '#,"Dataset “Pharmacies per inhabitant” (xx-pharmacies-per-10k); licence of this data: Open Database ' +
        'License 1.0 (https://opendatacommons.org/licenses/odbl/1-0/); keep it and the attributions below with any ' +
        'copy; sources: OpenStreetMap; Test statistics."',
    );
    expect(lines.at(-1)).toBe(`#,"${dataDisclaimer('TestApp')}"`);
  });
});

describe('credits in published files (ADR-0025, 2026-12-04 amendment)', () => {
  afterEach(() => {
    $localize.locale = undefined;
  });

  const own = credits(
    [datasetCredit(pharmacies, [osm, office], { appName: 'TestApp', levelName })],
    'TestApp',
  );
  /** What the pipeline writes into the dataset's observations file (English). */
  const published = { ...jsonCredits(own), disclaimer: 'As published by the pipeline.' };

  it('reads the credit members of a published file, and none from an older file', () => {
    const file = { datasetId: pharmacies.id, version: 'v', ...published, columns: [], rows: [] };
    expect(fileCredits(file)).toEqual(published);
    expect(fileCredits({ licence: odbl })).toBeNull();
    expect(fileCredits({ ...published, sources: undefined })).toBeNull();
  });

  it('reuses the file’s credits in a JSON download in English instead of building them again', () => {
    expect(downloadCredits(published, own)).toEqual(published);
    expect(downloadCredits(published, own).disclaimer).toBe('As published by the pipeline.');
  });

  it('writes the app’s own credits for an older file, another artifact or another language', () => {
    expect(downloadCredits({ licence: odbl }, own)).toEqual(jsonCredits(own));
    const other = credits([overlayCredit(testOverlay(), [office])], 'TestApp');
    expect(downloadCredits(published, other)).toEqual(jsonCredits(other));
    $localize.locale = 'ro';
    expect(downloadCredits(published, own)).toEqual(jsonCredits(own));
  });
});

describe('data disclaimer', () => {
  it('says the app is not affiliated, data are as is, and computed values are marked', () => {
    expect(dataDisclaimer('TestApp')).toBe(
      'TestApp is not affiliated with or endorsed by the data publishers. Data are provided as is by their ' +
        'publishers, without warranty; values computed by TestApp are marked as such.',
    );
  });
});
