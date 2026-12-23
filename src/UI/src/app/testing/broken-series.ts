import { Observable, of } from 'rxjs';
import { GeographyArtifact } from '../interfaces/geography';
import { ObservationRow, ObservationsArtifact } from '../interfaces/observations';
import { FakeDataSource, testCatalog, testDataset } from './fake-data-source';

/** The method of `xx-frost` changed in this year (ADR-0106): only its values carry the flag, as published. */
export const FROST_BREAK = '2023';
export const FROST_FLAG = 'break in series: another grid';
const YEARS = ['2021', '2022', '2023', '2024', '2025'];
const REGIONS = ['XX1', 'XX2', 'XX3', 'XX4', 'XX5'];

/** Frost days, 2021 to 2025: published values (ANM grids) of the country and four places; region 5's are made up. */
export const FROST: Readonly<Record<string, readonly number[]>> = {
  XX: [106.42, 102.28, 75.8, 76.53, 83.12],
  XX1: [125.9, 114.07, 93.74, 87.27, 91.85],
  XX2: [152.74, 140.7, 113.38, 118.11, 119.69],
  XX3: [124.11, 110.38, 68.83, 72.14, 88.47],
  XX4: [121.36, 106.49, 84.09, 77.31, 87.57],
  XX5: [95, 90, 60, 61, 70],
};

/**
 * Testland with frost days whose method changed in 2023, and its population for the same years, which has no break.
 * Regions in `asBefore` were measured in 2023 as before: their value has no flag.
 */
export class BrokenSeries extends FakeDataSource {
  constructor(private readonly asBefore: readonly string[] = []) {
    const base = testDataset({ periods: YEARS });
    super(
      testCatalog([
        base,
        testDataset({
          id: 'xx-frost',
          title: 'Climate',
          periods: YEARS,
          flags: [{ code: 'g', label: FROST_FLAG, count: 6, seriesBreak: true }],
          indicators: [
            {
              ...base.indicators[0],
              id: 'frost',
              name: 'Frost days',
              unit: 'days',
              aggregation: 'none',
              decimals: 1,
            },
          ],
        }),
      ]),
    );
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        ...REGIONS.map((id, i) => ({
          id,
          countryCode,
          name: `Region ${i + 1}`,
          level: 'nuts3' as const,
          parentId: 'XX',
        })),
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const rows = Object.entries(FROST).flatMap(([id, values], place) =>
      YEARS.map((period, i): ObservationRow => {
        if (datasetId !== 'xx-frost') {
          return ['population', id, period, 100 * (place + 1) + i * place, null];
        }
        const flagged = period === FROST_BREAK && !this.asBefore.includes(id);
        return ['frost', id, period, values[i], flagged ? 'g' : null];
      }),
    );
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows,
    });
  }
}
