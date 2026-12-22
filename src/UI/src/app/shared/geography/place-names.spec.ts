import { GeoEntity } from '../../interfaces/geography';
import { parentNameOf } from '../hover-card/parent-name';
import { TestBed } from '@angular/core/testing';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { FakeDataSource, provideFakeData } from '../../testing/fake-data-source';
import { withSameNames } from '../../testing/same-names';
import {
  joinPlaceNames,
  PlaceNames,
  repeatedNameLabels,
  withoutParent,
  withParent,
} from './place-names';

const place = (id: string, level: string, name: string, parentId?: string) =>
  ({ id, level, name, parentId }) as GeoEntity;

const PLACES = [
  place('X', 'country', 'Testland'),
  place('N', 'county', 'North', 'X'),
  place('S', 'county', 'South', 'X'),
  place('n1', 'town', 'Oak', 'N'),
  place('s1', 'town', 'Oak', 'S'),
  place('o1', 'town', 'Oak'),
  place('n2', 'town', 'Elm', 'N'),
  // The same name at another level, and a name repeated just below the country.
  place('s2', 'town', 'South', 'S'),
  place('W1', 'county', 'West', 'X'),
  place('W2', 'county', 'West', 'X'),
];
const byId = new Map(PLACES.map((p) => [p.id, p]));

describe('place names', () => {
  const labels = repeatedNameLabels(PLACES, parentNameOf({ entity: (id) => byId.get(id ?? '') }));

  it('gives a repeated name its parent and leaves a unique one alone', () => {
    expect(labels.get('n1')).toBe('Oak, North');
    expect(labels.get('s1')).toBe('Oak, South');
    expect(labels.has('n2')).toBe(false);
    expect(labels.has('S')).toBe(false);
    expect(labels.has('s2')).toBe(false);
  });

  it('keeps the bare name of a place without a parent, or whose parent is the country', () => {
    expect(labels.get('o1')).toBe('Oak');
    expect(labels.get('W1')).toBe('West');
  });

  it('takes the parent off again for a card that shows it on its own line', () => {
    expect(withoutParent(withParent('Oak', 'North'), 'North')).toBe('Oak');
    expect(withoutParent('Elm', 'North')).toBe('Elm');
    expect(withoutParent('Oak', undefined)).toBe('Oak');
  });

  it('separates names with a semicolon when one has a comma', () => {
    expect(joinPlaceNames(['Elm', 'Ash'])).toBe('Elm, Ash');
    expect(joinPlaceNames(['Oak, North', 'Elm'])).toBe('Oak, North; Elm');
  });

  it('names a known place, and nothing for an id the geography does not have', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: withSameNames(new FakeDataSource()) },
      ],
    });
    const geography = TestBed.inject(GeographyStore);
    const names = TestBed.inject(PlaceNames);
    await vi.waitFor(() => expect(geography.entities().length).toBeGreaterThan(0));
    expect(names.known('XX1')).toBe('Alba, East');
    expect(names.known('E')).toBe('East');
    expect(names.known('YY9')).toBeUndefined();
    expect(names.name('YY9')).toBe('YY9');
  });
});
