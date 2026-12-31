import { HttpErrorResponse } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { Catalog, DatasetInfo, IndicatorDefinition } from '../interfaces/catalog';
import { GeoLevel, GeographyArtifact } from '../interfaces/geography';
import { LinksArtifact } from '../interfaces/links';
import { ObservationsArtifact } from '../interfaces/observations';
import { StandoutsArtifact } from '../interfaces/standouts';
import { FakeDataSource, testCatalog, testDataset } from './fake-data-source';
import { placeCatalog } from './place-fixture';

/**
 * Stand-outs test data (ADR-0087) of the fictional country "XX": 32 regions (North XX1, South XX2, then Region 3 …
 * Region 32), so a fit has the 30 places it needs; the level's controls (size: density, wealth: income) in a links
 * file, with the age the links hold too and the stand-outs do not (the pack's `StandoutControlIds`); indicators of every kind a picker must refuse (sensitive, categorical, modelled); a published stand-outs file
 * for the place page.
 */

export const STANDOUT_REGIONS = 32;

/** One indicator in its own test dataset `xx-<id>`. */
function dataset(
  id: string,
  title: string,
  indicator: Partial<IndicatorDefinition>,
  periods: readonly string[] = ['2024'],
): DatasetInfo {
  return testDataset({
    id: `xx-${id}`,
    title,
    category: 'economy',
    periods: [...periods],
    geoLevels: ['country', 'nuts3'],
    entityCount: STANDOUT_REGIONS,
    observationCount: STANDOUT_REGIONS * periods.length,
    observationsPath: `datasets/xx-${id}/observations.json`,
    indicators: [
      {
        id,
        name: title,
        unit: 'units',
        aggregation: 'none',
        decimals: 1,
        derivedLevels: [],
        ...indicator,
      },
    ],
  });
}

/** The size control's dataset also holds the area: the same dataset as a control, never offered. */
const DENSITY: DatasetInfo = (() => {
  const d = dataset('density', 'Population density', { unit: 'inhabitants/km²' });
  return {
    ...d,
    indicators: [
      ...d.indicators,
      { ...d.indicators[0], id: 'area', name: 'Area', unit: 'km²', aggregation: 'sum' as const },
    ],
  };
})();

export const STANDOUT_DATASETS: readonly DatasetInfo[] = [
  DENSITY,
  dataset('income', 'Income per person', { unit: 'EUR', direction: 'higher-is-better' }),
  dataset('doctors', 'Doctors per 1,000', { direction: 'higher-is-better' }, ['2023', '2024']),
  dataset('schools', 'Schools per 1,000', {}),
  dataset('ageing', 'Ageing index', {}),
  dataset('crime', 'Recorded offences', { sensitivity: 'justice' }),
  dataset('party', 'Mayor’s party', {
    sensitivity: 'civic',
    categories: [{ code: 1, label: 'Blue' }],
  }),
  dataset('heat', 'Hot days', { kind: 'modelled', scenario: 'RCP4.5' }),
  // Two places in three have no station: most places share one value (never fitted).
  dataset('stations', 'Rail stations per 1,000', {}),
];

export function standoutsCatalog(): Catalog {
  return testCatalog([...STANDOUT_DATASETS]);
}

const side = (id: string, period = '2024') => ({
  datasetId: `xx-${id}`,
  indicatorId: id,
  period,
});

/** The controls the build fits the stand-outs on, as the stand-outs file publishes them. */
export const STANDOUT_CONTROLS = [
  { id: 'size', indicator: side('density') },
  { id: 'wealth', indicator: side('income') },
] as const;

export const TEST_STANDOUT_LINKS: LinksArtifact = {
  schemaVersion: 5,
  generatedAt: '2026-01-01T00:00:00Z',
  levels: [
    {
      countryCode: 'XX',
      level: 'nuts3',
      indicatorsTested: 2,
      pairsTested: 1,
      pairsStrong: 0,
      // One more than the stand-outs hold equal.
      controls: [...STANDOUT_CONTROLS, { id: 'age', indicator: side('ageing') }],
      links: [],
    },
  ],
};

/** The regions' ids, XX1 … XX32. */
export const STANDOUT_IDS = Array.from({ length: STANDOUT_REGIONS }, (_, i) => `XX${i + 1}`);

function regionName(i: number): string {
  return i === 1 ? 'North' : i === 2 ? 'South' : `Region ${i}`;
}

/** Each region's values by indicator (i = 1 … 32); North (XX1) has far more doctors than its size and wealth predict. */
function valueOf(indicator: string, i: number, period: string): number | null {
  switch (indicator) {
    case 'density':
      return i * 10;
    case 'income':
      return ((i * 7) % STANDOUT_REGIONS) + 100;
    case 'doctors':
      return i === 1 ? 90 : i + ((i * 5) % 7) + (period === '2023' ? -1 : 0);
    case 'ageing':
      return ((i * 11) % STANDOUT_REGIONS) + 50;
    case 'schools':
      return i === 2 ? 0.5 : STANDOUT_REGIONS - i + (i % 3) + 1;
    case 'heat':
    case 'crime':
    case 'area':
      return i;
    case 'stations':
      return i % 3 === 0 ? i : 0;
    case 'party':
      return 1;
    default:
      return null;
  }
}

/** The fake data with 32 regions, their observations, the links (null: none published) and a stand-outs file. */
export class StandoutsData extends FakeDataSource {
  constructor(
    catalog: Catalog = standoutsCatalog(),
    private readonly linksFile: LinksArtifact | null = TEST_STANDOUT_LINKS,
    private readonly standoutsFile: StandoutsArtifact | null = TEST_STANDOUTS,
  ) {
    super(catalog);
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        ...STANDOUT_IDS.map((id, i) => ({
          id,
          countryCode,
          name: regionName(i + 1),
          level: 'nuts3' as const,
          parentId: 'XX',
        })),
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const info = STANDOUT_DATASETS.find((d) => d.id === datasetId);
    if (!info) {
      return super.observations(datasetId);
    }
    const rows = info.indicators.flatMap((indicator) =>
      info.periods.flatMap((period) =>
        STANDOUT_IDS.flatMap((geo, i) => {
          const value = valueOf(indicator.id, i + 1, period);
          return value === null
            ? []
            : [[indicator.id, geo, period, value] as [string, string, string, number]];
        }),
      ),
    );
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows,
    });
  }

  override links(): Observable<LinksArtifact> {
    return this.linksFile
      ? of(this.linksFile)
      : throwError(() => new HttpErrorResponse({ status: 404 }));
  }

  override standouts(countryCode: string, level: GeoLevel): Observable<StandoutsArtifact> {
    return this.standoutsFile && this.standoutsFile.level === level
      ? of(this.standoutsFile)
      : throwError(
          () => new HttpErrorResponse({ status: 404, url: `standouts/${countryCode}/${level}` }),
        );
  }
}

/**
 * A published stand-outs file of Testland's regions: North (XX1) above on doctors and below on schools (schools have no
 * value in North's place file); South (XX2) none listed. Numbers as the build rounds them.
 */
export const TEST_STANDOUTS: StandoutsArtifact = {
  schemaVersion: 5,
  generatedAt: '2026-01-01T00:00:00Z',
  countryCode: 'XX',
  level: 'nuts3',
  controls: STANDOUT_CONTROLS,
  minAbsZ: 3,
  indicators: [
    {
      datasetId: 'xx-doctors',
      indicatorId: 'doctors',
      period: '2024',
      n: 32,
      rSquared: 0.512,
      residualSd: 18.4,
    },
    {
      datasetId: 'xx-schools',
      indicatorId: 'schools',
      period: '2024',
      n: 31,
      rSquared: 0.3,
      residualSd: 22.1,
    },
  ],
  places: [
    {
      id: 'XX1',
      standouts: [
        { indicator: 0, rank: 100, expectedRank: 55.6, z: 2.41 },
        { indicator: 1, rank: 3.2, expectedRank: 51.2, z: -2.17 },
      ],
    },
  ],
};

/**
 * The place page's catalog (`placeCatalog`: population, income) with the stand-outs' doctors (higher is better),
 * schools and density, so both of North's stand-outs and both controls name their indicator; doctors in 2024 is 42 in
 * North's place file.
 */
export function standoutsPlaceCatalog(): Catalog {
  const catalog = placeCatalog();
  return {
    ...catalog,
    datasets: [
      ...catalog.datasets.filter((d) => d.id !== 'xx-doctors'),
      ...STANDOUT_DATASETS.filter((d) => ['xx-doctors', 'xx-schools', 'xx-density'].includes(d.id)),
    ],
  };
}
