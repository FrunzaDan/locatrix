import { Catalog } from '../../interfaces/catalog';
import {
  contract3Catalog,
  testCatalog,
  testDataset,
  testDetails,
  testOverlay,
} from '../../testing/fake-data-source';
import {
  localiseCatalog,
  localisedUnitForms,
  localiseDetails,
  TextTable,
  untranslatedUnit,
} from './catalog-text';

/** A catalog as the pipeline publishes it for a two-language app (English texts; the Romanian table in `RO`). */
function bilingualCatalog(): Catalog {
  const dataset = testDataset({
    flags: [{ code: 'p', label: 'provisional', count: 2 }],
    indicators: [
      testDataset().indicators[0],
      {
        id: 'income',
        name: 'Income',
        unit: 'EUR per inhabitant',
        aggregation: 'none',
        decimals: 0,
        derivedLevels: [],
        formula: 'income ÷ population',
      },
      {
        id: 'share',
        name: 'Share',
        unit: 'percent',
        aggregation: 'none',
        decimals: 1,
        derivedLevels: [],
      },
    ],
  });
  return {
    ...testCatalog([dataset]),
    overlays: [
      testOverlay({
        properties: [
          {
            id: 'meanTemp',
            name: 'Mean temperature',
            kind: 'number',
            unit: '°C',
            bands: [
              { upTo: 10, rating: 'good', label: 'Cool' },
              { rating: 'poor', label: 'Hot' },
            ],
          },
        ],
      }),
    ],
  };
}

/** The Romanian texts of `catalog-texts/ro.json` and `ro.details.json` together (ADR-0044). */
const RO: TextTable = {
  Testland: 'Testlanda',
  Region: 'Regiune',
  Regions: 'Regiuni',
  Population: 'Populație',
  'Fastest population growth': 'Cea mai rapidă creștere a populației',
  Environment: 'Mediu',
  'Test statistics': 'Statistici de test',
  'Source: Test office': 'Sursa: Oficiul de test',
  'Population by region': 'Populația pe regiuni',
  provisional: 'provizoriu',
  'EUR per inhabitant': 'EUR pe locuitor',
  'income ÷ population': 'venit ÷ populație',
  percent: 'procent',
  'Weather stations': 'Stații meteorologice',
  'Computed by the test from daily values.': 'Calculat de test din valorile zilnice.',
  'Residents on 1 January.': 'Rezidenți la 1 ianuarie.',
  'Mean temperature': 'Temperatura medie',
  Hot: 'Cald',
  Synoptic: 'Sinoptică',
};

describe('localiseCatalog (ADR-0029)', () => {
  it('replaces every shown text by its translation and keeps the English of the others', () => {
    const ro = localiseCatalog(bilingualCatalog(), RO);
    const country = ro.countries[0];
    expect(country.name).toBe('Testlanda');
    expect(country.levels[1]).toEqual(
      expect.objectContaining({ id: 'nuts3', name: 'Regiune', plural: 'Regiuni' }),
    );
    // A catalog of contract 3 carries its headline indicators (ADR-0065): translated like the rest.
    const v3 = localiseCatalog(contract3Catalog(bilingualCatalog()), RO).countries[0];
    expect(v3.featured?.kpis[0].label).toBe('Populație');
    expect(country.featured).toBeUndefined();
    expect(v3.featured?.rankings.map((r) => r.title)).toEqual([
      'Highest income',
      'Cea mai rapidă creștere a populației',
    ]);
    expect(ro.categories).toEqual([{ id: 'environment', name: 'Mediu' }]);
    expect(ro.sources[0].name).toBe('Statistici de test');
    expect(ro.sources[0].attribution).toBe('Sursa: Oficiul de test');
    expect(ro.sources[0].publisher).toBe('Test office');

    const dataset = ro.datasets[0];
    expect(dataset.title).toBe('Populația pe regiuni');
    expect(dataset.flags?.[0].label).toBe('provizoriu');
    expect(dataset.indicators.map((i) => i.name)).toEqual(['Populație', 'Income', 'Share']);
    expect(dataset.indicators[1].formula).toBe('venit ÷ populație');

    const overlay = ro.overlays?.[0];
    expect(overlay?.title).toBe('Stații meteorologice');
    expect(overlay?.properties[0].name).toBe('Temperatura medie');
    expect(overlay?.properties[0].bands?.map((b) => b.label)).toEqual(['Cool', 'Cald']);
    expect(overlay?.style.categories?.map((c) => c.label)).toEqual(['Sinoptică', 'Climate']);
  });

  it('translates units except the codes the app words itself', () => {
    const units = localiseCatalog(bilingualCatalog(), RO).datasets[0].indicators.map((i) => i.unit);
    expect(units).toEqual(['persons', 'EUR pe locuitor', 'percent']);
  });

  it('keeps the published unit of a translated one for the checks on its words', () => {
    const indicators = localiseCatalog(bilingualCatalog(), RO).datasets[0].indicators;
    expect(indicators.map(untranslatedUnit)).toEqual(['persons', 'EUR per inhabitant', 'percent']);
    // Only a translated unit carries it: an untranslated or app-worded one is its own.
    expect(indicators.map((i) => 'sourceUnit' in i)).toEqual([false, true, false]);
    const en = localiseCatalog(bilingualCatalog(), undefined).datasets[0].indicators;
    expect(en.map(untranslatedUnit)).toEqual(en.map((i) => i.unit));
  });

  it("translates a cited target's label and act and keeps its value, URL and year (ADR-0057)", () => {
    const source = bilingualCatalog();
    const share = source.datasets[0].indicators[2];
    const reference = {
      value: 9,
      label: 'EU-wide 2030 target',
      citation: 'COM(2021) 102',
      url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:52021DC0102',
      inForceFrom: 2030,
    };
    const catalog: Catalog = {
      ...source,
      datasets: [
        {
          ...source.datasets[0],
          indicators: [
            ...source.datasets[0].indicators.slice(0, 2),
            { ...share, direction: 'lower-is-better', reference },
          ],
        },
        ...source.datasets.slice(1),
      ],
    };
    const ro = localiseCatalog(catalog, {
      'EU-wide 2030 target': 'ținta la nivelul UE pentru 2030',
    });
    expect(ro.datasets[0].indicators[2].reference).toEqual({
      ...reference,
      label: 'ținta la nivelul UE pentru 2030',
    });
  });

  it("translates a categorical indicator's value labels and a band's label, keeping codes, colours and bounds", () => {
    const source = bilingualCatalog();
    const share = source.datasets[0].indicators[2];
    const band = { low: 'low', high: 'high', label: '10th–90th percentile of the models' };
    const categories = [
      { code: 1, label: 'same party as at the previous election', color: '#123456' },
      { code: 2, label: 'PSD' },
    ];
    const catalog: Catalog = {
      ...source,
      datasets: [
        {
          ...source.datasets[0],
          indicators: [
            ...source.datasets[0].indicators.slice(0, 2),
            { ...share, categories, band },
          ],
        },
        ...source.datasets.slice(1),
      ],
    };
    const ro = localiseCatalog(catalog, {
      '10th–90th percentile of the models': 'percentilele 10–90 ale modelelor',
      'same party as at the previous election': 'același partid ca la scrutinul anterior',
    }).datasets[0].indicators[2];
    expect(ro.categories).toEqual([
      { code: 1, label: 'același partid ca la scrutinul anterior', color: '#123456' },
      { code: 2, label: 'PSD' },
    ]);
    expect(ro.band).toEqual({ ...band, label: 'percentilele 10–90 ale modelelor' });
  });

  it('keeps ids, codes, paths and the per-language count forms', () => {
    const source = bilingualCatalog();
    const ro = localiseCatalog(source, RO);
    expect(ro.datasets[0].id).toBe(source.datasets[0].id);
    expect(ro.datasets[0].observationsPath).toBe(source.datasets[0].observationsPath);
    expect(ro.countries[0].levels[1].counts).toEqual(source.countries[0].levels[1].counts);
    expect(ro.overlays?.[0].style.categories?.[0].value).toBe('synoptic');
  });

  it('returns the catalog as published without a table (English)', () => {
    const catalog = bilingualCatalog();
    const en = localiseCatalog(catalog, undefined);
    expect(en).toBe(catalog);
    expect(en.countries[0].name).toBe('Testland');
    expect(en.datasets[0].indicators[1].unit).toBe('EUR per inhabitant');
  });

  it('leaves a catalog without translations as it is', () => {
    const catalog = testCatalog();
    expect(localiseCatalog(catalog, {})).toEqual(catalog);
  });

  it("gives the language's unit forms keyed by the unit as shown, never the English ones", () => {
    const catalog: Catalog = {
      ...bilingualCatalog(),
      unitForms: { 'EUR per inhabitant': { one: 'EUR per inhabitant (one)' } },
    };
    const roForms = {
      'EUR per inhabitant': { one: 'EUR pe locuitor (unu)', few: 'EUR pe locuitor' },
    };
    const ro = localiseCatalog(catalog, RO, roForms);
    expect(ro.datasets[0].indicators[1].unit).toBe('EUR pe locuitor');
    expect(ro.unitForms).toEqual({ 'EUR pe locuitor': roForms['EUR per inhabitant'] });
    expect(localiseCatalog(catalog, RO).unitForms).toBeUndefined();
    expect(localiseCatalog(catalog, undefined).unitForms).toBe(catalog.unitForms);
  });
});

describe('localisedUnitForms', () => {
  it('keys the forms by the translated unit, an untranslated or app-worded unit by itself, the first of a shared text', () => {
    const forms = {
      stations: { one: 'stație', few: 'stații', other: 'de stații' },
      stops: { one: 'stație (stop)', few: 'stații', other: 'de stații' },
      lei: { one: 'leu', few: 'lei', other: 'de lei' },
    };
    const table: TextTable = { stations: 'stații', stops: 'stații' };
    expect(localisedUnitForms(forms, table)).toEqual({ stații: forms.stations, lei: forms.lei });
    expect(localisedUnitForms(undefined, table)).toBeUndefined();
  });
});

describe('localiseDetails (ADR-0044)', () => {
  it('translates the notes and keeps ids and source URLs', () => {
    const details = testDetails(bilingualCatalog());
    const ro = localiseDetails(details, RO);
    expect(ro.overlays[0].notes).toEqual(['Calculat de test din valorile zilnice.']);
    expect(ro.overlays[0].id).toBe(details.overlays[0].id);
    expect(ro.datasets[0].sourceUrls).toEqual(details.datasets[0].sourceUrls);
  });

  it("translates the indicators' descriptions and keeps an untranslated one in English", () => {
    const details = testDetails(
      bilingualCatalog(),
      {},
      {},
      {
        'xx-population/population': 'Residents on 1 January.',
        'xx-population/income': 'Mean income.',
      },
    );
    const ro = localiseDetails(details, RO);
    expect(ro.datasets[0].indicators).toEqual([
      { id: 'population', description: 'Rezidenți la 1 ianuarie.' },
      { id: 'income', description: 'Mean income.' },
      { id: 'share', description: '' },
    ]);
    expect(ro.overlays[0].indicators).toBeUndefined();
  });

  it('returns the details as published without a table (English)', () => {
    const details = testDetails(bilingualCatalog());
    expect(localiseDetails(details, undefined)).toBe(details);
  });
});
