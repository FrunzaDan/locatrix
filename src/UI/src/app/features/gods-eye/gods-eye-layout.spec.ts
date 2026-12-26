import { Injector, runInInjectionContext } from '@angular/core';
import { of } from 'rxjs';
import { BoundaryCollection } from '../../interfaces/geography';
import { TestBed } from '@angular/core/testing';
import { OverlayDataSource } from '../../testing/gods-eye-overlay-data';
import { openGodsEye } from '../../testing/gods-eye-page';
import { GodsEyeComponent } from './gods-eye.component';
import { GodsEyeCommands } from './command/gods-eye-commands';
import { GodsEyePanels } from './gods-eye-panels.service';
import { GodsEyePlace } from './gods-eye-place.service';

// God's Eye: which panel shows, where focus goes when one closes, and what the page says while a panel is closed.

const LAYER = 'layer=xx-population/population';
const notice = (el: HTMLElement) =>
  el.querySelector('lx-link-notice [role="status"]')?.textContent ?? '';
const button = (el: HTMLElement, name: string) =>
  [...el.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.getAttribute('aria-label') === name || b.textContent?.trim() === name,
  )!;
const press = (page: GodsEyeComponent, key: string) =>
  (page as unknown as { onMapKey(k: string): void }).onMapKey(key);

/** Puts the page in the document, as focus needs it, and gives the map the canvas it has with WebGL. */
function attach(el: HTMLElement): HTMLCanvasElement {
  document.body.append(el);
  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  el.querySelector('lx-choropleth-map')!.append(canvas);
  return canvas;
}

afterEach(() => sessionStorage.clear());

describe("God's Eye link notices beside the panels", () => {
  it('says a bad link in the table view too, which has the layer panel’s place', async () => {
    const { el } = await openGodsEye('/gods-eye?table=1&place=NOPE');
    expect(el.querySelector('.table-panel lx-link-notice')).not.toBeNull();
    expect(notice(el)).toContain('“NOPE” is not a place on this map.');
  });

  it('says a live layer, window, switch, clock or pin the link got wrong', async () => {
    const { el } = await openGodsEye(
      '/gods-eye?live=zz&lwin=foo&trains=5&transit=x&tdate=x&ttime=2561&pins=zz,p:XX1,p:NOPE,f:gone:1',
      new OverlayDataSource(),
    );
    const text = notice(el);
    expect(text).toContain('“zz” is not a live layer this map can show; left out.');
    expect(text).toContain('“foo” is not a time window of the live layers');
    expect(text).toContain('“5” is not a setting of the scheduled trains (1); they are off.');
    expect(text).toContain('“x” is not a setting of the scheduled city transit (1); it is off.');
    expect(text).toContain('“x” is not a date (year-month-day)');
    expect(text).toContain('“2561” is not a time of day (such as 0930)');
    expect(text).toContain('“zz” is not a place or a map feature that can be pinned here');
    expect(text).toContain('“p:NOPE” is not a place or a map feature');
    expect(text).toContain('“f:gone:1” is not a place or a map feature');
    expect(text).not.toContain('XX1');
  });

  it('says nothing about a clock and pins it can use', async () => {
    const { el } = await openGodsEye('/gods-eye?tdate=2026-12-22&ttime=0900&pins=p:XX1');
    expect(notice(el)).toBe('');
  });
});

describe("God's Eye focus when a panel closes", () => {
  it('moves from the closed layer panel to its button, and back to the panel’s heading', async () => {
    const { el, stable } = await openGodsEye('/gods-eye');
    attach(el);
    button(el, 'Hide the layer panel').click();
    await stable();
    expect(document.activeElement).toBe(button(el, 'Layers'));
    button(el, 'Layers').click();
    await stable();
    expect(document.activeElement?.id).toBe('gods-eye-title');
    el.remove();
  });

  it('moves from a closed dossier or feature card to the map', async () => {
    const { el, stable } = await openGodsEye('/gods-eye?place=XX1');
    const canvas = attach(el);
    button(el, 'Close details').click();
    await stable();
    expect(el.querySelector('.dossier')).toBeNull();
    expect(document.activeElement).toBe(canvas);
    el.remove();
  });
});

describe("God's Eye panel key", () => {
  it('brings the layer panel back while the table has its place', async () => {
    const { el, page, stable } = await openGodsEye('/gods-eye?table=1');
    press(page(), 'h');
    await stable();
    expect(el.querySelector('.table-panel')).toBeNull();
    expect(el.querySelector('.layers')).not.toBeNull();
  });
});

describe("God's Eye drawing with the layer panel closed", () => {
  it('shows the hint and the buttons over the map, and in the table view', async () => {
    const { el, page, stable, map } = await openGodsEye('/gods-eye');
    const canvas = attach(el);
    press(page(), 'h');
    await stable();
    expect(el.querySelector('lx-gods-eye-area-steps')).toBeNull();
    press(page(), 'm');
    await stable();
    const steps = el.querySelector<HTMLElement>('.under-buttons lx-gods-eye-area-steps')!;
    expect(steps.textContent).toContain('Click each point; double-click or press Enter to finish.');
    map().mapClicked.emit([25, 45]);
    map().mapClicked.emit([25, 46]);
    await stable();
    button(steps, 'Finish').click();
    await stable();
    expect(map().drawing()).toBe(false);
    expect(el.querySelector('.under-buttons lx-gods-eye-area-steps')).toBeNull();
    // Said by the page, whichever panel is open.
    expect(el.textContent).toContain('111 km in a straight line');
    expect(document.activeElement).toBe(canvas);

    button(el, 'Table').click();
    press(page(), 'm');
    await stable();
    expect(el.querySelector('.table-panel lx-gods-eye-area-steps')?.textContent).toContain('Stop');
    el.remove();
  });
});

describe("God's Eye image button", () => {
  const reason = (el: HTMLElement) => {
    const id = button(el, 'Download image').getAttribute('aria-describedby');
    return id ? document.getElementById(id)?.textContent : null;
  };

  it('says why the map cannot be downloaded without an indicator, and works with one', async () => {
    const none = await openGodsEye('/gods-eye');
    expect(button(none.el, 'Download image').getAttribute('aria-disabled')).toBe('true');
    expect(reason(none.el)).toContain('Choose an indicator to colour the areas by');
    TestBed.resetTestingModule();
    const one = await openGodsEye(`/gods-eye?${LAYER}`);
    expect(button(one.el, 'Download image').disabled).toBe(false);
    expect(reason(one.el)).toBeNull();
  });
});

/** The place XX1 as a square around (0.5, 0.5). */
const SQUARE: BoundaryCollection['features'][number] = {
  type: 'Feature',
  id: 'XX1',
  properties: { id: 'XX1', name: 'Alpha' },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
        [0, 0],
      ],
    ],
  },
};

describe("God's Eye across the narrow breakpoint", () => {
  /** A window whose width crosses the stylesheets' breakpoint when told. */
  function narrowScreen(narrow: boolean): (narrow: boolean) => void {
    let matches = narrow;
    const listeners = new Set<() => void>();
    vi.stubGlobal('matchMedia', (query: string) => {
      const width = query === '(max-width: 960px)';
      return {
        media: query,
        get matches() {
          return width && matches;
        },
        addEventListener: (_: string, f: () => void) => width && listeners.add(f),
        removeEventListener: (_: string, f: () => void) => listeners.delete(f),
      };
    });
    return (now) => {
      matches = now;
      listeners.forEach((f) => f());
    };
  }
  afterEach(() => vi.unstubAllGlobals());

  it('frames a point gone to on a phone above the sheet of the place it selects', async () => {
    narrowScreen(true);
    const data = new OverlayDataSource();
    vi.spyOn(data, 'boundaries').mockReturnValue(
      of({ type: 'FeatureCollection', features: [SQUARE] }),
    );
    const { state, map } = await openGodsEye('/gods-eye', data);
    state(GodsEyePanels).stage.set({ width: 372, height: 772, controlsRight: 56 });
    const fit = vi.spyOn(map(), 'fitBox').mockReturnValue(true);
    const point = { lng: 0.5, lat: 0.5 };
    const commands = runInInjectionContext(state(Injector), () => new GodsEyeCommands());
    const selected = commands.goToPoint(point);
    expect(selected).not.toBeNull();
    expect(fit.mock.lastCall![1]).toMatchObject({ bottom: expect.any(Number) });
    expect((fit.mock.lastCall![1] as { bottom: number }).bottom).toBeGreaterThan(400);
  });

  it('closes the layer panel on a phone once a place is chosen in the search or the watch list', async () => {
    narrowScreen(true);
    const { el, page, stable, state } = await openGodsEye(
      '/gods-eye?pins=p:XX2',
      new OverlayDataSource(),
    );
    const canvas = attach(el);
    const choose: readonly [string, () => void][] = [
      [
        'XX1',
        () =>
          (
            page() as unknown as { onSearchSelected(v: string, i: HTMLInputElement): void }
          ).onSearchSelected('XX1', el.querySelector<HTMLInputElement>('.search input')!),
      ],
      ['XX2', () => el.querySelector<HTMLElement>('lx-gods-eye-pins button.open')!.click()],
    ];
    for (const [id, pick] of choose) {
      button(el, 'Layers').click();
      await stable();
      expect(el.querySelector('.layers')).not.toBeNull();
      pick();
      await stable();
      expect(state(GodsEyePlace).selectedId()).toBe(id);
      expect(state(GodsEyePanels).panelOpen()).toBe(false);
      expect(document.activeElement).toBe(canvas);
    }
    el.remove();
  });

  it('keeps the layer panel on a wide screen when a place is chosen', async () => {
    const { el, stable, state } = await openGodsEye(
      '/gods-eye?pins=p:XX2',
      new OverlayDataSource(),
    );
    el.querySelector<HTMLElement>('lx-gods-eye-pins button.open')!.click();
    await stable();
    expect(state(GodsEyePlace).selectedId()).toBe('XX2');
    expect(state(GodsEyePanels).panelOpen()).toBe(true);
  });

  it('folds the legend to a button on a phone, and opens it on request', async () => {
    narrowScreen(true);
    const { el, stable, map } = await openGodsEye(`/gods-eye?${LAYER}`);
    const fold = () =>
      el.querySelector<HTMLButtonElement>('.under-buttons lx-gods-eye-legend-fold button');
    expect(fold()?.getAttribute('aria-expanded')).toBe('false');
    expect(fold()?.querySelectorAll('.swatch').length).toBeGreaterThan(0);
    expect(map().showLegend()).toBe(false);
    expect(el.querySelector('lx-map-legend')).toBeNull();
    fold()!.click();
    await stable();
    expect(fold()?.getAttribute('aria-expanded')).toBe('true');
    const opened = el.querySelector(`#${fold()!.getAttribute('aria-controls')} lx-map-legend`);
    expect(opened?.textContent).toContain('Population, 2024');
    fold()!.click();
    await stable();
    expect(el.querySelector('lx-map-legend')).toBeNull();
  });

  it('offers no legend button on a phone while nothing colours the map', async () => {
    narrowScreen(true);
    const { el } = await openGodsEye('/gods-eye');
    expect(el.querySelector('lx-gods-eye-legend-fold')).toBeNull();
  });

  it('opens the wide layout’s panels when a tablet is turned, and closes the panel when turned back', async () => {
    const turn = narrowScreen(true);
    const { el, stable, state } = await openGodsEye('/gods-eye', new OverlayDataSource());
    expect(el.querySelector('.layers')).toBeNull();
    expect(el.querySelector('#view-summary')).toBeNull();
    const panels = state(GodsEyePanels);
    panels.stage.set({ width: 372, height: 772, controlsRight: 56 });
    expect(panels.fitPadding()).toEqual({ top: 64, bottom: 24, left: 24, right: 24 });
    // A selected place's sheet takes the bottom, from the moment the place is chosen.
    state(GodsEyePlace).selectedId.set('XX1');
    expect(panels.fitPadding().bottom).toBeGreaterThan(400);
    state(GodsEyePlace).selectedId.set(null);
    expect(panels.fitPadding(true).bottom).toBeGreaterThan(400);
    panels.stage.set(null);
    turn(false);
    await stable();
    expect(el.querySelector('.layers')).not.toBeNull();
    expect(el.querySelector('#view-summary')).not.toBeNull();
    expect(state(GodsEyePanels).fitPadding()).toMatchObject({ left: 340, right: 420 });
    state(GodsEyePanels).tableOpen.set(true);
    expect(state(GodsEyePanels).fitPadding()).toMatchObject({ left: 560 });
    state(GodsEyePanels).tableOpen.set(false);
    turn(true);
    await stable();
    expect(el.querySelector('.layers')).toBeNull();
  });
});
