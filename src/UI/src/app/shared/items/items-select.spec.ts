import { fold } from '../../core/i18n/text';
import { ItemsArtifact } from '../../interfaces/items';
import { hasItems, itemMatches, itemParts, placeAndInside, selectItems } from './items-select';
import { fieldText, itemFields, itemTitle, safeHref } from './item-fields';

const FILE: Pick<ItemsArtifact, 'entries'> = {
  entries: [
    {
      indicator: 'museums',
      place: 'XX1A',
      period: '2025',
      items: [
        { name: 'Muzeul Etnografic', fields: { kind: 'Etnografie', address: 'Strada 1' } },
        { name: 'Colecția Memorială', ref: '7' },
      ],
    },
    { indicator: 'museums', place: 'XX1B', period: '2025', items: [{ name: 'Muzeul Tehnic' }] },
    { indicator: 'museums', place: 'XX1A', period: '2024', items: [{ name: 'Old' }] },
    { indicator: 'rooms', place: 'XX1A', period: '2025', items: [{ name: 'Hotel', weight: 30 }] },
  ],
};

describe('items select', () => {
  it('says whether a dataset lists the records of an indicator', () => {
    const items = { path: 'p', indicators: ['museums'], count: 3, parts: { museums: ['XX'] } };
    expect(hasItems({ items }, 'museums')).toBe(true);
    expect(hasItems({ items }, 'rooms')).toBe(false);
    expect(hasItems({}, 'museums')).toBe(false);
    expect(hasItems(undefined, 'museums')).toBe(false);
  });

  it('picks the records of one indicator, period and set of places, adding up their weights', () => {
    const one = selectItems(FILE, 'museums', '2025', new Set(['XX1A']));
    expect(one.items.map((i) => i.item.name)).toEqual(['Muzeul Etnografic', 'Colecția Memorială']);
    expect([one.total, one.weighted, one.places]).toEqual([2, false, 1]);

    const county = selectItems(FILE, 'museums', '2025', new Set(['XX1', 'XX1A', 'XX1B']));
    expect(county.total).toBe(3);
    expect(county.places).toBe(2);

    const rooms = selectItems(FILE, 'rooms', '2025', new Set(['XX1A']));
    expect([rooms.total, rooms.weighted]).toEqual([30, true]);
  });

  it('walks every place inside a place', () => {
    const tree: Record<string, { id: string }[]> = {
      XX: [{ id: 'XX1' }, { id: 'XX2' }],
      XX1: [{ id: 'XX1A' }, { id: 'XX1B' }],
    };
    expect([...placeAndInside('XX1', (id) => tree[id] ?? [])]).toEqual(['XX1', 'XX1A', 'XX1B']);
    expect(placeAndInside('XX', (id) => tree[id] ?? []).size).toBe(5);
  });

  it('filters records by name, field or reference, accents ignored', () => {
    const item = FILE.entries[0].items[0];
    expect(itemMatches(item, fold('etnografie'), fold)).toBe(true);
    expect(itemMatches(item, fold('strada'), fold)).toBe(true);
    expect(itemMatches(item, fold('zzz'), fold)).toBe(false);
    expect(itemMatches(FILE.entries[0].items[1], fold('memoriala'), fold)).toBe(true);
    expect(itemMatches(item, '', fold)).toBe(true);
  });
});

describe('item fields', () => {
  it('names and orders the fields, leaving out empty ones', () => {
    const fields = itemFields({
      name: 'x',
      fields: { website: 'www.muzeu.ro', address: 'Strada 1', kind: 'Artă', status: '' },
    });
    expect(fields.map((f) => [f.id, f.label])).toEqual([
      ['kind', 'Type'],
      ['address', 'Address'],
      ['website', 'Website'],
    ]);
    expect(fields[2].href).toBe('http://www.muzeu.ro/');
  });

  it('formats numbers and dates, keeps other text as published', () => {
    expect(fieldText('magnitude', '4.5')).toBe('4.5');
    expect(fieldText('depthKm', '10.25')).toBe('10.25');
    expect(fieldText('amountLei', '1234567')).toBe('1,234,567');
    expect(fieldText('amountLei', '1234567.5')).toBe('1,234,567.5');
    expect(fieldText('amountLei', 'n/a')).toBe('n/a');
    expect(fieldText('capacity', '1200')).toBe('1,200');
    expect(fieldText('capacity', '120 locuri')).toBe('120 locuri');
    expect(fieldText('length', '12.5 km')).toBe('12.5 km');
    expect(fieldText('period', '2014-2020')).toBe('2014-2020');
    expect(fieldText('kind', 'Etnografie')).toBe('Etnografie');
    expect(fieldText('date', 'about 1900')).toBe('about 1900');
    // Read in UTC: a calendar date never moves a day, a time stamp keeps its time.
    expect(fieldText('date', '2024-03-05')).toBe('5 Mar 2024');
    expect(fieldText('date', '1977-03-04T19:21:54Z')).toBe('4 Mar 1977, 19:21 UTC');
  });

  it('titles a record by its name, else by what its fields say it is', () => {
    expect(itemTitle({ name: 'Muzeul Tehnic', fields: { kind: 'Tehnică' } })).toEqual({
      text: 'Muzeul Tehnic',
      described: false,
      used: [],
    });
    expect(
      itemTitle({
        fields: { magnitude: '4.2', date: '1977-03-04T19:21:54Z', depthKm: '94' },
      }),
    ).toEqual({
      text: 'Magnitude 4.2, 4 Mar 1977, 19:21 UTC',
      described: true,
      used: ['magnitude', 'date'],
    });
    expect(itemTitle({ fields: { magnitude: '3.1' } }).text).toBe('Magnitude 3.1');
    expect(itemTitle({ name: ' ', fields: { kind: 'Farmacie', address: 'Strada 1' } })).toEqual({
      text: 'Farmacie',
      described: true,
      used: ['kind'],
    });
    expect(itemTitle({ fields: { category: '3 stele' } }).text).toBe('3 stele');
    expect(itemTitle({ fields: { date: '2024-03-05' } }).text).toBe('5 Mar 2024');
    expect(itemTitle({ ref: '7' })).toEqual({
      text: 'No name published',
      described: true,
      used: [],
    });
  });

  it('leaves out the fields a title already says', () => {
    const item = { fields: { magnitude: '4.2', date: '2024-03-05', depthKm: '94' } };
    expect(itemFields(item, itemTitle(item).used).map((f) => [f.id, f.text])).toEqual([
      ['depthKm', '94'],
    ]);
  });

  it('names every field the pipeline may send', () => {
    const all = {
      kind: 'a',
      category: 'b',
      address: 'c',
      locality: 'd',
      operator: 'e',
      denomination: 'f',
      programme: 'g',
      status: 'h',
      date: '2024-01-02',
      period: '2014-2020',
      magnitude: '4',
      depthKm: '10',
      amountLei: '100',
      capacity: '20',
      length: '3 km',
      website: 'https://a.ro',
    };
    const fields = itemFields({ fields: all });
    expect(fields).toHaveLength(16);
    expect(fields.every((f) => f.label.trim().length > 0)).toBe(true);
    expect(new Set(fields.map((f) => f.label)).size).toBe(16);
  });

  it('links only http and https addresses', () => {
    expect(safeHref('https://a.ro/x')).toBe('https://a.ro/x');
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref('mailto:a@b.ro')).toBeNull();
    expect(safeHref('')).toBeNull();
  });
});

describe('item parts', () => {
  it('picks a town’s county part, a county’s own part and every part inside a country', () => {
    const published = ['RO126', 'RO121', 'RO'];
    expect(itemParts(published, 'RO126', new Set(['RO_143735']))).toEqual(['RO126']);
    expect(itemParts(published, 'RO12', new Set(['RO126', 'RO_143735']))).toEqual(['RO126']);
    expect(itemParts(published, undefined, new Set(['RO', 'RO126', 'RO121']))).toEqual([
      'RO126',
      'RO121',
      'RO',
    ]);
    expect(itemParts(published, 'RO125', new Set(['RO_1']))).toEqual([]);
  });
});
