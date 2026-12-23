import { TestBed } from '@angular/core/testing';
import { map, Observable } from 'rxjs';
import { OverlayCollection } from '../../interfaces/catalog';
import { FakeDataSource, testCatalog, testOverlay } from '../../testing/fake-data-source';
import { OverlayDataSource, TiledOverlayDataSource } from '../../testing/gods-eye-overlay-data';
import { openGodsEye } from '../../testing/gods-eye-page';
import { GodsEyePanels } from './gods-eye-panels.service';
import { GodsEyeViewport } from './gods-eye-viewport.service';

// The layer panel's grouped overlay rows with their count in view (wave A, ADR-0073).

const list = (el: HTMLElement) => el.querySelector('lx-gods-eye-overlay-list') as HTMLElement;

describe("God's Eye overlay list", () => {
  afterEach(() => TestBed.resetTestingModule());

  it('groups the switches under their catalog category, with how many are on', async () => {
    const { el } = await openGodsEye('/gods-eye?overlays=xx-stations', new OverlayDataSource());
    const heads = list(el).querySelectorAll('h3.overlay-group-head');
    expect(heads.length).toBe(1);
    expect(heads[0].textContent).toContain('Environment');
    expect(heads[0].textContent).toContain('1 on');
    expect(list(el).querySelectorAll('section.overlay-group mat-slide-toggle').length).toBe(2);
  });

  it('says the date of the data, the source’s own or else the download’s', async () => {
    const own = testOverlay();
    const source = new FakeDataSource({
      ...testCatalog(),
      overlays: [
        { ...own, provenance: { ...own.provenance, sourceUpdatedAt: '2025-02-13T23:20:06.7' } },
        testOverlay({ id: 'xx-other', title: 'Other layer' }),
      ],
    });
    const { el } = await openGodsEye('/gods-eye', source);
    const dates = [...list(el).querySelectorAll('[data-testid="overlay-date"]')];
    expect(dates.map((d) => d.textContent)).toEqual(['as of 13 Feb 2025', 'downloaded 1 Jan 2026']);
  });

  it('says nothing of "on" while a group has no layer on', async () => {
    const { el } = await openGodsEye('/gods-eye', new OverlayDataSource());
    expect(list(el).querySelector('.overlay-group-on')).toBeNull();
  });

  it('orders the groups as the catalog orders its categories', async () => {
    const base = testCatalog();
    const source = new FakeDataSource({
      ...base,
      categories: [
        { id: 'other', name: 'Other things' },
        { id: 'environment', name: 'Environment' },
      ],
      overlays: [
        testOverlay(),
        testOverlay({ id: 'xx-other', title: 'Other layer', category: 'other' }),
      ],
    });
    const { el } = await openGodsEye('/gods-eye', source);
    const names = [...list(el).querySelectorAll('.overlay-group-name')].map((n) => n.textContent);
    expect(names).toEqual(['Other things', 'Environment']);
  });

  it('shows the count in view, the total, the period and the status on one line', async () => {
    const { el, state, stable } = await openGodsEye(
      '/gods-eye?overlays=xx-quakes',
      new OverlayDataSource(),
    );
    state(GodsEyeViewport).box.set([0, 0, 1, 1]);
    await stable();
    const meta = list(el).querySelector('.overlay-meta')!;
    expect(meta.textContent).toContain('2 in view');
    expect(meta.textContent).toContain('2 points');
    expect(meta.textContent).toContain('1973–2026');
    expect(meta.querySelector('lx-status-tag')?.textContent).toContain('Partial');
  });

  it('counts only the features in the view', async () => {
    const { el, state, stable } = await openGodsEye(
      '/gods-eye?overlays=xx-stations',
      new OverlayDataSource(),
    );
    state(GodsEyeViewport).box.set([0.5, 0, 1, 0.5]);
    await stable();
    expect(list(el).querySelector('.overlay-in-view')?.textContent).toBe('1 in view');
  });

  it('says a tiled layer is not counted, never 0', async () => {
    const { el, state, stable } = await openGodsEye(
      '/gods-eye?overlays=xx-areas',
      new TiledOverlayDataSource(),
    );
    state(GodsEyeViewport).box.set([0, 0, 1, 1]);
    await stable();
    const text = list(el).querySelector('.overlay-in-view')?.textContent;
    expect(text).toBe('not counted (map tiles)');
  });

  it('shows no count while the map has not reported its view', async () => {
    const { el } = await openGodsEye('/gods-eye?overlays=xx-stations', new OverlayDataSource());
    expect(list(el).querySelector('.overlay-in-view')).toBeNull();
  });

  /** Testland's layers of things the app has icons for: one stop is a tram's, the other of a kind without an icon. */
  class ThingsDataSource extends FakeDataSource {
    override overlay(id: string): Observable<OverlayCollection> {
      const kinds = ['tram', 'other-stop'];
      return super.overlay(id).pipe(
        map((file) => ({
          ...file,
          features: file.features.map((f, i) => ({
            ...f,
            properties: { ...f.properties, kind: kinds[i] },
          })),
        })),
      );
    }
  }
  const things = () =>
    new ThingsDataSource({
      ...testCatalog(),
      overlays: [
        testOverlay({ id: 'xx-hospitals', title: 'Hospitals', style: {} }),
        testOverlay({
          id: 'xx-stops',
          title: 'Stops',
          style: {
            colorBy: 'kind',
            categories: [
              { value: 'tram', label: 'Tram stop' },
              { value: 'other-stop', label: 'Another stop' },
            ],
          },
        }),
        testOverlay({
          id: 'xx-earthquakes',
          title: 'Earthquakes',
          properties: [{ id: 'meanTemp', name: 'Magnitude', kind: 'number', decimals: 1 }],
          style: { sizeBy: 'meanTemp', sizeDomain: [2.5, 8] },
        }),
      ],
    });

  it("draws the legend's points as the map does: a disc with the thing's icon, a dot without one", async () => {
    const { el } = await openGodsEye('/gods-eye?overlays=xx-hospitals,xx-stops', things());
    const legend = (title: string) =>
      [...list(el).querySelectorAll('.overlay-item')]
        .find((i) => i.textContent?.includes(title))!
        .querySelectorAll('.overlay-legend li, lx-kind-legend li');
    const [hospital] = legend('Hospitals');
    expect(hospital.querySelector('lx-map-marker lx-icon')).not.toBeNull();
    expect(hospital.querySelector('.swatch')).toBeNull();
    const [tram, other] = legend('Stops');
    expect(tram.querySelector('lx-map-marker lx-icon')).not.toBeNull();
    expect(other.querySelector('lx-map-marker')).not.toBeNull();
    expect(other.querySelector('lx-map-marker lx-icon')).toBeNull();
  });

  it('says that circles grow for their icon only where they do', async () => {
    const note = 'every circle is drawn larger';
    const grown = await openGodsEye('/gods-eye?overlays=xx-earthquakes', things());
    expect(list(grown.el).textContent).toContain(note);
    TestBed.resetTestingModule();
    const plain = await openGodsEye('/gods-eye?overlays=xx-quakes', new OverlayDataSource());
    expect(list(plain.el).querySelector('.overlay-legend.sizes')).not.toBeNull();
    expect(list(plain.el).textContent).not.toContain(note);
  });

  /** Testland's tiled areas, drawn from zoom 6 on, whose file holds an overview of its features. */
  const farTiles = () =>
    new FakeDataSource({
      ...testCatalog(),
      overlays: [
        testOverlay({
          id: 'xx-areas',
          title: 'Protected areas',
          geometry: 'polygon',
          featureCount: 71167,
          byteSize: 3_000_000,
          fileFeatureCount: 5,
          tiles: { path: 'a.pmtiles', layer: 'xx-areas', minZoom: 6, maxZoom: 10 },
        }),
        testOverlay(),
      ],
    });

  it('says to zoom in while a layer has no tiles at the zoom, once for screen readers', async () => {
    const { el, map, stable } = await openGodsEye(
      '/gods-eye?overlays=xx-areas,xx-stations',
      farTiles(),
    );
    const shown = () => list(el).querySelector('.overlay-zoom')?.textContent?.trim();
    const status = list(el).querySelector('[role="status"].lx-visually-hidden')!;
    expect(shown()).toBeUndefined();
    expect(status.textContent).toBe('');

    map().zoomChanged.emit(4.7);
    await stable();
    expect(shown()).toBe('Zoom in to see this layer');
    expect(list(el).querySelectorAll('.overlay-zoom').length).toBe(1);
    expect(status.textContent).toBe('Zoom in to see: Protected areas');

    // Another zoom step below the tiles changes nothing in the region, so nothing is said again.
    const changes: MutationRecord[] = [];
    const observer = new MutationObserver((records) => changes.push(...records));
    observer.observe(status, { childList: true, characterData: true, subtree: true });
    map().zoomChanged.emit(5.99);
    await stable();
    expect([...changes, ...observer.takeRecords()]).toEqual([]);
    observer.disconnect();

    map().zoomChanged.emit(6);
    await stable();
    expect(shown()).toBeUndefined();
    expect(status.textContent).toBe('');
  });

  it('says it on the map while the layer panel is closed, and in one place only', async () => {
    const { el, map, stable, state } = await openGodsEye('/gods-eye?overlays=xx-areas', farTiles());
    map().zoomChanged.emit(4.7);
    await stable();
    expect(el.querySelector('.zoom-note')).toBeNull();

    state(GodsEyePanels).setPanelOpen(false);
    await stable();
    const note = el.querySelector('.zoom-note')!;
    expect(note.textContent).toBe('Zoom in to see: Protected areas');
    expect(note.getAttribute('role')).toBe('status');
    map().zoomChanged.emit(6);
    await stable();
    expect(note.textContent).toBe('');
    state(GodsEyePanels).setPanelOpen(true); // the browser remembers it
  });

  it('says at the download that the file is not the whole layer, only where the catalog shows it', async () => {
    const { el } = await openGodsEye('/gods-eye?overlays=xx-areas,xx-stations', farTiles());
    const partial = list(el).querySelectorAll('.overlay-download .overlay-partial');
    expect(partial.length).toBe(1);
    expect(partial[0].textContent).toContain('not each of its features (71,167)');
  });

  it("loads and shows a layer's published notes when they are opened", async () => {
    const source = new OverlayDataSource();
    const details = vi.spyOn(source, 'catalogDetails');
    const { el, stable } = await openGodsEye('/gods-eye?overlays=xx-stations,xx-quakes', source);
    expect(details).not.toHaveBeenCalled();
    const [stations, quakes] = list(el).querySelectorAll('details.overlay-notes');
    stations.dispatchEvent(new Event('toggle'));
    await stable();
    expect(details).toHaveBeenCalledTimes(1);
    expect([...stations.querySelectorAll('li')].map((l) => l.textContent)).toEqual([
      'Computed by the test from daily values.',
    ]);
    expect(quakes.textContent).toContain('This layer has no notes.');
  });
});
