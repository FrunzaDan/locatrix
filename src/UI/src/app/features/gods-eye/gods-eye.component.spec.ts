import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { OverlayDataSource } from '../../testing/gods-eye-overlay-data';
import { openGodsEye, TwoLevelDataSource } from '../../testing/gods-eye-page';
import { PerYearDataSource } from '../../testing/per-year-data';
import { ChoroplethMapComponent } from '../../shared/map/choropleth-map/choropleth-map.component';
import { GodsEyeBasemap } from './gods-eye-basemap.service';
import { GodsEyeValues } from './gods-eye-values.service';
import { GodsEyeComponent } from './gods-eye.component';

// God's Eye page: the deep link, its echo, the level held while playing, link notices and the UX wave.

describe("God's Eye page", () => {
  it('opens the dossier of a deep-linked place with every indicator, rank and country value', async () => {
    const { el } = await openGodsEye('/gods-eye?place=XX1');
    const dossier = el.querySelector('[aria-label="Place details"]');
    expect(dossier?.querySelector('h2')?.textContent).toContain('North');
    expect(dossier?.textContent).toContain('100 people');
    expect(dossier?.textContent).toContain('2nd highest of 2');
    expect(dossier?.textContent).toContain('Testland: 300 people');
    expect(dossier?.textContent).toContain('Source: Test office');
  });

  it('shows the basemap only when the link names no layer (owner, 2026-12-16)', async () => {
    const { el, router } = await openGodsEye('/gods-eye');
    expect(router.parseUrl(router.url).queryParamMap.get('layer')).toBe('none');
    expect(el.querySelector('lx-map-legend')).toBeNull();
  });

  it('writes the full state to the URL once the data has loaded', async () => {
    const { router } = await openGodsEye('/gods-eye?layer=xx-population/population&place=XX2');
    const params = router.parseUrl(router.url).queryParamMap;
    expect(params.get('layer')).toBe('xx-population/population');
    expect(params.get('period')).toBe('2024');
    expect(params.get('place')).toBe('XX2');
  });

  it('drops an unknown place instead of showing an empty dossier', async () => {
    const { el, router } = await openGodsEye('/gods-eye?place=NOPE');
    expect(el.querySelector('[aria-label="Place details"]')).toBeNull();
    expect(router.parseUrl(router.url).queryParamMap.get('place')).toBeNull();
  });

  it('loads only the shown year of a dataset published per year, and the dossier’s latest values', async () => {
    const source = new PerYearDataSource();
    const { el, map } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&place=XX1',
      source,
    );
    // The map shows 2024, where North has no value; the dossier searches back to North's latest value, 2023.
    expect([...map().values().entries()]).toEqual([['XX2', 200]]);
    const dossier = el.querySelector('[aria-label="Place details"]');
    expect(dossier?.textContent).toContain('95 people');
    expect([...new Set(source.fetchedYears)].sort()).toEqual(['2023', '2024']);
  });

  it('loads the linked year of a dataset published per year', async () => {
    const source = new PerYearDataSource();
    const { map, router } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&period=2022',
      source,
    );
    expect(router.parseUrl(router.url).queryParamMap.get('period')).toBe('2022');
    expect(map().values().get('XX1')).toBe(90);
    expect(source.fetchedYears).toEqual(['2022']);
  });

  it('can show the basemap only', async () => {
    const { el, router } = await openGodsEye('/gods-eye?layer=none');
    expect(router.parseUrl(router.url).queryParamMap.get('layer')).toBe('none');
    expect(el.textContent).not.toContain('Period');
    expect(el.querySelector('lx-map-legend')).toBeNull();
  });
});

describe("God's Eye URL echo and the level held while playing", () => {
  const legend = (el: HTMLElement) => el.querySelector('.layers lx-map-legend')?.textContent ?? '';
  const held = (el: HTMLElement) => el.querySelector('.level-held')?.textContent?.trim() ?? null;
  /** The player says a play started or stopped, as `playingChange` does. */
  const playing = (page: GodsEyeComponent, on: boolean) =>
    (page as unknown as { onPlaying(on: boolean): void }).onPlaying(on);
  const zoomTo = (map: ChoroplethMapComponent, zoom: number) =>
    map.viewChanged.emit({ center: [0.5, 0.5], zoom, pitch: 0, bearing: 0 });

  /** Records each navigation the page starts, so a test can let the router hand one back late. */
  function navigations(router: Router): Promise<boolean>[] {
    const started: Promise<boolean>[] = [];
    const navigate = router.navigate.bind(router);
    vi.spyOn(router, 'navigate').mockImplementation((...args) => {
      const done = navigate(...args);
      started.push(done);
      return done;
    });
    return started;
  }

  it('keeps a place chosen while the router hands back the one chosen just before (N then P)', async () => {
    const { el, router, map, detect, stable } = await openGodsEye('/gods-eye');
    const started = navigations(router);
    map().placeRequested.emit('XX1');
    detect(); // writes place=XX1
    expect(started.length).toBe(1);
    map().placeRequested.emit('XX2'); // quicker than the router
    await started[0]; // the echo of place=XX1
    await stable();
    await stable();
    expect(router.parseUrl(router.url).queryParamMap.get('place')).toBe('XX2');
    expect(el.querySelector('[aria-label="Place details"] h2')?.textContent).toContain('South');
  });

  it('keeps the period shown next while the router hands back the one before', async () => {
    const { router, map, detect, stable, state } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&period=2022',
      new PerYearDataSource(),
    );
    const started = navigations(router);
    const period = state(GodsEyeValues).selectedPeriod;
    period.set('2023'); // the player's frame
    detect(); // writes period=2023
    expect(started.length).toBe(1);
    period.set('2024'); // the next frame, quicker than the router
    await started[0]; // the echo of period=2023
    await stable();
    await stable();
    expect(router.parseUrl(router.url).queryParamMap.get('period')).toBe('2024');
    expect(map().values().get('XX2')).toBe(200);
  });

  it('follows a link from outside the page, which is no echo', async () => {
    const { el, router, map, stable } = await openGodsEye('/gods-eye?place=XX1');
    map().placeRequested.emit('XX2');
    await stable();
    await router.navigateByUrl('/gods-eye?place=XX1');
    await stable();
    expect(el.querySelector('[aria-label="Place details"] h2')?.textContent).toContain('North');
  });

  it('holds the level while a play runs, says so when zoomed past it, and lets it go on pause', async () => {
    const { el, map, stable, page } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&view=0.5,0.5,6',
      new TwoLevelDataSource(),
    );
    expect(legend(el)).toContain('by region');
    playing(page(), true);
    zoomTo(map(), 9);
    await stable();
    expect(legend(el)).toContain('by region');
    expect(held(el)).toBe(
      'The map stays by region while it plays; pause or stop to see it by municipality.',
    );
    expect(el.querySelector('.layers')?.textContent).not.toContain('Zoom in');

    playing(page(), false);
    await stable();
    await stable();
    expect(legend(el)).toContain('by municipality');
    expect(held(el)).toBeNull();
  });

  it('lets the level go when a place of another level is chosen (a manual level change)', async () => {
    const { el, map, stable, page } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&view=0.5,0.5,6',
      new TwoLevelDataSource(),
    );
    playing(page(), true);
    zoomTo(map(), 9);
    await stable();
    map().entitySelected.emit('XX1'); // a place of the level held: still held
    await stable();
    expect(legend(el)).toContain('by region');
    map().placeRequested.emit('XX_11');
    await stable();
    await stable();
    expect(legend(el)).toContain('by municipality');
    expect(held(el)).toBeNull();
  });
});

describe("God's Eye link notices", () => {
  const notice = (el: HTMLElement) => el.querySelector('lx-link-notice [role="status"]');

  it('shows no notice for a link it can use', async () => {
    const { el } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&period=2024&place=XX1',
    );
    expect(notice(el)).toBeNull();
  });

  it('says which parts of the link were not used and what is shown instead', async () => {
    const { el } = await openGodsEye(
      '/gods-eye?layer=nope/gone&place=NOPE&basemap=moon&opacity=abc&view=a,b&borders=maybe',
    );
    const text = notice(el)?.textContent ?? '';
    expect(text).toContain('Parts of this link could not be used.');
    expect(text).toContain('“nope/gone” is not a layer of this map; showing no layer.');
    expect(text).toContain('“NOPE” is not a place on this map.');
    expect(text).toContain('“moon” is not a basemap; showing');
    expect(text).toContain('“abc” is not an opacity between 0.1 and 1; using 0.2.');
    expect(text).toContain('“a,b” is not a map view');
    expect(text).toContain('“maybe” is not a borders setting (0 or 1); borders are shown.');
  });

  it('reports a period the layer has no values for', async () => {
    const { el } = await openGodsEye('/gods-eye?layer=xx-population/population&period=1900');
    expect(notice(el)?.textContent).toContain('Population has no values for “1900”; showing 2024.');
  });

  it('reports unknown overlays, measures and features, and hides on dismiss', async () => {
    const { el, stable } = await openGodsEye(
      '/gods-eye?overlays=xx-stations,nope&measures=xx-stations:bogus&feature=xx-quakes/q1',
      new OverlayDataSource(),
    );
    const text = notice(el)?.textContent ?? '';
    expect(text).toContain('“nope” is not an overlay of this map; left out.');
    expect(text).toContain('“xx-stations:bogus” is not a measure of an overlay shown; left out.');
    expect(text).toContain('“xx-quakes/q1” is not a feature of an overlay shown on this map.');
    el.querySelector<HTMLButtonElement>('lx-link-notice button[aria-label="Dismiss"]')!.click();
    await stable();
    expect(notice(el)).toBeNull();
  });
});

describe("God's Eye UX wave", () => {
  afterEach(() => sessionStorage.clear());

  it('fills at 20 % by default and keeps an older link’s 0.4', async () => {
    const first = await openGodsEye('/gods-eye?layer=xx-population/population');
    expect(first.map().fillOpacity()).toBe(0.2);
    expect(first.router.parseUrl(first.router.url).queryParamMap.get('opacity')).toBeNull();
    TestBed.resetTestingModule();
    const old = await openGodsEye('/gods-eye?layer=xx-population/population&opacity=0.4');
    expect(old.map().fillOpacity()).toBe(0.4);
    expect(old.router.parseUrl(old.router.url).queryParamMap.get('opacity')).toBe('0.4');
  });

  it('previews a dragged opacity on the map once per frame and writes the link on release', async () => {
    const { map, state, stable, router } = await openGodsEye(
      '/gods-eye?layer=xx-population/population',
    );
    const ui = state(GodsEyeBasemap);
    ui.previewOpacity(0.5);
    ui.previewOpacity(0.6);
    await new Promise((r) => requestAnimationFrame(r));
    await stable();
    expect(map().fillOpacity()).toBe(0.6);
    expect(router.parseUrl(router.url).queryParamMap.get('opacity')).toBeNull();
    ui.commitOpacity(0.65);
    await stable();
    await stable();
    expect(map().fillOpacity()).toBe(0.65);
    expect(router.parseUrl(router.url).queryParamMap.get('opacity')).toBe('0.65');
  });

  it('shows the fill indicator’s source line and opens it in Explore at the same level and period', async () => {
    const { el } = await openGodsEye('/gods-eye?layer=xx-population/population&period=2024');
    const box = el.querySelector('.layer-source')!;
    expect(box.querySelector('lx-source-chip')?.textContent).toContain('Source:');
    const explore = box.querySelector<HTMLAnchorElement>('a.open-explore')!;
    expect(explore.textContent?.replace(/\s+/g, ' ').trim()).toMatch(/^Open .+ in Explore$/);
    const href = explore.getAttribute('href') ?? '';
    expect(href).toContain('/explore?dataset=xx-population&indicator=population');
    expect(href).toContain('period=2024');
  });

  it('hides the layer panel on its key and remembers it for the session', async () => {
    const { el, page, stable } = await openGodsEye('/gods-eye?layer=xx-population/population');
    expect(el.querySelector('.layers')).not.toBeNull();
    (page() as unknown as { onMapKey(k: string): void }).onMapKey('h');
    await stable();
    expect(el.querySelector('.open-panel')).not.toBeNull();
    expect(sessionStorage.getItem('lx-gods-eye-panel')).toBe('hidden');
    TestBed.resetTestingModule();
    const again = await openGodsEye('/gods-eye?layer=xx-population/population');
    expect(again.el.querySelector('.open-panel')).not.toBeNull();
    (again.page() as unknown as { onMapKey(k: string): void }).onMapKey('h');
    await again.stable();
    expect(sessionStorage.getItem('lx-gods-eye-panel')).toBeNull();
  });

  it('lists the panel key with the map’s keys and hands the legend highlight to the map', async () => {
    const { map, page, stable } = await openGodsEye('/gods-eye?layer=xx-population/population');
    expect(
      map()
        .extraKeys()
        .map((k) => k.keys[0]),
    ).toContain('h');
    expect(map().resetView()).toBe(true);
    (page() as unknown as { legendHighlight: { set(v: unknown): void } }).legendHighlight.set({
      kind: 'class',
      index: 0,
    });
    await stable();
    expect(map().highlight()).toEqual({ kind: 'class', index: 0 });
  });
});
