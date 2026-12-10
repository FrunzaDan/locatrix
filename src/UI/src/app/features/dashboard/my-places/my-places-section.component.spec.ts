import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MY_PLACES_STORAGE, MyPlacesService } from '../../../core/stores/my-places.service';
import { provideFakeData } from '../../../testing/fake-data-source';
import { MyPlacesSectionComponent } from './my-places-section.component';

async function render(pins: { id: string; seen: string }[] = []) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      ...provideFakeData(),
      { provide: MY_PLACES_STORAGE, useValue: null },
    ],
  });
  const service = TestBed.inject(MyPlacesService);
  pins.forEach((p) => service.pin(p.id, p.seen));
  const fixture = TestBed.createComponent(MyPlacesSectionComponent);
  await fixture.whenStable();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const names = () => [...root.querySelectorAll('.card h3')].map((h) => h.textContent!.trim());
  return { fixture, root, service, names };
}

describe('MyPlacesSectionComponent', () => {
  it('without pins gives a one-line hint with a search button and no cards', async () => {
    const { root } = await render();
    expect(root.querySelector('.cards')).toBeNull();
    expect(root.querySelector('.hint')!.textContent).toContain('Pin a place');
    expect(root.querySelector('.search-link')).not.toBeNull();
  });

  it('shows a card per pin with its name linked, level, and parent linked', async () => {
    const { root, names } = await render([{ id: 'XX1', seen: '2099-01-01' }]);
    expect(names()).toEqual(['North']);
    const links = [...root.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toContain('/places/XX1');
    expect(links).toContain('/places/XX');
    expect(root.querySelector('.where')!.textContent).toContain('Testland');
    expect(root.querySelector('.changed')).toBeNull();
  });

  it('marks a place changed, in words with each dataset linked, when the changelog is newer than its stamp', async () => {
    const { root } = await render([{ id: 'XX1', seen: '2025-01-01' }]);
    const changed = root.querySelector('.changed')!;
    expect(changed.textContent).toContain('New data since your last visit:');
    expect(changed.querySelector('a')!.getAttribute('href')).toBe('/datasets/xx-population');
    expect(root.querySelector('.dot')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('moves a card with its buttons (disabled at the ends), says so, and unpins', async () => {
    const { fixture, root, service, names } = await render([
      { id: 'XX1', seen: '2099-01-01' },
      { id: 'XX2', seen: '2099-01-01' },
    ]);
    const buttons = (id: string) =>
      root.querySelectorAll<HTMLButtonElement>(`[data-my-place="${id}"] .action`);
    expect(buttons('XX1')[0].disabled).toBe(true);
    expect(buttons('XX2')[1].disabled).toBe(true);
    expect(buttons('XX2')[0].getAttribute('aria-label')).toBe('Move South up');
    buttons('XX2')[0].click();
    await fixture.whenStable();
    expect(names()).toEqual(['South', 'North']);
    expect(root.querySelector('[role="status"]')!.textContent).toContain(
      'South moved to position 1 of 2',
    );
    root.querySelector<HTMLButtonElement>('[data-my-place="XX1"] .unpin')!.click();
    await fixture.whenStable();
    expect(names()).toEqual(['South']);
    expect(service.has('XX1')).toBe(false);
  });
});
