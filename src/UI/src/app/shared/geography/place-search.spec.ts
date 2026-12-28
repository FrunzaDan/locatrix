import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { GeoEntity } from '../../interfaces/geography';
import { FakeDataSource, TEST_CONFIG, testCatalog } from '../../testing/fake-data-source';
import { search } from '../indicators/search';
import { levelWords, PlaceSearch, withoutKind } from './place-search';

describe('withoutKind', () => {
  it('leaves the kind out of a name that starts with it, and nothing else', () => {
    expect(withoutKind({ name: 'Municipiul Sibiu', kind: 'municipiu' })).toBe('Sibiu');
    expect(withoutKind({ name: 'Oraș Brad', kind: 'oraș' })).toBe('Brad');
    expect(withoutKind({ name: 'Municipiul  Lupeni', kind: 'municipiu' })).toBe('Lupeni');
    expect(withoutKind({ name: 'Orașu Nou', kind: 'comună' })).toBe('Orașu Nou');
    expect(withoutKind({ name: 'Cluj' })).toBe('Cluj');
  });
});

describe('levelWords', () => {
  it('gives the words of a level in every language the catalog counts it in', () => {
    const counts = { en: { one: '{n} county' }, ro: { one: '{n} regiune de dezvoltare' } };
    expect(levelWords({ name: 'County (NUTS 3)', counts })).toEqual([
      'County',
      'NUTS',
      'county',
      'regiune',
      'dezvoltare',
    ]);
  });
});

describe('PlaceSearch', () => {
  const place = (id: string, name: string, rest: Partial<GeoEntity> = {}): GeoEntity => ({
    id,
    countryCode: 'XX',
    level: 'lau',
    parentId: 'XX1',
    kind: 'comună',
    urban: false,
    name,
    ...rest,
  });
  const town = { kind: 'municipiu', urban: true } as const;

  async function find(places: readonly GeoEntity[]) {
    const catalog = testCatalog();
    const country = catalog.countries[0];
    const counts = { ro: { one: '{n} județ' }, en: { one: '{n} county' } };
    const source = new FakeDataSource({
      ...catalog,
      countries: [
        {
          ...country,
          levels: [
            { id: 'country', name: 'Country', hasBoundaries: false },
            { id: 'nuts3', name: 'County', hasBoundaries: true, counts },
            { id: 'lau', name: 'Municipality', hasBoundaries: true },
          ],
        },
      ],
    });
    source.geography = () =>
      of({
        countryCode: 'XX',
        edition: 'test',
        source: 'test',
        entities: [
          { id: 'XX', countryCode: 'XX', level: 'country', name: 'Romania' },
          { id: 'XX1', countryCode: 'XX', level: 'nuts3', name: 'Neamț', parentId: 'XX' },
          ...places,
        ],
      });
    TestBed.configureTestingModule({
      providers: [
        { provide: LocatrixDataSource, useValue: source },
        {
          provide: APP_CONFIG,
          useValue: { ...TEST_CONFIG, placeAliases: { XX_9: ['Bucharest'] } },
        },
      ],
    });
    const geography = TestBed.inject(GeographyStore);
    const placeSearch = TestBed.inject(PlaceSearch);
    await vi.waitFor(() => {
      TestBed.tick();
      expect(geography.ready()).toBe(true);
    });
    const entries = geography.entities().map((e) => placeSearch.entry(e, e.name));
    return (query: string, limit = 6) => search(entries, query, limit).items;
  }

  it('finds a town by its bare name before the places whose names only begin with it', async () => {
    const communes = ['Romanu', 'Români', 'Românași', 'Românești', 'Romana', 'Romanii'];
    const found = await find([
      ...communes.map((name, i) => place(`XX_${i}`, name)),
      place('XX_20', 'Municipiul Roman', town),
    ]);
    expect(found('Roman')[0]).toBe('Municipiul Roman');
    // The county of a town does not come before it for lying in Romania.
    expect(found('roman neamt', 20)).not.toContain('Neamț');
  });

  it('puts a town before the communes of the same name', async () => {
    const found = await find([
      place('XX_1', 'Costești'),
      place('XX_2', 'Oraș Costești', { kind: 'oraș', urban: true }),
    ]);
    expect(found('costesti')).toEqual(['Oraș Costești', 'Costești']);
  });

  it('finds a place with its kind beside the name, in either language, and by an added name', async () => {
    const found = await find([
      place('XX_1', 'Florești'),
      place('XX_2', 'Oraș Voluntari', { kind: 'oraș', urban: true }),
      place('XX_9', 'Municipiul București', town),
    ]);
    expect(found('județul Neamț')).toEqual(['Neamț']);
    expect(found('Neamt county')).toEqual(['Neamț']);
    expect(found('comuna Florești')).toEqual(['Florești']);
    expect(found('orașul Voluntari')).toEqual(['Oraș Voluntari']);
    expect(found('municipiul bucuresti')).toEqual(['Municipiul București']);
    expect(found('Bucharest')).toEqual(['Municipiul București']);
  });
});
