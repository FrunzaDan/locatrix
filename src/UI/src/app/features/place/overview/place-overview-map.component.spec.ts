import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ObservationsArtifact } from '../../../interfaces/observations';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { BoundaryCollection, BoundaryFeature, GeoEntity } from '../../../interfaces/geography';
import { ChoroplethMapComponent } from '../../../shared/map/choropleth-map/choropleth-map.component';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../../testing/fake-data-source';
import { neighbourhoodBox } from './place-overview-map';
import { PlaceOverviewMapComponent } from './place-overview-map.component';

const square = (id: string, name: string, x: number): BoundaryFeature => ({
  type: 'Feature',
  id,
  properties: { id, name },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [x, 0],
        [x + 1, 0],
        [x + 1, 1],
        [x, 1],
        [x, 0],
      ],
    ],
  },
});

/** The fake data with a square polygon for each region (North at 0–1, South at 1–2). */
class BoundariesDataSource extends FakeDataSource {
  constructor(
    catalog = testCatalog(),
    private readonly fail = false,
  ) {
    super(catalog);
  }

  override boundaries(): Observable<BoundaryCollection> {
    return this.fail
      ? throwError(() => new Error('boundaries unavailable'))
      : of({
          type: 'FeatureCollection',
          features: [square('XX1', 'North', 0), square('XX2', 'South', 1)],
        });
  }
}

/** Three years of the population: North grows from 90 to 100, South from 150 to 200. */
class YearsDataSource extends BoundariesDataSource {
  override observations(datasetId: string): Observable<ObservationsArtifact> {
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: [
        ['population', 'XX', '2022', 240],
        ['population', 'XX1', '2022', 90],
        ['population', 'XX2', '2022', 150],
        ['population', 'XX', '2023', 270],
        ['population', 'XX1', '2023', 95],
        ['population', 'XX2', '2023', 175],
        ['population', 'XX', '2024', 300],
        ['population', 'XX1', '2024', 100],
        ['population', 'XX2', '2024', 200],
      ],
    });
  }
}

const NORTH: GeoEntity = {
  id: 'XX1',
  countryCode: 'XX',
  name: 'North',
  level: 'nuts3',
  parentId: 'XX',
};
const POPULATION = { datasetId: 'xx-population', indicatorId: 'population' };

async function render(
  options: {
    place?: GeoEntity;
    indicator?: { datasetId: string; indicatorId: string } | null;
    source?: FakeDataSource;
  } = {},
) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: options.source ?? new BoundariesDataSource() },
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(PlaceOverviewMapComponent);
  fixture.componentRef.setInput('place', options.place ?? NORTH);
  fixture.componentRef.setInput('indicator', options.indicator ?? null);
  fixture.componentRef.setInput('keepQuery', { tab: 'overview' });
  await fixture.whenStable();
  fixture.detectChanges();
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const mapDebug = () => fixture.debugElement.query(By.directive(ChoroplethMapComponent));
  return {
    fixture,
    el,
    hasMap: () => !!mapDebug(),
    map: () => mapDebug().componentInstance as ChoroplethMapComponent,
    text: () => el.textContent?.replace(/\s+/g, ' ') ?? '',
    link: (id: string) => el.querySelector<HTMLAnchorElement>(`[data-testid="${id}"]`),
  };
}

describe('PlaceOverviewMapComponent', () => {
  it('colours the places of the level by the indicator, with the place picked out among its neighbours', async () => {
    const { map, text, el } = await render({ indicator: POPULATION });
    const m = map();
    expect([...m.values().entries()]).toEqual([
      ['XX1', 100],
      ['XX2', 200],
    ]);
    expect(m.selectedId()).toBe('XX1');
    expect(m.bbox()).toEqual(neighbourhoodBox([0, 0, 1, 1]));
    expect(m.showLegend()).toBe(false);
    expect(m.scale().reference).toBeDefined();
    expect(m.ariaLabel()).toBe('Map of North and the regions around it, coloured by Population');
    expect(text()).toContain('Coloured by Population (2024)');
    // The one-line legend says better or worse in words; the sources are named.
    const legend = el.querySelector('.legend')?.textContent ?? '';
    expect(legend).toContain('Lower than');
    expect(legend).toContain('Higher than');
    expect(legend).toContain('No data');
    expect(el.querySelector('lx-source-chip')?.textContent).toContain('Test statistics');
    expect(el.querySelector('.map.ready')).not.toBeNull();
    expect(el.querySelector('lx-view-state')).toBeNull();
  });

  it('links to God’s Eye and Explore with the indicator and the place', async () => {
    const { link } = await render({ indicator: POPULATION });
    const godsEye = new URL(link('place-map-gods-eye')!.href);
    expect(godsEye.pathname).toBe('/gods-eye');
    expect(godsEye.searchParams.get('layer')).toBe('xx-population/population');
    expect(godsEye.searchParams.get('place')).toBe('XX1');
    const explore = new URL(link('place-map-explore')!.href);
    expect(explore.pathname).toBe('/explore');
    expect(explore.searchParams.get('dataset')).toBe('xx-population');
    expect(explore.searchParams.get('indicator')).toBe('population');
    expect(explore.searchParams.get('level')).toBe('nuts3');
    expect(explore.searchParams.get('place')).toBe('XX1');
  });

  it('draws outlines only without an indicator', async () => {
    const { map, text, el, link } = await render();
    expect(map().values().size).toBe(0);
    expect(map().fillOpacity()).toBeLessThan(0.5);
    expect(map().selectedId()).toBe('XX1');
    expect(text()).toContain('Regions around North');
    expect(el.querySelector('.legend')).toBeNull();
    expect(el.querySelector('lx-source-chip')).toBeNull();
    expect(link('place-map-explore')).toBeNull();
    const godsEye = new URL(link('place-map-gods-eye')!.href);
    expect(godsEye.searchParams.has('layer')).toBe(false);
    expect(godsEye.searchParams.get('place')).toBe('XX1');
  });

  it('opens another place’s page keeping the query, and stays for the place itself', async () => {
    const { map } = await render({ indicator: POPULATION });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    map().entitySelected.emit('XX1');
    expect(navigate).not.toHaveBeenCalled();
    map().entitySelected.emit('XX2');
    expect(navigate).toHaveBeenCalledWith(['/places', 'XX2'], { queryParams: { tab: 'overview' } });
  });

  it('picks out the place stepped to with N or P, and goes back on reset', async () => {
    const { map, fixture } = await render({ indicator: POPULATION });
    map().placeRequested.emit('XX2');
    fixture.detectChanges();
    expect(map().selectedId()).toBe('XX2');
    map().resetRequested.emit();
    fixture.detectChanges();
    expect(map().selectedId()).toBe('XX1');
  });

  it('says so when the indicator has no values at the place’s level', async () => {
    const countryOnly = testDataset({ geoLevels: ['country'] });
    const { map, el } = await render({
      indicator: POPULATION,
      source: new BoundariesDataSource(testCatalog([countryOnly])),
    });
    expect(map().values().size).toBe(0);
    expect(el.querySelector('.note')?.textContent).toContain(
      'Population has no values by region, so the map is not coloured.',
    );
    expect(el.textContent).toContain('Regions around North');
  });

  it('shows an error when the boundaries cannot be loaded', async () => {
    const { el, hasMap } = await render({ source: new BoundariesDataSource(testCatalog(), true) });
    expect(hasMap()).toBe(false);
    expect(el.querySelector('lx-view-state')?.textContent).toContain(
      'The map could not be loaded.',
    );
  });

  it('draws nothing for a place whose level has no boundaries', async () => {
    const country: GeoEntity = {
      id: 'XX',
      countryCode: 'XX',
      name: 'Testland',
      level: 'country',
    };
    const { el, hasMap } = await render({ place: country });
    expect(hasMap()).toBe(false);
    expect(el.querySelector('figure')).toBeNull();
  });

  describe('time', () => {
    const click = async (
      r: Awaited<ReturnType<typeof render>>,
      selector: string,
    ): Promise<void> => {
      r.el.querySelector<HTMLButtonElement>(selector)!.click();
      r.fixture.detectChanges();
      await r.fixture.whenStable();
      r.fixture.detectChanges();
    };

    it('has no period control when the indicator has one period', async () => {
      const { el } = await render({ indicator: POPULATION });
      expect(el.querySelector('lx-period-player .player')).toBeNull();
    });

    it('steps the map back and forward through the published periods, and says the period', async () => {
      const r = await render({ indicator: POPULATION, source: new YearsDataSource() });
      const shown: (string | null)[] = [];
      r.fixture.componentInstance.valuesShown.subscribe((v) => shown.push(v.period));
      expect(r.text()).toContain('Coloured by Population (2024)');
      await click(r, '.time .back');
      expect(r.text()).toContain('Coloured by Population (2023)');
      expect([...r.map().values().entries()]).toEqual([
        ['XX1', 95],
        ['XX2', 175],
      ]);
      await click(r, '.time .back');
      expect(r.text()).toContain('(2022)');
      // Not `disabled`: the button keeps the keyboard's focus at the oldest period.
      expect(r.el.querySelector('.time .back')!.getAttribute('aria-disabled')).toBe('true');
      await click(r, '.time .forward');
      expect(r.text()).toContain('(2023)');
      expect(shown.at(-1)).toBe('2023');
    });

    it('says what the colours compare with and links to the maps in the period drawn', async () => {
      const r = await render({ indicator: POPULATION, source: new YearsDataSource() });
      let reference: number | undefined;
      r.fixture.componentInstance.valuesShown.subscribe((v) => (reference = v.reference?.value));
      await click(r, '.time .back');
      expect(reference).toBe(135);
      expect(reference).toBe(r.map().scale().reference?.value);
      for (const id of ['place-map-explore', 'place-map-gods-eye']) {
        expect(new URL(r.link(id)!.href).searchParams.get('period')).toBe('2023');
      }
    });

    it('plays to the latest period with one colour scale, then stops', async () => {
      const r = await render({ indicator: POPULATION, source: new YearsDataSource() });
      await click(r, '.time .back');
      await click(r, '.time .back');
      expect(r.text()).toContain('(2022)');
      vi.useFakeTimers();
      try {
        r.el.querySelector<HTMLButtonElement>('.time .play')!.click();
        for (let i = 0; i < 8; i++) {
          await vi.advanceTimersByTimeAsync(1100);
          r.fixture.detectChanges();
        }
        expect(r.text()).toContain('Coloured by Population (2024)');
        expect(r.el.querySelector('.time .play')?.getAttribute('aria-label')).toBe(
          'Play through the periods',
        );
        // The colours stay fixed over the range played, and the player says so.
        expect(r.el.querySelector('.time')?.textContent).toContain(
          'Played to 2024. Colours stay fixed',
        );
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
