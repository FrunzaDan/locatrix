import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, of } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { Catalog } from '../../../interfaces/catalog';
import { GeoEntity, GeographyArtifact } from '../../../interfaces/geography';
import { ObservationRow, ObservationsArtifact } from '../../../interfaces/observations';
import {
  FakeDataSource,
  TEST_CONFIG,
  testCatalog,
  testDataset,
} from '../../../testing/fake-data-source';
import { GroupRow } from './groups-grouping';
import { MatchView } from './groups-match-view';
import { GroupsPanelComponent } from './groups-panel.component';

/** 40 counties, five in each of eight regions; as published, a county's parent is the country (`memberOf` its region). */
const REGIONS = Array.from({ length: 8 }, (_, i) => `XX${i + 1}`);
const COUNTIES = REGIONS.flatMap((region) =>
  [1, 2, 3, 4, 5].map((n) => ({ region, id: region + n })),
);

const indicator = {
  unit: 'persons',
  aggregation: 'sum' as const,
  decimals: 0,
  derivedLevels: [],
};

function catalog(): Catalog {
  const base = testCatalog([
    testDataset({
      periods: ['2024'],
      indicators: [
        { ...indicator, id: 'population', name: 'Population', concept: 'population.domicile' },
      ],
    }),
    testDataset({
      id: 'xx-kind',
      geoLevels: ['nuts3'],
      periods: ['2024'],
      indicators: [
        {
          ...indicator,
          id: 'kind',
          name: 'Kind of county',
          unit: 'kind',
          aggregation: 'none',
          categories: [
            { code: 1, label: 'Coast' },
            { code: 2, label: 'Inland' },
          ],
        },
      ],
    }),
  ]);
  const [country] = base.countries;
  const [top, ...rest] = country.levels;
  return {
    ...base,
    countries: [
      { ...country, levels: [top, { id: 'nuts2', name: 'Region', hasBoundaries: true }, ...rest] },
    ],
  };
}

class Regions extends FakeDataSource {
  constructor() {
    super(catalog());
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    const entities: GeoEntity[] = [
      { id: 'XX', countryCode, name: 'Testland', level: 'country' },
      ...REGIONS.map((id) => ({
        id,
        countryCode,
        name: `Region ${id}`,
        level: 'nuts2' as const,
        parentId: 'XX',
      })),
      ...COUNTIES.map(({ id, region }) => ({
        id,
        countryCode,
        name: `County ${id}`,
        level: 'nuts3' as const,
        parentId: 'XX',
        memberOf: [region],
      })),
    ];
    return of({ countryCode, edition: 'test', source: 'test', entities });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const kind = datasetId === 'xx-kind';
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: COUNTIES.map(({ id }, i): ObservationRow =>
        kind ? ['kind', id, '2024', 1 + (i % 2)] : ['population', id, '2024', 1000 + i],
      ),
    });
  }
}

async function open(by: string, match?: string) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: new Regions() },
      provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
    ],
  });
  const fixture = TestBed.createComponent(GroupsPanelComponent);
  fixture.componentRef.setInput('gind', 'xx-population/population');
  fixture.componentRef.setInput('glevel', 'nuts3');
  fixture.componentRef.setInput('gby', by);
  fixture.componentRef.setInput('gmatch', match);
  for (let i = 0; i < 4; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  return fixture.componentInstance as unknown as {
    rows: () => readonly GroupRow[];
    match: () => MatchView | null;
    notes: () => readonly string[];
  };
}

describe('GroupsPanelComponent at a level whose region is in memberOf', () => {
  beforeAll(() =>
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    ),
  );
  afterAll(() => vi.unstubAllGlobals());

  it('groups the counties by their region', async () => {
    const rows = (await open('region')).rows();
    expect(rows.map((r) => r.stats.n)).toEqual(REGIONS.map(() => 5));
    expect(rows.map((r) => r.label).sort()).toEqual(REGIONS.map((id) => `Region ${id}`));
  });

  it('still compares similar counties across the country: a region holds too few of one size', async () => {
    const panel = await open('xx-kind/kind', '1');
    expect(panel.match()?.result.byParent).toBe(false);
    expect(panel.match()?.result.without).toBe(0);
    expect(panel.notes().join(' ')).toContain('no larger place with enough places');
  });
});
