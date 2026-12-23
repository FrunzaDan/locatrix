import { TestBed } from '@angular/core/testing';
import { OverlayDataSource } from '../../testing/gods-eye-overlay-data';
import { openGodsEye } from '../../testing/gods-eye-page';
import { GodsEyeOverlays } from './gods-eye-overlays.service';
import { GodsEyeViewport } from './gods-eye-viewport.service';

// Kinds of an overlay's features switched off in its legend (`ohide=`): the map, the link, the counts and the lists.

const STATIONS = '/gods-eye?overlays=xx-stations';

describe("God's Eye legend filter", () => {
  afterEach(() => TestBed.resetTestingModule());

  const legend = (el: HTMLElement, label: string, selector = 'button.kind') =>
    [...el.querySelectorAll('lx-kind-legend li')]
      .find((li) => li.textContent?.includes(label))!
      .querySelector<HTMLButtonElement>(selector)!;
  const drawn = (page: Awaited<ReturnType<typeof openGodsEye>>) =>
    page
      .map()
      .featureLayers()
      .find((l) => l.id === 'xx-stations');

  it('switches a kind off on the map and in the link, and on again', async () => {
    const page = await openGodsEye(STATIONS, new OverlayDataSource());
    const { el, router, stable, state } = page;
    const param = () => router.parseUrl(router.url).queryParamMap.get('ohide');
    state(GodsEyeViewport).box.set([0, 0, 1, 1]);
    await stable();
    legend(el, 'Synoptic').click();
    await stable();
    await stable();
    expect(drawn(page)?.hidden).toEqual(['synoptic']);
    expect(param()).toBe('xx-stations:synoptic');
    expect(el.querySelector('.overlay-in-view')?.textContent).toBe('1 in view');
    legend(el, 'Synoptic').click();
    await stable();
    await stable();
    expect(drawn(page)?.hidden).toBeUndefined();
    expect(param()).toBeNull();
  });

  it('leaves one kind with "only"', async () => {
    const page = await openGodsEye(STATIONS, new OverlayDataSource());
    legend(page.el, 'Not stated', 'button.only').click();
    await page.stable();
    expect(drawn(page)?.hidden).toEqual(['synoptic']);
  });

  it('opens a link as it was shared, in the table and the summary too', async () => {
    const { el, router } = await openGodsEye(
      `${STATIONS}&table=1&ohide=xx-stations:synoptic`,
      new OverlayDataSource(),
    );
    const table = el.querySelector('lx-feature-table')!;
    expect(table.textContent).toContain('Valley');
    expect(table.textContent).not.toContain('Hilltop');
    expect(el.querySelector('.table-panel')?.textContent).toContain('kinds shown: 1 of 2');
    expect(router.parseUrl(router.url).queryParamMap.get('ohide')).toBe('xx-stations:synoptic');
  });

  it('offers no kind that no feature of the loaded layer has', async () => {
    const { el } = await openGodsEye(STATIONS, new OverlayDataSource());
    const names = [...el.querySelectorAll('lx-kind-legend .name')].map((n) => n.textContent);
    expect(names).toEqual(['Synoptic', 'Not stated']);
  });

  it('says a kind it does not know and draws everything', async () => {
    const page = await openGodsEye(`${STATIONS}&ohide=xx-stations:nope`, new OverlayDataSource());
    expect(drawn(page)?.hidden).toBeUndefined();
    expect(page.el.querySelector('lx-link-notice')?.textContent).toContain('xx-stations:nope');
  });

  it('closes the card of a feature it hides, and shows the kind of a feature chosen elsewhere', async () => {
    const page = await openGodsEye(`${STATIONS}&feature=xx-stations/s1`, new OverlayDataSource());
    const overlays = page.state(GodsEyeOverlays);
    legend(page.el, 'Synoptic').click();
    await page.stable();
    expect(overlays.selectedFeature()).toBeNull();
    overlays.selectFeature({ layerId: 'xx-stations', featureId: 's1' });
    await page.stable();
    expect(drawn(page)?.hidden).toBeUndefined();
  });

  it('shows all of a layer switched off and on again', async () => {
    const page = await openGodsEye(
      `${STATIONS}&ohide=xx-stations:synoptic`,
      new OverlayDataSource(),
    );
    const overlays = page.state(GodsEyeOverlays);
    overlays.toggleOverlay('xx-stations', false);
    overlays.toggleOverlay('xx-stations', true);
    await page.stable();
    expect(drawn(page)?.hidden).toBeUndefined();
  });

  it('marks the point of a row on the map, and the row of a point on the map', async () => {
    const page = await openGodsEye(`${STATIONS}&table=1`, new OverlayDataSource());
    const rows = [...page.el.querySelectorAll<HTMLElement>('lx-feature-table tbody tr')];
    const hilltop = rows.find((r) => r.textContent?.includes('Hilltop'))!;
    const ref = { layerId: 'xx-stations', featureId: 's1' };
    hilltop.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    await page.stable();
    expect(page.map().pointedFeature()).toEqual(ref);
    hilltop.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    await page.stable();
    expect(page.map().pointedFeature()).toBeNull();
    page.map().featurePointed.emit(ref);
    await page.stable();
    expect(hilltop.classList).toContain('lx-pointed');
    page.map().featurePointed.emit(null);
    await page.stable();
    expect(hilltop.classList).not.toContain('lx-pointed');
  });
});
