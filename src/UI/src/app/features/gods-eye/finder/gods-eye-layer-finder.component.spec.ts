import { TestBed } from '@angular/core/testing';
import {
  FakeDataSource,
  testCatalog,
  testOverlay,
  withContent,
} from '../../../testing/fake-data-source';
import { openGodsEye } from '../../../testing/gods-eye-page';
import { transitCatalog } from '../../../testing/test-transit';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { RECENT_LAYERS_KEY } from './recent-layers';

// The layer finder on the page (ADR-0117): its search, its sets and the layers switched on lately.

function source(): FakeDataSource {
  const fake = new FakeDataSource({
    ...testCatalog(),
    overlays: [
      testOverlay({ byteSize: 1_000_000 }),
      testOverlay({ id: 'xx-quakes', title: 'Earthquakes', byteSize: 500_000 }),
      testOverlay({ id: 'xx-other', title: 'Other layer' }),
    ],
  });
  const figure = (id: string, layers: string[]) => ({
    id,
    refs: [],
    label: { en: id },
    layers,
    texts: { about: { en: `About ${id}.` } },
  });
  return withContent(fake, {
    views: [
      {
        id: 'layer-sets',
        figures: [figure('pair', ['xx-stations', 'xx-quakes']), figure('broken', ['xx-gone'])],
      },
    ],
  });
}

async function open(url = '/gods-eye') {
  const page = await openGodsEye(url, source());
  const finder = () => page.el.querySelector('lx-gods-eye-layer-finder') as HTMLElement;
  const field = () => finder().querySelector('input') as HTMLInputElement;
  const type = async (text: string) => {
    field().value = text;
    field().dispatchEvent(new Event('input'));
    await page.stable();
  };
  const click = async (selector: string) => {
    (finder().querySelector(selector) as HTMLElement).click();
    await page.stable();
  };
  const on = () => [...page.state(GodsEyeOverlays).activeOverlayIds()];
  return { ...page, finder, field, type, click, on };
}

describe("God's Eye layer finder", () => {
  beforeEach(() => localStorage.removeItem(RECENT_LAYERS_KEY));
  afterEach(() => TestBed.resetTestingModule());

  it('lists what a search finds in place of the overlay list, and Escape brings the list back', async () => {
    const { el, finder, field, type, stable } = await open();
    await type('earthqakes');
    const results = finder().querySelectorAll('[data-testid="finder-result"]');
    expect(results.length).toBe(1);
    expect(results[0].textContent).toContain('Earthquakes');
    expect(results[0].textContent).toContain('500 kB');
    expect(finder().querySelector('[role="status"]')?.textContent).toBe('1 layer found');
    expect(el.querySelector('lx-gods-eye-overlay-list')).toBeNull();

    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await stable();
    expect(field().value).toBe('');
    expect(el.querySelector('lx-gods-eye-overlay-list')).not.toBeNull();
  });

  it('offers the closest names when nothing matches', async () => {
    const { finder, type, click } = await open();
    await type('qqqq');
    expect(finder().querySelector('[role="status"]')?.textContent).toBe('No layer found.');
    await click('.closest button');
    expect(finder().querySelectorAll('[data-testid="finder-result"]').length).toBe(1);
  });

  it('switches a set on and off again, keeping the reader’s layer, and leaves out a broken set', async () => {
    const { finder, click, on } = await open('/gods-eye?overlays=xx-other,xx-stations');
    const sets = finder().querySelectorAll('button.set');
    expect(sets.length).toBe(1);
    expect(sets[0].textContent).toContain('Weather stations · Earthquakes');
    expect(sets[0].textContent).toContain('Map layers: 1.5 MB');

    await click('button.set');
    expect(on().sort()).toEqual(['xx-other', 'xx-quakes', 'xx-stations']);
    expect(sets[0].getAttribute('aria-pressed')).toBe('true');

    await click('button.set');
    expect(on().sort()).toEqual(['xx-other', 'xx-stations']);
    expect(sets[0].getAttribute('aria-pressed')).toBe('false');
    expect(localStorage.getItem(RECENT_LAYERS_KEY)).toBeNull();
  });

  it('remembers only what the reader switched on by hand, and forgets on asking', async () => {
    const { el, finder, click, stable, on } = await open('/gods-eye?overlays=xx-quakes');
    expect(finder().querySelector('details.recent')).toBeNull();

    const toggle = () =>
      [...el.querySelectorAll('lx-gods-eye-overlay-list mat-slide-toggle')]
        .find((t) => t.textContent?.includes('Other layer'))!
        .querySelector('button') as HTMLButtonElement;
    toggle().click();
    await stable();
    toggle().click();
    await stable();
    expect(on()).toEqual(['xx-quakes']);
    const recent = () =>
      [...finder().querySelectorAll('[data-testid="finder-recent"]')].map((li) =>
        li.textContent?.trim(),
      );
    expect(recent()).toEqual(['Other layer']);
    expect(localStorage.getItem(RECENT_LAYERS_KEY)).toBe('["xx-other"]');

    await click('details.recent .link');
    expect(finder().querySelector('details.recent')).toBeNull();
    expect(localStorage.getItem(RECENT_LAYERS_KEY)).toBeNull();
  });

  it('keeps the row of a recent layer switched on until the panel is opened again', async () => {
    localStorage.setItem(RECENT_LAYERS_KEY, '["xx-other","xx-quakes"]');
    const { finder, click, stable, on, state } = await open();
    const rows = () => [...finder().querySelectorAll('[data-testid="finder-recent"]')];
    const names = () => rows().map((li) => li.textContent?.trim());
    await click('details.recent summary');
    const second = rows()[1].querySelector('button') as HTMLButtonElement;
    second.focus();
    second.click();
    await stable();
    expect(on()).toEqual(['xx-quakes']);
    expect(names()).toEqual(['Other layer', 'Earthquakes']);
    expect(document.activeElement).toBe(second);
    expect(second.getAttribute('aria-checked')).toBe('true');

    second.click();
    await stable();
    expect(on()).toEqual([]);
    expect(names()).toEqual(['Other layer', 'Earthquakes']);
    second.click();
    await stable();

    state(GodsEyePanels).setPanelOpen(false);
    await stable();
    state(GodsEyePanels).setPanelOpen(true);
    await stable();
    expect(names()).toEqual(['Other layer']);
  });

  it('moves the focus to the search field when the recent list is cleared', async () => {
    localStorage.setItem(RECENT_LAYERS_KEY, '["xx-other"]');
    const { finder, click, field } = await open();
    await click('details.recent summary');
    (finder().querySelector('details.recent .link') as HTMLButtonElement).focus();
    await click('details.recent .link');
    expect(finder().querySelector('details.recent')).toBeNull();
    expect(document.activeElement).toBe(field());
  });

  it('does not search the “not live” words said under the timetable layers', async () => {
    const page = await openGodsEye('/gods-eye', new FakeDataSource(transitCatalog()));
    const field = page.el.querySelector('lx-gods-eye-layer-finder input') as HTMLInputElement;
    const search = async (text: string) => {
      field.value = text;
      field.dispatchEvent(new Event('input'));
      await page.stable();
      return [...page.el.querySelectorAll('[data-testid="finder-result"]')].map(
        (li) => li.textContent,
      );
    };
    expect(await search('live')).toEqual([]);
    const trains = await search('scheduled trains');
    expect(trains[0]).toContain('Scheduled, not live');
  });
});
