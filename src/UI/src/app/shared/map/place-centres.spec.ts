import { firstValueFrom, of, throwError } from 'rxjs';
import { BoundaryTiles, CountryInfo, SourceInfo } from '../../interfaces/catalog';
import { BoundaryCollection, PlaceCentresArtifact } from '../../interfaces/geography';
import { centreRule, centreSources, levelCentres } from './place-centres';

const GRID = { id: 'grid', name: 'Census grid' } as SourceInfo;
const OUTLINES = { id: 'outlines', name: 'Outlines' } as SourceInfo;

const catalog = (published: boolean) => ({
  country: () =>
    ({
      code: 'XX',
      ...(published ? { centres: { path: 'c.json', level: 'lau', sourceIds: ['grid'] } } : {}),
    }) as unknown as CountryInfo,
  boundaryTiles: (level: string | null | undefined) =>
    level === 'lau' ? ({ path: 'b.pmtiles' } as BoundaryTiles) : undefined,
  boundarySource: () => OUTLINES,
  sources: (ids: readonly string[]) => (ids.includes('grid') ? [GRID] : []),
});
type Catalog = Parameters<typeof centreSources>[0];
const withCentres = catalog(true) as unknown as Catalog;
const older = catalog(false) as unknown as Catalog;

const county: BoundaryCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 'C1',
      properties: { id: 'C1', name: 'North' },
      // An L: its centroid (5/6, 5/6) is not the middle of its box (1, 1).
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [2, 0],
            [2, 1],
            [1, 1],
            [1, 2],
            [0, 2],
            [0, 0],
          ],
        ],
      },
    },
  ],
};
const file: PlaceCentresArtifact = {
  schemaVersion: 5,
  version: 'test',
  countryCode: 'XX',
  level: 'lau',
  centres: { P1: [24.15, 45.79] },
};
const geography = {
  bounds: () => of({ level: 'lau' as const, bounds: { P1: [24, 45, 26, 46] as const } }),
  boundaries: () => of(county),
  centres: () => of(file),
};

describe('levelCentres', () => {
  it('takes where people live at the level that publishes it', async () => {
    expect(centreRule(withCentres, 'lau')).toBe('people');
    const centres = await firstValueFrom(levelCentres(geography, withCentres, 'lau'));
    expect(centres.get('P1')).toEqual([24.15, 45.79]);
    expect(centreSources(withCentres, 'lau')).toEqual([GRID]);
  });

  it('takes the middle of the area at another level', async () => {
    expect(centreRule(withCentres, 'nuts3')).toBe('area');
    const [x, y] = (await firstValueFrom(levelCentres(geography, withCentres, 'nuts3'))).get('C1')!;
    expect(x).toBeCloseTo(5 / 6, 10);
    expect(y).toBeCloseTo(5 / 6, 10);
    expect(centreSources(withCentres, 'nuts3')).toEqual([OUTLINES]);
  });

  it('takes the middle of the box with an older bundle', async () => {
    expect(centreRule(older, 'lau')).toBe('box');
    const centres = await firstValueFrom(levelCentres(geography, older, 'lau'));
    expect(centres.get('P1')).toEqual([25, 45.5]);
    expect(centreSources(older, 'lau')).toEqual([OUTLINES]);
  });

  it('fails when the published file cannot be read, never another rule in silence', async () => {
    const broken = { ...geography, centres: () => throwError(() => new Error('404')) };
    await expect(firstValueFrom(levelCentres(broken, withCentres, 'lau'))).rejects.toThrow('404');
  });
});
