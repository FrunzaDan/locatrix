import { TestBed } from '@angular/core/testing';
import { provideFakeData } from '../../../testing/fake-data-source';
import {
  MY_PLACES_LIMIT,
  MY_PLACES_STORAGE,
  MyPlacesService,
} from '../../../core/stores/my-places.service';
import { PinPlaceComponent } from './pin-place.component';

async function render(placeId = 'XX1') {
  TestBed.configureTestingModule({
    providers: [...provideFakeData(), { provide: MY_PLACES_STORAGE, useValue: null }],
  });
  const fixture = TestBed.createComponent(PinPlaceComponent);
  fixture.componentRef.setInput('placeId', placeId);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const button = () => root.querySelector<HTMLButtonElement>('button')!;
  const click = async () => {
    button().click();
    await fixture.whenStable();
  };
  return { fixture, root, button, click, service: TestBed.inject(MyPlacesService) };
}

describe('PinPlaceComponent', () => {
  it('is a toggle button that says Pin, then Pinned, and pins and unpins', async () => {
    const view = await render();
    expect(view.button().getAttribute('aria-pressed')).toBe('false');
    expect(view.button().textContent).toContain('Pin');
    expect(view.button().textContent).not.toContain('Pinned');
    await view.click();
    expect(view.service.has('XX1')).toBe(true);
    expect(view.button().getAttribute('aria-pressed')).toBe('true');
    expect(view.button().textContent).toContain('Pinned');
    await view.click();
    expect(view.service.has('XX1')).toBe(false);
    expect(view.button().getAttribute('aria-pressed')).toBe('false');
  });

  it('stamps a pin with the data build it was opened at, and moves the stamp on a later visit', async () => {
    const view = await render();
    await view.click();
    expect(view.service.places()[0].seen).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(view.service.places()[0].seen).not.toBe('0000-00-00');
    TestBed.inject(MyPlacesService).unpin('XX1');
    TestBed.inject(MyPlacesService).pin('XX1', '2000-01-01');
    await view.fixture.whenStable();
    expect(view.service.places()[0].seen).not.toBe('2000-01-01');
  });

  it('says so, in words, when My places is full, and pins nothing', async () => {
    const view = await render();
    for (let i = 0; i < MY_PLACES_LIMIT; i++) {
      view.service.pin(`P${i}`, '2026-01-01');
    }
    await view.click();
    expect(view.service.has('XX1')).toBe(false);
    expect(view.root.querySelector('[role="status"]')!.textContent).toContain('up to 12 places');
    expect(view.root.querySelector('.full')).not.toBeNull();
  });
});
