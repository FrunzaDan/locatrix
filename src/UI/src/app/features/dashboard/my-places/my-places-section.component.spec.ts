import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MY_PLACES_STORAGE, MyPlacesService } from '../../../core/stores/my-places.service';
import { map, NEVER, of, throwError } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import {
  FakeDataSource,
  provideFakeData,
  TEST_CHANGELOG,
  testCatalog,
  testDataset,
} from '../../../testing/fake-data-source';
import { MyPlacesSectionComponent } from './my-places-section.component';
import { withSameNames } from '../../../testing/same-names';

/** A build that changed `count` datasets with values at the places' level. */
function changedDatasets(count: number): FakeDataSource {
  const ids = Array.from({ length: count }, (_, i) => `xx-${i + 1}`);
  const source = new FakeDataSource(
    testCatalog(ids.map((id) => testDataset({ id, title: `Dataset ${id}` }))),
  );
  const entry = TEST_CHANGELOG.entries[0];
  source.changelog = () => of({ ...TEST_CHANGELOG, entries: ids.map((id) => ({ ...entry, id })) });
  return source;
}

/** Lets the page draw without waiting for the places, which never arrive here (`whenStable()` would wait for them). */
async function draw(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
  }
}

async function render(
  pins: { id: string; seen: string }[] = [],
  source?: FakeDataSource,
  settled?: () => Promise<void>,
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      ...provideFakeData(),
      ...(source ? [{ provide: LocatrixDataSource, useValue: source }] : []),
      { provide: MY_PLACES_STORAGE, useValue: null },
    ],
  });
  const service = TestBed.inject(MyPlacesService);
  pins.forEach((p) => service.pin(p.id, p.seen));
  const fixture = TestBed.createComponent(MyPlacesSectionComponent);
  if (settled) {
    await settled();
  } else {
    await fixture.whenStable();
    await fixture.whenStable();
  }
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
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

  it('never shows an id for a name: it waits for the places, and says when they could not be read', async () => {
    const waiting = new FakeDataSource();
    waiting.geography = () => NEVER;
    const { root, names } = await render([{ id: 'XX1', seen: '2099-01-01' }], waiting, draw);
    expect(names()).toEqual([]);
    expect(root.textContent).toContain('Loading the places…');
    expect(root.textContent).not.toContain('XX1');
    root.remove();
    TestBed.resetTestingModule();

    const broken = new FakeDataSource();
    broken.geography = () => throwError(() => new Error('offline'));
    const failed = await render([{ id: 'XX1', seen: '2099-01-01' }], broken);
    expect(failed.root.querySelector('[role="alert"]')!.textContent).toContain(
      'The list of places could not be loaded.',
    );
    expect(failed.root.textContent).not.toContain('XX1');
  });

  it('names a place pinned under a former id, and unpins it', async () => {
    const source = new FakeDataSource();
    const geography = source.geography.bind(source);
    source.geography = (code) =>
      geography(code).pipe(
        map((g) => ({
          ...g,
          entities: g.entities.map((e) => (e.id === 'XX1' ? { ...e, formerIds: ['OLD1'] } : e)),
        })),
      );
    const { fixture, root, names, service } = await render(
      [{ id: 'OLD1', seen: '2099-01-01' }],
      source,
    );
    expect(names()).toEqual(['North']);
    expect(root.querySelector('.card h3 a')!.getAttribute('href')).toBe('/places/XX1');
    root.querySelector<HTMLButtonElement>('.unpin')!.click();
    await fixture.whenStable();
    expect(service.places()).toEqual([]);
  });

  it('marks a place changed, in words with each dataset linked, when the changelog is newer than its stamp', async () => {
    const { root } = await render([{ id: 'XX1', seen: '2025-01-01' }]);
    const changed = root.querySelector('.changed')!;
    expect(root.textContent).toContain('New data since your last visit:');
    expect(root.querySelector('.more')).toBeNull();
    expect(changed.querySelector('a')!.getAttribute('href')).toBe('/datasets/xx-population');
    expect(root.querySelector('.dot')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('names the first changed datasets of a card and lists the rest on request', async () => {
    const { fixture, root } = await render([{ id: 'XX1', seen: '2025-01-01' }], changedDatasets(6));
    const titles = () => [...root.querySelectorAll('.changed a')].map((a) => a.textContent!.trim());
    expect(titles()).toEqual(['Dataset xx-1', 'Dataset xx-2', 'Dataset xx-3']);
    const more = root.querySelector<HTMLButtonElement>('.more')!;
    expect(more.textContent!.trim()).toBe('and 3 more');
    expect(more.getAttribute('aria-expanded')).toBe('false');
    more.click();
    await fixture.whenStable();
    expect(titles().length).toBe(6);
    expect(more.textContent!.trim()).toBe('Show fewer');
  });

  it('names the place a button moves with its parent when two share the name', async () => {
    const pins = ['XX1', 'XX2'].map((id) => ({ id, seen: '2099-01-01' }));
    const { root } = await render(pins, withSameNames(new FakeDataSource(testCatalog())));
    const up = root.querySelector('[data-my-place="XX2"] .action');
    expect(up?.getAttribute('aria-label')).toBe('Move Alba, West up');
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
    expect(document.activeElement).toBe(root.querySelector('[data-my-place="XX2"] .unpin'));
    root.querySelector<HTMLButtonElement>('.unpin')!.click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(root.querySelector('#my-places-heading'));
  });
});
