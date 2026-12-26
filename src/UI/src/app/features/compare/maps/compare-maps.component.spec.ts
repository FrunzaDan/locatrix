import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { BoundaryCollection, GeoLevel } from '../../../interfaces/geography';
import { TwoLevelDataSource } from '../../../testing/gods-eye-page';
import { provideFakeData } from '../../../testing/fake-data-source';
import { ChoroplethMapComponent } from '../../../shared/map/choropleth-map/choropleth-map.component';
import { CompareMapsComponent } from './compare-maps.component';

/** The map as the section uses it, without MapLibre. */
@Component({ selector: 'lx-choropleth-map', template: '' })
class FakeMapComponent {
  readonly values = input<ReadonlyMap<string, number>>();
  readonly scale = input<unknown>();
  readonly bbox = input<readonly number[]>();
  readonly selectedId = input<string>();
  readonly overlay = input<unknown>();
  readonly cameraPartner = input<unknown>();
  readonly cameraLink = input<string>();
  readonly boundaries = input<unknown>();
  readonly cooperativeGestures = input<boolean>();
  readonly basemapStyle = input<unknown>();
  readonly legendTitle = input<string>();
  readonly legendPlaces = input<string>();
  readonly showLegend = input<boolean>();
  readonly highlight = input<unknown>();
  readonly valueNote = input<unknown>();
  readonly format = input<unknown>();
  readonly flagOf = input<unknown>();
  readonly direction = input<unknown>();
  readonly placeName = input<unknown>();
  readonly attribution = input<string>();
  readonly ariaLabel = input<string>();
  readonly outlineWidth = input<number>();
  readonly hoverHint = input<string>();
  readonly resetView = input<boolean>();
  readonly entitySelected = output<string>();
  readonly placeRequested = output<string>();
  readonly resetRequested = output<void>();
  readonly viewChanged = output<unknown>();
  readonly boundaryTilesFailed = output<string>();
  readonly fits: (readonly number[])[] = [];
  fitBox(box: readonly number[]): boolean {
    this.fits.push(box);
    return true;
  }
}

/** Testland's two levels with a square for each place. */
class DrawnDataSource extends TwoLevelDataSource {
  override boundaries(_country?: string, level?: GeoLevel): Observable<BoundaryCollection> {
    const at = level === 'lau' ? ['XX_11', 'XX_12', 'XX_21'] : ['XX1', 'XX2'];
    return of({
      type: 'FeatureCollection',
      features: at.map((id, i) => ({
        type: 'Feature',
        id,
        properties: { id, name: id },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [20 + i, 45],
              [21 + i, 45],
              [21 + i, 46],
              [20 + i, 46],
              [20 + i, 45],
            ],
          ],
        },
      })),
    } as unknown as BoundaryCollection);
  }
}

async function render(link: { indicator?: string; level?: string; period?: string } = {}) {
  TestBed.configureTestingModule({
    imports: [CompareMapsComponent],
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: new DrawnDataSource() },
      provideRouter([]),
    ],
  });
  TestBed.overrideComponent(CompareMapsComponent, {
    remove: { imports: [ChoroplethMapComponent] },
    add: { imports: [FakeMapComponent] },
  });
  const geography = TestBed.inject(GeographyStore);
  const fixture = TestBed.createComponent(CompareMapsComponent);
  const places = () => ['XX1', 'XX2'].map((id) => geography.entity(id)!).filter((p) => !!p);
  fixture.componentRef.setInput('places', []);
  fixture.componentRef.setInput('names', []);
  await fixture.whenStable();
  const changed: unknown[] = [];
  fixture.componentInstance.changed.subscribe((c) => changed.push(c));
  for (const [name, value] of Object.entries(link)) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.componentRef.setInput('places', places());
  fixture.componentRef.setInput('names', [
    { id: 'XX1', letter: 'A', label: 'North' },
    { id: 'XX2', letter: 'B', label: 'South' },
  ]);
  await fixture.whenStable();
  await fixture.whenStable();
  const maps = () =>
    fixture.debugElement
      .queryAll(By.directive(FakeMapComponent))
      .map((d) => d.componentInstance as FakeMapComponent);
  return { fixture, el: fixture.nativeElement as HTMLElement, maps, changed };
}

const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('CompareMapsComponent', () => {
  it('draws one map per place, each on its own place, with the same values and scale', async () => {
    const { el, maps } = await render();
    const [a, b] = maps();
    expect(maps().length).toBe(2);
    expect([a.selectedId(), b.selectedId()]).toEqual(['XX1', 'XX2']);
    expect(a.bbox()).not.toEqual(b.bbox());
    // The level below the places is filled, their own outlines over it.
    expect([...a.values()!.keys()].sort()).toEqual(['XX_11', 'XX_12', 'XX_21']);
    expect(a.overlay()).not.toBeNull();
    expect(b.values()).toBe(a.values());
    expect(b.scale()).toBe(a.scale());
    expect(a.cooperativeGestures()).toBe(true);
    expect([...el.querySelectorAll('.map-card .value')].map(text)).toEqual([
      '100 people (2024)',
      '200 people (2024)',
    ]);
  });

  it('takes the level from the address and says what the address has wrong', async () => {
    const { el, maps } = await render({
      indicator: 'xx-gone/thing',
      level: 'nuts3',
      period: '1850',
    });
    expect([...maps()[0].values()!.keys()].sort()).toEqual(['XX1', 'XX2']);
    expect(maps()[0].overlay()).toBeNull();
    const notice = text(el.querySelector('lx-link-notice'));
    expect(notice).toContain('xx-gone/thing');
    expect(notice).toContain('1850');
  });

  it('moves the maps together unless switched off, and brings each back to its own place', async () => {
    const { el, fixture, maps } = await render();
    const [a, b] = maps();
    expect(a.cameraPartner()).toBeNull();
    expect(b.cameraPartner()).toBe(a);
    expect(b.cameraLink()).toBe('relative');

    b.resetRequested.emit();
    await fixture.whenStable();
    // Each flies on its own; they are linked again once both are there.
    expect(b.cameraPartner()).toBeNull();
    expect([a.fits, b.fits]).toEqual([[a.bbox()], [b.bbox()]]);
    a.viewChanged.emit(null);
    await fixture.whenStable();
    expect(b.cameraPartner()).toBeNull();
    b.viewChanged.emit(null);
    await fixture.whenStable();
    expect(b.cameraPartner()).toBe(a);

    el.querySelector<HTMLButtonElement>('[data-testid="compare-maps-together"] button')!.click();
    await fixture.whenStable();
    expect(b.cameraPartner()).toBeNull();
    b.resetRequested.emit();
    await fixture.whenStable();
    expect([a.fits.length, b.fits.length]).toEqual([1, 2]);
  });

  it('opens the same figure, year and level on Explore, and the figure on God’s Eye', async () => {
    const { el } = await render({ level: 'nuts3' });
    const hrefs = [...el.querySelectorAll('lx-open-in a')].map((a) =>
      decodeURIComponent(a.getAttribute('href') ?? ''),
    );
    expect(hrefs[0]).toMatch(
      /^\/explore\?dataset=[^&]+&indicator=population&level=nuts3&period=2024$/,
    );
    expect(hrefs[1]).toMatch(/^\/gods-eye\?layer=[^&]+\/population&period=2024$/);
    // Both over time are the page's own links, one per row of its tables.
    expect(hrefs.some((h) => h.startsWith('/analytics'))).toBe(false);
  });

  it('hands the reader’s choices to the page, another indicator from its own defaults', async () => {
    const { fixture, changed } = await render();
    const section = fixture.componentInstance as unknown as {
      setIndicator: (key: string) => void;
      setLevel: (level: string) => void;
    };
    section.setIndicator('xx-gdp/population');
    section.setLevel('nuts3');
    expect(changed).toEqual([
      { map: 'xx-gdp/population', mlevel: null, mperiod: null },
      { mlevel: 'nuts3' },
    ]);
  });
});
