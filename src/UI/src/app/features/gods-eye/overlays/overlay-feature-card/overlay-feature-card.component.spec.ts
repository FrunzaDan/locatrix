import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OverlayFeature, OverlayInfo } from '../../../../interfaces/catalog';
import {
  TEST_OVERLAY_FEATURES,
  provideFakeData,
  testCatalog,
  testOverlay,
} from '../../../../testing/fake-data-source';
import { OverlayFeatureCardComponent } from './overlay-feature-card.component';

const PLACED = testOverlay({
  properties: [
    { id: 'kind', name: 'Station type', kind: 'text' },
    { id: 'municipality', name: 'Municipality (UAT)', kind: 'text' },
    { id: 'uat', name: 'UAT code', kind: 'text' },
  ],
});

function feature(properties: OverlayFeature['properties']): OverlayFeature {
  return {
    type: 'Feature',
    id: 'f1',
    properties,
    geometry: { type: 'Point', coordinates: [0, 0] },
  };
}

function render(overlay: OverlayInfo, f: OverlayFeature): HTMLElement {
  TestBed.configureTestingModule({
    imports: [OverlayFeatureCardComponent],
    providers: [provideRouter([]), ...provideFakeData(testCatalog())],
  });
  const fixture = TestBed.createComponent(OverlayFeatureCardComponent);
  fixture.componentRef.setInput('overlay', overlay);
  fixture.componentRef.setInput('feature', f);
  fixture.componentRef.setInput('sources', []);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

function placeLinks(el: HTMLElement): HTMLAnchorElement[] {
  return [...el.querySelectorAll<HTMLAnchorElement>('dd a')].filter((a) =>
    (a.getAttribute('href') ?? '').startsWith('/places/'),
  );
}

describe('OverlayFeatureCardComponent', () => {
  it('links the municipality row to the place page of the feature uat', () => {
    const el = render(
      PLACED,
      feature({ id: 'f1', name: 'Station', kind: 'urban', municipality: 'Hilltown', uat: 'XX_1' }),
    );
    const links = placeLinks(el);
    expect(links.length).toBe(1);
    expect(links[0].getAttribute('href')).toBe('/places/XX_1');
    expect(links[0].textContent?.trim()).toBe('Hilltown');
  });

  it('links the uat row when the layer shows no municipality', () => {
    const overlay = testOverlay({
      properties: [{ id: 'uat', name: 'UAT code', kind: 'text' }],
    });
    const el = render(overlay, feature({ id: 'f1', name: 'Quake', uat: 'XX_2' }));
    expect(placeLinks(el).map((a) => a.getAttribute('href'))).toEqual(['/places/XX_2']);
  });

  it('links nothing for a feature outside the country (no uat)', () => {
    const el = render(
      PLACED,
      feature({ id: 'f1', name: 'Offshore', kind: 'urban', municipality: null, uat: null }),
    );
    expect(placeLinks(el).length).toBe(0);
  });
});

describe('OverlayFeatureCardComponent nearby points', () => {
  const info = testOverlay();
  const ENTRY = { info, active: true, state: TEST_OVERLAY_FEATURES, year: null } as const;

  function mount(f: Pick<OverlayFeature, 'id' | 'properties'> & { geometry?: unknown }) {
    TestBed.configureTestingModule({
      imports: [OverlayFeatureCardComponent],
      providers: [provideRouter([]), ...provideFakeData({ ...testCatalog(), overlays: [info] })],
    });
    const fixture = TestBed.createComponent(OverlayFeatureCardComponent);
    fixture.componentRef.setInput('overlay', info);
    fixture.componentRef.setInput('feature', f);
    fixture.componentRef.setInput('sources', []);
    fixture.componentRef.setInput('layers', [ENTRY]);
    fixture.detectChanges();
    return fixture;
  }

  it('lists the points near a selected point, without the point itself, and selects one on click', async () => {
    const first = TEST_OVERLAY_FEATURES.features[0];
    const fixture = mount(first);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="nearby-points"]')).not.toBeNull();
    expect(el.textContent).toContain('Straight-line distance from the selected point');
    const names = [...el.querySelectorAll('li button.pick')].map((b) => b.textContent?.trim());
    expect(names).not.toContain(first.properties.name);
    const chosen: unknown[] = [];
    fixture.componentInstance.pointSelected.subscribe((r) => chosen.push(r));
    const more = [...el.querySelectorAll<HTMLButtonElement>('mat-button-toggle button')].find(
      (b) => b.textContent?.trim() === '100 km',
    );
    expect(more).toBeDefined();
    more!.click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('li button.pick')?.click();
    expect(chosen).toHaveLength(1);
  });

  it('says why there is no list for a feature without a position (a tiled pick)', () => {
    const fixture = mount({ id: 'p1', properties: { id: 'p1', name: 'Picked' } });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="nearby-points"]')).toBeNull();
    expect(el.querySelector('[data-testid="nearby-unlocated"]')?.textContent).toContain(
      'not available',
    );
  });
});
