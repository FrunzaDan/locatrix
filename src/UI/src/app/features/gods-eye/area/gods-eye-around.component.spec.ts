import { TestBed } from '@angular/core/testing';
import { Observable, Subject } from 'rxjs';
import { ContentStore } from '../../../core/stores/content-store.service';
import { OverlayCollection } from '../../../interfaces/catalog';
import {
  FakeDataSource,
  TEST_OVERLAY_FEATURES,
  testCatalog,
  testOverlay,
} from '../../../testing/fake-data-source';
import { openGodsEye } from '../../../testing/gods-eye-page';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { GodsEyeArea } from './gods-eye-area.service';

// "What is around here": the nearest thing of each kind to a point clicked, on the page.

/** Pharmacies, dated fires and tiled wells; hands out each file when the test says so. */
class AroundDataSource extends FakeDataSource {
  readonly asked: string[] = [];
  answer = new Subject<OverlayCollection>();

  constructor() {
    super({
      ...testCatalog(),
      overlays: [
        testOverlay({ id: 'xx-pharmacies', title: 'Pharmacies', byteSize: 1_400_000 }),
        testOverlay({
          id: 'xx-fires',
          title: 'Fires',
          period: '2023–2025',
          time: { property: 'since', resolution: 'year' },
        }),
        testOverlay({
          id: 'xx-wells',
          title: 'Wells',
          tiles: { path: 'w.pmtiles', layer: 'xx-wells', minZoom: 0, maxZoom: 9 },
        }),
      ],
    });
  }

  override overlay(id: string): Observable<OverlayCollection> {
    this.asked.push(id);
    return this.answer;
  }
}

describe('What is around here', () => {
  afterEach(() => TestBed.resetTestingModule());

  const card = (el: HTMLElement) => el.querySelector<HTMLElement>('lx-gods-eye-around');

  async function openAt(source: AroundDataSource) {
    const page = await openGodsEye('/gods-eye', source);
    const tool = [...page.el.querySelectorAll('lx-gods-eye-area-tools button')].find((b) =>
      b.textContent?.includes('What is around here'),
    ) as HTMLButtonElement;
    tool.click();
    await page.stable();
    expect(page.map().drawing()).toBe(true);
    page.map().mapClicked.emit([0.2, 0.7]);
    await page.stable();
    return page;
  }

  it('offers the layers of things with their size and downloads nothing unasked', async () => {
    const source = new AroundDataSource();
    const { el, map } = await openAt(source);
    expect(map().drawing()).toBe(false);
    expect(card(el)?.textContent).toContain('as the crow flies');
    expect(card(el)?.textContent).toContain('Pharmacies');
    expect(card(el)?.textContent).toContain('Look up (1.4 MB)');
    expect(card(el)?.textContent).not.toContain('Fires');
    expect(card(el)?.textContent).not.toContain('Wells');
    expect(source.asked).toEqual([]);
  });

  it('lists the nearest once looked up, keeps the focus, and opens it on the map', async () => {
    const source = new AroundDataSource();
    const page = await openAt(source);
    const { el, stable, state } = page;
    document.body.append(el);
    const load = card(el)!.querySelector<HTMLButtonElement>('[data-load="xx-pharmacies"]')!;
    load.focus();
    load.click();
    await stable();
    expect(source.asked).toEqual(['xx-pharmacies']);
    expect(document.activeElement).toBe(load);
    load.click();
    expect(source.asked.length).toBe(1);
    source.answer.next(TEST_OVERLAY_FEATURES);
    await stable();
    await stable();
    const rows = card(el)!.querySelector<HTMLElement>('[data-testid="around-rows"]')!;
    expect(document.activeElement).toBe(rows);
    expect(rows.textContent).toContain('Hilltop');
    // 0.1° of latitude.
    expect(rows.textContent).toContain('11.1 km');
    // Listed, not switched on.
    expect(state(GodsEyeOverlays).activeOverlayIds()).toEqual([]);

    rows.querySelector<HTMLButtonElement>('button')!.click();
    await stable();
    expect(state(GodsEyeOverlays).activeOverlayIds()).toEqual(['xx-pharmacies']);
    expect(state(GodsEyeOverlays).selectedFeature()).toEqual({
      layerId: 'xx-pharmacies',
      featureId: 's1',
    });
    expect(card(el)).toBeNull();
    state(GodsEyeArea).openAround();
    await stable();
    expect(card(el)).not.toBeNull();
    el.remove();
  });

  it('says what a listed layer is known to lack', async () => {
    const source = new AroundDataSource();
    const { el, stable } = await openAt(source);
    vi.spyOn(TestBed.inject(ContentStore), 'view').mockReturnValue({
      text: (key) => (key === 'xx-pharmacies' ? 'Some are missing.' : ''),
      figures: [],
    });
    card(el)!.querySelector<HTMLButtonElement>('[data-load="xx-pharmacies"]')!.click();
    source.answer.next(TEST_OVERLAY_FEATURES);
    await stable();
    expect(card(el)!.querySelector('[data-testid="around-gap"]')?.textContent).toBe(
      'Pharmacies: Some are missing.',
    );
  });

  it('says that kinds hidden in the legend are listed too, only while some are', async () => {
    const source = new AroundDataSource();
    const { el, stable, state } = await openAt(source);
    const overlays = state(GodsEyeOverlays);
    const note = () => card(el)!.querySelector('[data-testid="around-hidden"]');
    overlays.toggleOverlay('xx-pharmacies', true);
    await stable();
    source.answer.next(TEST_OVERLAY_FEATURES);
    await stable();
    expect(card(el)?.textContent).toContain('Hilltop');
    expect(note()).toBeNull();
    const entry = overlays.overlayEntries().find((e) => e.info.id === 'xx-pharmacies')!;
    overlays.setKindShown(entry, 'synoptic', false);
    await stable();
    expect(note()?.textContent?.trim()).toBe('Includes kinds you have hidden in the legend.');
    expect(card(el)?.textContent).toContain('Hilltop');
    overlays.showAllKinds('xx-pharmacies');
    await stable();
    expect(note()).toBeNull();
  });

  it('says a layer that could not be loaded and tries again', async () => {
    const source = new AroundDataSource();
    const { el, stable } = await openAt(source);
    const load = () => card(el)!.querySelector<HTMLButtonElement>('[data-load="xx-pharmacies"]')!;
    load().click();
    source.answer.error(new Error('offline'));
    await stable();
    expect(card(el)!.querySelector('[role="alert"]')?.textContent).toContain('try again');
    source.answer = new Subject();
    load().click();
    expect(source.asked.length).toBe(2);
  });

  it('is closed and its point removed by Clear', async () => {
    const { el, stable, state } = await openAt(new AroundDataSource());
    state(GodsEyeArea).clear();
    await stable();
    expect(card(el)).toBeNull();
    expect(state(GodsEyeArea).hasDrawing()).toBe(false);
  });
});
