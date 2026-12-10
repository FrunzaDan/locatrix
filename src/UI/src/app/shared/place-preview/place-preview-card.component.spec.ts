import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { BoundaryCollection } from '../../interfaces/geography';
import { FakeDataSource } from '../../testing/fake-data-source';
import { placeCatalog } from '../../testing/place-fixture';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { TEST_CONFIG } from '../../testing/fake-data-source';
import { PlacePreviewCardComponent, PLACE_PREVIEW_ID } from './place-preview-card.component';

function square(id: string, x: number, y: number, size: number) {
  return {
    type: 'Feature' as const,
    id,
    properties: { id, name: id },
    geometry: {
      type: 'Polygon' as const,
      coordinates: [
        [
          [x, y],
          [x + size, y],
          [x + size, y + size],
          [x, y + size],
          [x, y],
        ],
      ],
    },
  };
}

class Source extends FakeDataSource {
  override boundaries(): Observable<BoundaryCollection> {
    return of({
      type: 'FeatureCollection',
      features: [square('XX1', 0, 0, 1), square('XX2', 1, 0, 1)],
    });
  }
}

async function render(placeId: string): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    providers: [
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: new Source(placeCatalog()) },
    ],
  });
  const fixture = TestBed.createComponent(PlacePreviewCardComponent);
  fixture.componentRef.setInput('placeId', placeId);
  await fixture.whenStable();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement;
}

describe('PlacePreviewCardComponent', () => {
  it('shows the name, level, parent, a locator and the open hint, as a tooltip', async () => {
    const el = await render('XX1');
    expect(el.getAttribute('role')).toBe('tooltip');
    expect(el.id).toBe(PLACE_PREVIEW_ID);
    expect(el.querySelector('.name')?.textContent).toBe('North');
    expect(el.querySelector('.level')?.textContent).toBe('Region');
    expect(el.querySelector('.parent')?.textContent).toContain('Testland');
    expect(el.querySelector('svg.locator rect.place')).not.toBeNull();
    expect(el.querySelector('.open')?.textContent).toContain('Open place');
    expect(el.querySelector('a, button')).toBeNull();
  });

  it('shows the counts of ranked values from the place file', async () => {
    const el = await render('XX1');
    expect(el.querySelector('.ranked')?.textContent).toMatch(/ranked value/);
    expect(el.querySelectorAll('svg.strip line.dot').length).toBeGreaterThan(0);
  });

  it('falls back to the id for an unknown place without throwing', async () => {
    const el = await render('NOPE');
    expect(el.querySelector('.name')?.textContent).toBe('NOPE');
  });
});
