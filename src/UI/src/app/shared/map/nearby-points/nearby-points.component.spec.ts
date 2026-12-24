import { ContentStore } from '../../../core/stores/content-store.service';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { Catalog, OverlayCollection, OverlayFeature } from '../../../interfaces/catalog';
import { BoundaryCollection, GeoEntity } from '../../../interfaces/geography';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import {
  FakeDataSource,
  provideFakeData,
  TEST_CONFIG,
  TEST_OVERLAY_FEATURES,
  testCatalog,
  testOverlay,
} from '../../../testing/fake-data-source';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { Box, NearbyLayerInput } from '../nearby';
import { NearbyPointsComponent } from './nearby-points.component';
import { PlaceNearbyComponent } from './place-nearby.component';

/** North's box in the test catalog: Hilltop (0.2, 0.8) is inside, Valley (0.6, 0.3) about 24.9 km away. */
const NORTH: Box = [0, 0.5, 0.5, 1];

function catalogWith(...overlays: ReturnType<typeof testOverlay>[]): Catalog {
  return { ...testCatalog(), overlays };
}

function layer(overrides: Partial<NearbyLayerInput> = {}): NearbyLayerInput {
  return {
    info: testOverlay(),
    active: true,
    state: TEST_OVERLAY_FEATURES,
    year: null,
    ...overrides,
  };
}

async function render(
  layers: readonly NearbyLayerInput[],
  box: Box | null = NORTH,
): Promise<{ el: HTMLElement; detect: () => Promise<void> }> {
  TestBed.configureTestingModule({
    imports: [NearbyPointsComponent],
    providers: [provideRouter([]), ...provideFakeData(catalogWith(testOverlay()))],
  });
  const fixture = TestBed.createComponent(NearbyPointsComponent);
  fixture.componentRef.setInput('box', box);
  fixture.componentRef.setInput('layers', layers);
  const detect = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await detect();
  return { el: fixture.nativeElement as HTMLElement, detect };
}

const items = (el: HTMLElement): string[] =>
  Array.from(el.querySelectorAll('li')).map(
    (li) => li.textContent?.replace(/\s+/g, ' ').trim() ?? '',
  );

function radiusButton(el: HTMLElement, label: string): HTMLButtonElement {
  const button = Array.from(
    el.querySelectorAll<HTMLButtonElement>('mat-button-toggle button'),
  ).find((b) => b.textContent?.trim() === label);
  if (!button) {
    throw new Error(`No radius ${label}`);
  }
  return button;
}

describe('NearbyPointsComponent', () => {
  it('gives each point its own icon only in a layer of several kinds of things', async () => {
    const info = testOverlay({
      id: 'xx-stops',
      style: {
        colorBy: 'kind',
        categories: [{ value: 'synoptic', label: 'Tram stop', icon: 'tram' }],
      },
    });
    const mixed = await render([layer({ info })]);
    expect(mixed.el.querySelectorAll('li lx-icon').length).toBe(1);
    TestBed.resetTestingModule();
    const { el } = await render([layer({ info: testOverlay({ id: 'xx-hospitals', style: {} }) })]);
    expect(el.querySelectorAll('li').length).toBe(1);
    expect(el.querySelectorAll('li lx-icon').length).toBe(0);
  });

  it('lists the points of an active layer within 10 km, straight-line, with the layer credit', async () => {
    const { el } = await render([layer()]);
    expect(el.textContent).toContain('Points nearby');
    expect(el.textContent).toContain('Straight-line distance');
    expect(items(el)).toEqual(['Hilltop · Synoptic · inside the rectangle around the place']);
    expect(el.textContent).toContain('1 point within 10 km (straight-line)');
    // The overlay's source with its licence link.
    expect(el.textContent).toContain('Source: Test office');
    const licence = Array.from(el.querySelectorAll('a')).find((a) =>
      a.textContent?.includes('CC BY 4.0'),
    );
    expect(licence?.getAttribute('href')).toBe('https://creativecommons.org/licenses/by/4.0/');
    expect(el.textContent).not.toMatch(/closest|nearest place|#1|rank/i);
  });

  it('leaves out the kinds switched off in the legend and says so', async () => {
    const { el } = await render([layer({ hidden: ['synoptic'] })]);
    expect(items(el)).toEqual([]);
    expect(el.textContent).toContain("Without the kinds switched off in the layer's legend.");
    TestBed.resetTestingModule();
    const all = await render([layer()]);
    expect(all.el.textContent).not.toContain('switched off');
  });

  it('widens to 25 km on the radius choice, nearest first', async () => {
    const { el, detect } = await render([layer()]);
    radiusButton(el, '25 km').click();
    await detect();
    expect(items(el)).toEqual([
      'Hilltop · Synoptic · inside the rectangle around the place',
      'Valley · 24.9 km straight-line',
    ]);
    expect(el.textContent).toContain('2 points within 25 km (straight-line)');
    radiusButton(el, '5 km').click();
    await detect();
    expect(items(el)).toHaveLength(1);
  });

  it('shows nothing without an active point layer or without a place', async () => {
    const inactive = await render([layer({ active: false })]);
    expect(inactive.el.querySelector('[data-testid="nearby-points"]')).toBeNull();
    TestBed.resetTestingModule();
    const polygons = await render([layer({ info: testOverlay({ geometry: 'polygon' }) })]);
    expect(polygons.el.querySelector('[data-testid="nearby-points"]')).toBeNull();
    TestBed.resetTestingModule();
    const noPlace = await render([layer()], null);
    expect(noPlace.el.querySelector('li')).toBeNull();
  });

  it('names a tiled point layer as not listed instead of downloading it', async () => {
    const tiled = testOverlay({
      id: 'xx-fires',
      title: 'Fire detections',
      tiles: { path: 'f.pmtiles', layer: 'f', minZoom: 0, maxZoom: 9 },
    });
    const { el } = await render([layer(), layer({ info: tiled, state: undefined })]);
    expect(el.textContent).toContain('Shown only on the map, not listed: Fire detections.');
  });

  it('says when a layer is loading or could not be loaded', async () => {
    const { el } = await render([
      layer({ state: 'loading' }),
      layer({ info: testOverlay({ id: 'b', title: 'Other' }), state: 'failed' }),
    ]);
    expect(el.textContent).toContain('Loading the layer…');
    expect(el.textContent).toContain('This layer could not be loaded.');
  });

  it('keeps only the year the map shows and puts it in the title', async () => {
    const quakes = testOverlay({
      id: 'xx-quakes',
      title: 'Earthquakes',
      period: '2024–2025',
      properties: [{ id: 'time', name: 'Time', kind: 'date' }],
      style: {},
      time: { property: 'time', resolution: 'year' },
    });
    const features: OverlayCollection = {
      type: 'FeatureCollection',
      features: [quake('q1', '2024-05-01T00:00:00Z'), quake('q2', '2025-05-01T00:00:00Z')],
    };
    const { el } = await render([layer({ info: quakes, state: features, year: '2025' })]);
    expect(el.textContent).toContain('Earthquakes · 2025');
    expect(items(el)).toHaveLength(1);
    expect(items(el)[0]).toContain('Quake q2');
  });

  it('lists ten points, then more on request, and keeps the focus in the list', async () => {
    const many: OverlayCollection = {
      type: 'FeatureCollection',
      features: Array.from({ length: 15 }, (_, i) => quake(`p${i}`, '', 0.1 + i * 0.001)),
    };
    const { el, detect } = await render([layer({ state: many })]);
    expect(items(el)).toHaveLength(10);
    const more = el.querySelector<HTMLButtonElement>('button.more');
    expect(more?.textContent).toContain('Show more (5 not listed yet)');
    more?.focus();
    more?.click();
    await detect();
    expect(items(el)).toHaveLength(15);
    expect(el.querySelector('button.more')).toBeNull();
    expect(document.activeElement?.tagName).toBe('UL');
  });
});

function quake(id: string, time: string, lng = 0.2): OverlayFeature {
  return {
    type: 'Feature',
    id,
    properties: { id, name: `Quake ${id}`, time },
    geometry: { type: 'Point', coordinates: [lng, 0.8] },
  };
}

/** North as a square polygon (the test catalog's regions are published as GeoJSON, not tiles). */
class NorthDataSource extends FakeDataSource {
  readonly asked: string[] = [];

  override boundaries(): Observable<BoundaryCollection> {
    return of({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'XX1',
          properties: { id: 'XX1', name: 'North' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [0, 0.5],
                [0.5, 0.5],
                [0.5, 1],
                [0, 1],
                [0, 0.5],
              ],
            ],
          },
        },
      ],
    });
  }

  override overlay(id: string): Observable<OverlayCollection> {
    this.asked.push(id);
    return super.overlay(id);
  }
}

describe('PlaceNearbyComponent', () => {
  async function renderPlace(place: GeoEntity) {
    const source = new NorthDataSource(catalogWith(testOverlay()));
    TestBed.configureTestingModule({
      imports: [PlaceNearbyComponent],
      providers: [
        provideRouter([]),
        { provide: APP_CONFIG, useValue: TEST_CONFIG },
        { provide: LocatrixDataSource, useValue: source },
      ],
    });
    const fixture = TestBed.createComponent(PlaceNearbyComponent);
    fixture.componentRef.setInput('place', place);
    const detect = async (): Promise<void> => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await detect();
    return { el: fixture.nativeElement as HTMLElement, source, detect };
  }

  const north: GeoEntity = {
    id: 'XX1',
    countryCode: 'XX',
    name: 'North',
    level: 'nuts3',
  };

  const tick = (el: HTMLElement, id = 'xx-stations'): void => {
    const box = el.querySelector<HTMLInputElement>(`[data-testid="nearby-layer-${id}"]`)!;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
  };

  it('loads a layer only when its checkbox is ticked, then lists its points near the place', async () => {
    const { el, source, detect } = await renderPlace(north);
    expect(el.querySelector('h2')?.textContent).toContain('Points nearby');
    const box = el.querySelector<HTMLInputElement>('[data-testid="nearby-layer-xx-stations"]')!;
    expect(box.type).toBe('checkbox');
    expect(el.querySelector('label')?.textContent).toContain('Weather stations');
    expect(source.asked).toEqual([]);
    expect(el.querySelector('li')).toBeNull();

    tick(el);
    await detect();
    expect(source.asked).toEqual(['xx-stations']);
    expect(items(el)).toEqual(['Hilltop · Synoptic · inside the rectangle around the place']);
    expect(el.querySelector('[role="heading"]')?.getAttribute('aria-level')).toBe('3');
  });

  it('says what a ticked layer is known to lack, in the country’s words', async () => {
    const { el, detect } = await renderPlace(north);
    vi.spyOn(TestBed.inject(ContentStore), 'view').mockReturnValue({
      text: (key) => (key === 'xx-stations' ? 'Positions are approximate.' : ''),
      figures: [],
    });
    const gap = '[data-testid="nearby-gap-xx-stations"]';
    expect(el.querySelector(gap)).toBeNull();
    tick(el);
    await detect();
    expect(el.querySelector(gap)?.textContent?.trim()).toBe(
      'Weather stations: Positions are approximate.',
    );
  });

  it('hides a layer again when unticked and does not fetch it twice', async () => {
    const { el, source, detect } = await renderPlace(north);
    tick(el);
    await detect();
    const box = el.querySelector<HTMLInputElement>('[data-testid="nearby-layer-xx-stations"]')!;
    box.checked = false;
    box.dispatchEvent(new Event('change'));
    await detect();
    expect(el.querySelector('li')).toBeNull();
    tick(el);
    await detect();
    expect(source.asked).toEqual(['xx-stations']);
    expect(items(el).length).toBe(1);
  });

  it('says so when the place has no published extent', async () => {
    const { el, detect } = await renderPlace({ ...north, id: 'XX2', name: 'South' });
    tick(el);
    await detect();
    expect(el.textContent).toContain("The place's extent could not be loaded");
  });

  it('is not offered for the country (no boundaries)', async () => {
    const { el } = await renderPlace({
      id: 'XX',
      countryCode: 'XX',
      name: 'Testland',
      level: 'country',
    });
    expect(el.querySelector('section')).toBeNull();
  });
});
