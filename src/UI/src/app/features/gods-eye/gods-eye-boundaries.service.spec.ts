import { TestBed } from '@angular/core/testing';
import { map as mapTo, Observable, of } from 'rxjs';
import { Catalog } from '../../interfaces/catalog';
import { BoundaryCollection, BoundsArtifact, GeoLevel } from '../../interfaces/geography';
import { ObservationRow, ObservationsArtifact } from '../../interfaces/observations';
import { GodsEyeBoundaries } from './gods-eye-boundaries.service';
import { GodsEyeValues } from './gods-eye-values.service';
import { openGodsEye, TwoLevelDataSource } from '../../testing/gods-eye-page';
import { AreasProvincesParishes } from '../../testing/other-levels';
import { isTiled } from '../../shared/map/choropleth-map/choropleth-map.component';

// God's Eye levels and boundaries (GodsEyeBoundaries): the level filled, tiled municipalities, the search.

describe("God's Eye page with municipalities", () => {
  const panelText = (el: HTMLElement) => el.querySelector('.layers')?.textContent ?? '';

  it('fills counties when zoomed out and municipalities when zoomed in', async () => {
    const out = await openGodsEye(
      '/gods-eye?layer=xx-population/population&view=0.5,0.5,6',
      new TwoLevelDataSource(),
    );
    expect(panelText(out.el)).toContain('Zoom in to see each municipality.');
    expect(panelText(out.el)).toContain('by region');
    TestBed.resetTestingModule();

    const zoomed = await openGodsEye(
      '/gods-eye?layer=xx-population/population&view=0.5,0.5,9',
      new TwoLevelDataSource(),
    );
    expect(panelText(zoomed.el)).not.toContain('Zoom in');
    expect(panelText(zoomed.el)).toContain('by municipality');
  });

  it('fills a dataset published only above the drill-down pair by that level, and others as before (ADR-0035)', async () => {
    const requested: GeoLevel[] = [];
    const areas = new AreasProvincesParishes();
    areas.boundaries = (_countryCode?: string, level?: GeoLevel) => {
      requested.push(level!);
      return of({ type: 'FeatureCollection', features: [] });
    };
    const above = await openGodsEye('/gods-eye?layer=xx-area-income/income&view=0.5,0.5,6', areas);
    expect(panelText(above.el)).toContain('by area');
    expect(requested).toContain('nuts2');
    TestBed.resetTestingModule();

    const pair = await openGodsEye(
      '/gods-eye?layer=xx-population/population&view=0.5,0.5,6',
      new AreasProvincesParishes(),
    );
    expect(panelText(pair.el)).toContain('by province');
    expect(panelText(pair.el)).toContain('Zoom in to see each parish (local).');
  });

  it('says when a dataset is only published by county', async () => {
    const { el } = await openGodsEye(
      '/gods-eye?layer=xx-gdp/population&view=0.5,0.5,9',
      new TwoLevelDataSource(),
    );
    expect(panelText(el)).toContain('This dataset is published by region only.');
  });

  describe('an indicator without the levels or years of its dataset', () => {
    /** Population at the given places and years only. */
    class SomeLevels extends TwoLevelDataSource {
      constructor(private readonly years: Readonly<Record<string, readonly string[]>>) {
        super();
      }
      override observations(datasetId: string): Observable<ObservationsArtifact> {
        return super.observations(datasetId).pipe(
          mapTo((file) => ({
            ...file,
            rows: Object.entries(this.years).flatMap(([place, years]) =>
              years.map((y): ObservationRow => ['population', place, y, 10]),
            ),
          })),
        );
      }
    }
    const open = async (years: Readonly<Record<string, readonly string[]>>, query: string) => {
      const page = await openGodsEye(
        `/gods-eye?layer=xx-population/population&${query}`,
        new SomeLevels(years),
      );
      const zoom = async (to: number) => {
        page.map().viewChanged.emit({ center: [0.5, 0.5], zoom: to, pitch: 0, bearing: 0 });
        await page.stable();
        await page.stable();
      };
      const values = page.state(GodsEyeValues);
      return { ...page, zoom, period: () => values.selectedPeriod() };
    };

    it('stays at the counties when only they have values, in the year asked for', async () => {
      const years = { XX1: ['2020', '2024'], XX2: ['2020', '2024'] };
      const page = await open(years, 'period=2020&view=0.5,0.5,9');
      expect(page.state(GodsEyeBoundaries).fillLevel()).toBe('nuts3');
      expect(page.period()).toBe('2020');
      expect(panelText(page.el)).toContain('This indicator is published by region only.');
      expect(page.el.querySelector('lx-link-notice [role="status"]')).toBeNull();
      await page.zoom(6);
      expect(page.period()).toBe('2020');
    });

    it('fills the municipalities at any zoom when only they have values', async () => {
      const page = await open({ XX_11: ['2024'], XX_21: ['2024'] }, 'view=0.5,0.5,6');
      expect(page.state(GodsEyeBoundaries).fillLevel()).toBe('lau');
      expect(page.map().values().size).toBe(2);
      expect(panelText(page.el)).not.toContain('Zoom in');
    });

    it('gives the year back after zooming to a level without it', async () => {
      const years = { XX1: ['2011', '2021'], XX2: ['2011', '2021'], XX_11: ['2011'] };
      const page = await open(years, 'period=2021&view=0.5,0.5,6');
      await page.zoom(9);
      expect(page.period()).toBe('2011');
      await page.zoom(6);
      expect(page.period()).toBe('2021');
      expect(page.router.parseUrl(page.router.url).queryParamMap.get('period')).toBe('2021');
    });
  });

  it('opens a municipality dossier ranked among municipalities, with its county one click away', async () => {
    const { el, router, stable } = await openGodsEye(
      '/gods-eye?place=XX_11',
      new TwoLevelDataSource(),
    );
    const dossier = el.querySelector<HTMLElement>('[aria-label="Place details"]')!;
    expect(dossier.querySelector('h2')?.textContent).toContain('Alpha');
    expect(dossier.textContent).toContain('Town · urban · Region North');
    expect(dossier.textContent).toContain('70 people');
    expect(dossier.textContent).toContain('2nd highest of 3');
    expect(dossier.textContent).toContain('Testland: 300 people');
    expect(dossier.textContent).toContain('computed by Clar: people ÷ something');

    const openCounty = [...dossier.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Open North'),
    );
    openCounty!.click();
    await stable();
    expect(el.querySelector('[aria-label="Place details"] h2')?.textContent).toContain('North');
    expect(router.parseUrl(router.url).queryParamMap.get('place')).toBe('XX1');
  });

  it('opens a place linked by a former id and rewrites the link to its current id', async () => {
    const { el, router } = await openGodsEye('/gods-eye?place=XX__11', new TwoLevelDataSource());
    expect(el.querySelector('[aria-label="Place details"] h2')?.textContent).toContain('Alpha');
    expect(router.parseUrl(router.url).queryParamMap.get('place')).toBe('XX_11');
    expect(el.querySelector('lx-link-notice [role="status"]')).toBeNull();
  });

  it('finds counties and municipalities by name, ignoring diacritics', async () => {
    const { el, stable } = await openGodsEye('/gods-eye', new TwoLevelDataSource());
    const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = 'ĂLP';
    input.dispatchEvent(new Event('focusin'));
    input.dispatchEvent(new Event('input'));
    await stable();
    const options = [...document.querySelectorAll('mat-option')].map((o) => o.textContent?.trim());
    expect(options).toEqual([expect.stringContaining('Alpha')]);
    expect(options[0]).toContain('North');
  });
});

/** Testland whose municipalities are published as vector tiles too (ADR-0016 amendment); counts boundary requests. */
class TiledBoundaryDataSource extends TwoLevelDataSource {
  readonly requested: string[] = [];

  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      mapTo((catalog) => ({
        ...catalog,
        countries: catalog.countries.map((c) => ({
          ...c,
          boundaryTiles: {
            lau: {
              path: 'geo/XX/boundaries-lau.pmtiles',
              layer: 'lau',
              minZoom: 0,
              maxZoom: 10,
              boundsPath: 'geo/XX/bounds-lau.json',
            },
          },
        })),
      })),
    );
  }

  override boundaries(_countryCode?: string, level?: GeoLevel): Observable<BoundaryCollection> {
    this.requested.push(`boundaries-${level}`);
    return super.boundaries();
  }

  override boundaryBounds(_countryCode: string, level: GeoLevel): Observable<BoundsArtifact> {
    this.requested.push(`bounds-${level}`);
    return of({ level, bounds: { XX_12: [0.1, 0.6, 0.3, 0.9] } });
  }
}

describe("God's Eye with tiled municipalities", () => {
  const tiles = {
    url: new URL('data/geo/XX/boundaries-lau.pmtiles', document.baseURI).href,
    layer: 'lau',
  };

  it('fills municipalities from the tiles, with every id for the colours, and never downloads their GeoJSON', async () => {
    const source = new TiledBoundaryDataSource();
    const { map } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&view=0.5,0.5,9',
      source,
    );

    expect(map().boundaries()).toEqual({ ...tiles, ids: ['XX_11', 'XX_12', 'XX_21'] });
    expect([...map().values().keys()].sort()).toEqual(['XX_11', 'XX_12', 'XX_21']);
    // County borders over the municipalities still come from the county GeoJSON.
    expect(isTiled(map().overlay()!.boundaries)).toBe(false);
    // The view summary (wave A) counts the municipalities in view from their bounds file.
    expect(source.requested).toEqual(['boundaries-nuts3', 'bounds-lau']);
  });

  it('draws municipality outlines from the tiles over a county-only layer', async () => {
    const source = new TiledBoundaryDataSource();
    const { map } = await openGodsEye('/gods-eye?layer=xx-gdp/population&view=0.5,0.5,9', source);

    expect(map().overlay()?.boundaries).toEqual({ ...tiles, ids: ['XX_11', 'XX_12', 'XX_21'] });
    expect(source.requested).toEqual(['boundaries-nuts3']);
  });

  it('frames a municipality chosen in the search with its published bounds', async () => {
    const source = new TiledBoundaryDataSource();
    const { el, map, stable } = await openGodsEye('/gods-eye', source);
    const fit = vi.spyOn(map(), 'fitBox').mockReturnValue(true);
    const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = 'Beta';
    input.dispatchEvent(new Event('focusin'));
    input.dispatchEvent(new Event('input'));
    await stable();
    document.querySelector<HTMLElement>('mat-option')!.click();
    await stable();

    expect(fit).toHaveBeenCalledWith([0.1, 0.6, 0.3, 0.9], expect.anything());
    expect(source.requested).toEqual(['boundaries-nuts3', 'bounds-lau']);
    expect(el.querySelector('[aria-label="Place details"] h2')?.textContent).toContain('Beta');
  });

  it('falls back to the GeoJSON when the tiles cannot be read', async () => {
    const source = new TiledBoundaryDataSource();
    const { map, stable } = await openGodsEye('/gods-eye?view=0.5,0.5,9', source);
    map().boundaryTilesFailed.emit(tiles.url);
    await stable();

    expect(source.requested).toContain('boundaries-lau');
    expect(isTiled(map().boundaries()!)).toBe(false);
  });
});
