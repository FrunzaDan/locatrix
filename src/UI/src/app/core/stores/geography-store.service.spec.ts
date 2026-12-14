import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../data/data-source.service';
import { FakeDataSource, provideFakeData } from '../../testing/fake-data-source';
import { GeographyArtifact } from '../../interfaces/geography';

/** A country of one region holding two counties (linked through memberOf) and a place in each county. */
class RegionData extends FakeDataSource {
  override geography(countryCode: string): Observable<GeographyArtifact> {
    const base = { countryCode, codes: [] };
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { ...base, id: 'XX', name: 'Testland', level: 'country' },
        { ...base, id: 'XX01', name: 'Region', level: 'nuts2', parentId: 'XX' },
        { ...base, id: 'XX011', name: 'Alpha', level: 'nuts3', parentId: 'XX', memberOf: ['XX01'] },
        { ...base, id: 'XX012', name: 'Beta', level: 'nuts3', parentId: 'XX', memberOf: ['XX01'] },
        { ...base, id: 'XX_1', name: 'Town', level: 'lau', parentId: 'XX011' },
      ],
    } as unknown as GeographyArtifact);
  }
}

describe('GeographyStore memberOf', () => {
  async function store() {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new RegionData() },
      ],
    });
    const { GeographyStore } = await import('./geography-store.service');
    const geography = TestBed.inject(GeographyStore);
    await TestBed.inject(GeographyStore).resource.value();
    TestBed.tick();
    return geography;
  }

  it('lists a region its counties as children, and keeps the parent links', async () => {
    const geography = await store();

    expect(geography.children('XX01').map((e) => e.id)).toEqual(['XX011', 'XX012']);
    // A county is still a child of its country and of its region; its parent is unchanged.
    expect(geography.children('XX').map((e) => e.id)).toContain('XX011');
    expect(geography.entity('XX011')?.parentId).toBe('XX');
    expect(geography.children('XX011').map((e) => e.id)).toEqual(['XX_1']);
  });
});
