import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { OverlayCollection } from '../../../interfaces/catalog';
import { TEST_OVERLAY_FEATURES } from '../../../testing/fake-data-source';
import { OverlayDataSource } from '../../../testing/gods-eye-overlay-data';
import { openGodsEye } from '../../../testing/gods-eye-page';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { GodsEyePlace } from '../gods-eye-place.service';
import { GodsEyePins } from './gods-eye-pins.service';
import { PIN_LIMIT } from './pins';

// The watch list (wave C, ADR-0075): the link, the cap, the panel's rows, the buttons.

const panel = (el: HTMLElement) => el.querySelector('lx-gods-eye-pins') as HTMLElement;
const rows = (el: HTMLElement) => [...panel(el).querySelectorAll('[data-testid="pin-row"]')];

describe("God's Eye watch list", () => {
  afterEach(() => TestBed.resetTestingModule());

  it('shows a hint while empty', async () => {
    const { el } = await openGodsEye('/gods-eye', new OverlayDataSource());
    expect(panel(el).querySelector('h2')?.textContent).toContain('Watch list (0)');
    expect(panel(el).querySelector('[data-testid="pins-hint"]')?.textContent).toContain(
      'Pin places or features from their card',
    );
  });

  it('takes the link in, drops unknown pins and keeps the order', async () => {
    const { el, state } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&overlays=xx-stations&pins=f:xx-stations:s1,p:NOPE,p:XX1,f:nope:1',
      new OverlayDataSource(),
    );
    expect(state(GodsEyePins).pins()).toEqual([
      { kind: 'feature', layerId: 'xx-stations', id: 's1' },
      { kind: 'place', id: 'XX1' },
    ]);
    const list = rows(el);
    expect(list.length).toBe(2);
    expect(list[0].textContent).toContain('Hilltop');
    expect(list[0].textContent).toContain('Weather stations');
    expect(list[1].textContent).toContain('North');
    expect(list[1].textContent).toContain('Population');
    expect(panel(el).querySelector('h2')?.textContent).toContain('Watch list (2)');
  });

  it('says a feature in a layer that is off, and switches the layer on when chosen', async () => {
    const { el, state, stable } = await openGodsEye(
      '/gods-eye?pins=f:xx-stations:s1',
      new OverlayDataSource(),
    );
    expect(panel(el).querySelector('[data-testid="pin-layer-off"]')?.textContent).toContain(
      'Layer is off',
    );
    (panel(el).querySelector('button.open') as HTMLButtonElement).click();
    await stable();
    await stable();
    expect(state(GodsEyeOverlays).activeOverlayIds()).toContain('xx-stations');
    expect(state(GodsEyeOverlays).selectedFeature()).toEqual({
      layerId: 'xx-stations',
      featureId: 's1',
    });
  });

  it('selects a pinned place, removes a pin and clears all', async () => {
    const { el, state, stable } = await openGodsEye(
      '/gods-eye?pins=p:XX1,p:XX2',
      new OverlayDataSource(),
    );
    (panel(el).querySelectorAll('button.open')[1] as HTMLButtonElement).click();
    await stable();
    expect(state(GodsEyePlace).selectedId()).toBe('XX2');

    (panel(el).querySelector('button.remove') as HTMLButtonElement).click();
    await stable();
    expect(rows(el).length).toBe(1);
    expect(state(GodsEyePins).params()['pins']).toBe('p:XX2');

    const clear = [...panel(el).querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Clear all'),
    )!;
    clear.click();
    await stable();
    expect(rows(el).length).toBe(0);
    expect(state(GodsEyePins).params()['pins']).toBeNull();
  });

  it('flies to a pinned feature whose layer was off once its file is loaded', async () => {
    const source = new OverlayDataSource();
    const file = new Subject<OverlayCollection>();
    source.overlay = () => file;
    const { el, map, stable } = await openGodsEye('/gods-eye?pins=f:xx-stations:s1', source);
    const fit = vi.spyOn(map(), 'fitBox').mockReturnValue(true);
    (panel(el).querySelector('button.open') as HTMLButtonElement).click();
    await stable();
    expect(fit).not.toHaveBeenCalled();
    file.next(TEST_OVERLAY_FEATURES);
    await stable();
    const [lng, lat] = TEST_OVERLAY_FEATURES.features.find((f) => f.id === 's1')!.geometry
      .coordinates as number[];
    expect(fit).toHaveBeenCalledExactlyOnceWith([lng, lat, lng, lat], expect.anything());
  });

  it('keeps the focus in the list when a pin is removed or all are cleared', async () => {
    const { el, stable } = await openGodsEye('/gods-eye?pins=p:XX1,p:XX2', new OverlayDataSource());
    const press = async (selector: string) => {
      (panel(el).querySelector(selector) as HTMLButtonElement).click();
      await stable();
    };
    await press('button.remove');
    expect(rows(el).length).toBe(1);
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'Remove South from the watch list',
    );
    await press('.actions button:last-child');
    expect(document.activeElement?.id).toBe('pins-heading');
  });

  it('stops at the limit, says so on the button and still unpins', async () => {
    const { el, state, stable } = await openGodsEye('/gods-eye', new OverlayDataSource());
    const pins = state(GodsEyePins);
    for (let i = 0; i < PIN_LIMIT; i++) {
      pins.toggle({ kind: 'feature', layerId: 'xx-stations', id: `f${i}` });
    }
    pins.toggle({ kind: 'place', id: 'XX1' });
    expect(pins.pins().length).toBe(PIN_LIMIT);
    expect(pins.canPin({ kind: 'place', id: 'XX1' })).toBe(false);
    expect(pins.canPin({ kind: 'feature', layerId: 'xx-stations', id: 'f0' })).toBe(true);
    pins.toggle({ kind: 'feature', layerId: 'xx-stations', id: 'f0' });
    expect(pins.pins().length).toBe(PIN_LIMIT - 1);
    await stable();
    expect(el).toBeTruthy();
  });

  it('disables the button of a place not yet pinned when the list is full, and says why', async () => {
    const { el, state, stable } = await openGodsEye('/gods-eye?place=XX1', new OverlayDataSource());
    for (let i = 0; i < PIN_LIMIT; i++) {
      state(GodsEyePins).toggle({ kind: 'feature', layerId: 'xx-stations', id: `f${i}` });
    }
    await stable();
    const button = el.querySelector('[data-testid="pin-button"]') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(el.querySelector('[data-testid="pin-full"]')?.textContent).toContain('full');
  });

  it('pins and unpins a place from its dossier button', async () => {
    const { el, state, stable } = await openGodsEye('/gods-eye?place=XX1', new OverlayDataSource());
    const button = () => el.querySelector('[data-testid="pin-button"]') as HTMLButtonElement;
    expect(button().getAttribute('aria-pressed')).toBe('false');
    button().click();
    await stable();
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(state(GodsEyePins).pins()).toEqual([{ kind: 'place', id: 'XX1' }]);
    button().click();
    await stable();
    expect(state(GodsEyePins).pins()).toEqual([]);
  });
});
