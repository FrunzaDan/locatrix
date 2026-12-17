import { map as mapTo, Observable, throwError } from 'rxjs';
import { Catalog } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { PlaceArtifact } from '../../interfaces/place';
import { testDataset } from '../../testing/fake-data-source';
import { openGodsEye } from '../../testing/gods-eye-page';
import { PerYearDataSource } from '../../testing/per-year-data';
import { buildPlaceFile } from '../../testing/place-file-builder';

// God's Eye dossier (GodsEyeDossier): place files and the ranks among places of a similar size.

/** The per-year dataset with a place file for every region (ADR-0037); it counts the files asked for. */
class PlaceFileDataSource extends PerYearDataSource {
  readonly placeRequests: string[] = [];

  constructor(private readonly fails = false) {
    super();
  }

  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      mapTo((catalog) => ({
        ...catalog,
        countries: catalog.countries.map((c) => ({
          ...c,
          places: { path: 'places/XX', levels: ['nuts3'] },
        })),
      })),
    );
  }

  override place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    this.placeRequests.push(placeId);
    if (this.fails) {
      return throwError(() => new Error('place file unavailable'));
    }
    const dataset = testDataset({ periods: ['2022', '2023', '2024'] });
    const rows = new PerYearDataSource().observations(dataset.id);
    return rows.pipe(
      mapTo((observations) =>
        buildPlaceFile({
          placeId,
          level,
          countryId: countryCode,
          peerIds: new Set(['XX1', 'XX2']),
          datasets: [dataset],
          observations: new Map([[dataset.id, observations]]),
        }),
      ),
    );
  }
}

describe("God's Eye dossier from place files", () => {
  it('reads the dossier from the place file and loads no dataset for it', async () => {
    const source = new PlaceFileDataSource();
    const { el } = await openGodsEye('/gods-eye?layer=xx-population/population&place=XX1', source);
    const dossier = el.querySelector('[aria-label="Place details"]');
    // North's latest value is 2023; the map's 2024 has none for it, so the file's latest is shown.
    expect(dossier?.textContent).toContain('95 people');
    expect(dossier?.textContent).toContain('2nd highest of 2');
    expect(dossier?.textContent).toContain('Testland: 290 people');
    expect(source.placeRequests).toEqual(['XX1']);
    // Only the map's year: the dossier read none (without the file it also loads 2023).
    expect([...new Set(source.fetchedYears)]).toEqual(['2024']);
  });

  it('loads the dataset when the map shows another period than the place’s latest', async () => {
    const source = new PlaceFileDataSource();
    const { el } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&place=XX1&period=2022',
      source,
    );
    const dossier = el.querySelector('[aria-label="Place details"]');
    expect(dossier?.textContent).toContain('90 people');
    expect(dossier?.textContent).toContain('2nd highest of 2');
    expect([...new Set(source.fetchedYears)].sort()).toEqual(['2022', '2023']);
  });

  it('says the datasets could not be loaded when the place file fails', async () => {
    const source = new PlaceFileDataSource(true);
    const { el } = await openGodsEye('/gods-eye?layer=xx-population/population&place=XX1', source);
    const dossier = el.querySelector('[aria-label="Place details"]');
    expect(dossier?.querySelector('[role="alert"]')?.textContent).toContain(
      'The datasets could not be loaded.',
    );
    expect(dossier?.textContent).not.toContain('95 people');
  });
});

/** The place files with a population band: each latest value ranked 1st of the 2 places of the band. */
class BandedPlaceFileDataSource extends PlaceFileDataSource {
  override place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    return super.place(countryCode, level, placeId).pipe(
      mapTo((file) => ({
        ...file,
        peers: {
          ...file.peers,
          band: {
            datasetId: 'xx-population',
            indicatorId: 'population',
            period: '2023',
            index: 1,
            of: 5,
            from: 90,
            to: 200,
            count: 2,
          },
        },
        datasets: file.datasets.map((d) => ({
          ...d,
          indicators: d.indicators.map((i) =>
            i.latest ? { ...i, latest: { ...i.latest, bandRank: 1, bandOf: 2 } } : i,
          ),
        })),
      })),
    );
  }
}

describe("God's Eye dossier band ranks", () => {
  it('says the rank among places of a similar size for a row read from the place file', async () => {
    const { el } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&place=XX1',
      new BandedPlaceFileDataSource(),
    );
    const dossier = el.querySelector('[aria-label="Place details"]');
    expect(dossier?.querySelector('.band')?.textContent?.trim()).toBe(
      'Highest of 2 regions with 90–200 inhabitants (2023)',
    );
  });

  it('says none for a row read from the observations (another period than the file’s latest)', async () => {
    const { el } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&place=XX1&period=2022',
      new BandedPlaceFileDataSource(),
    );
    const dossier = el.querySelector('[aria-label="Place details"]');
    expect(dossier?.textContent).toContain('90 people');
    expect(dossier?.querySelector('.band')).toBeNull();
  });
});
