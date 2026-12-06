import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OverlayFeature, OverlayInfo } from '../../../../interfaces/catalog';
import { testOverlay } from '../../../../testing/fake-data-source';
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
    providers: [provideRouter([])],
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
