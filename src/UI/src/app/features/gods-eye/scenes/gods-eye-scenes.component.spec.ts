import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { ApplicationRef, ProviderToken } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { concat, defer, Observable, Subject } from 'rxjs';
import { Catalog, SceneInfo } from '../../../interfaces/catalog';
import { ObservationsArtifact } from '../../../interfaces/observations';
import { FakeDataSource, testCatalog, testOverlay } from '../../../testing/fake-data-source';
import { provideFakeData } from '../../../testing/fake-data-source';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { GodsEyeCamera } from '../gods-eye-camera.service';
import { GodsEyeComponent } from '../gods-eye.component';
import { GodsEyeLayerChoice } from '../gods-eye-layer-choice.service';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { GodsEyePins } from '../pins/gods-eye-pins.service';
import { GodsEyeScenesComponent } from './gods-eye-scenes.component';

const scene: SceneInfo = {
  id: 'stations-and-people',
  countryCode: 'XX',
  title: 'Stations and people',
  question: 'Where do people live far from a station?',
  lookFor: 'Dark regions without a point.',
  caveats: ['Population is for 2023; the stations for 2025.'],
  view: {
    level: 'nuts3',
    fill: { datasetId: 'xx-population', indicatorId: 'population', period: '2024' },
    overlays: ['xx-stations'],
    measures: [{ overlayId: 'xx-stations', property: 'meanTemp' }],
  },
  scatter: {
    x: { datasetId: 'xx-population', indicatorId: 'population', period: '2023' },
    y: { datasetId: 'xx-population', indicatorId: 'population', period: '2024' },
    level: 'nuts3',
  },
};
const plain: SceneInfo = {
  ...scene,
  id: 'plain',
  title: 'Plain',
  question: 'What?',
  view: { level: 'nuts3', fill: scene.view.fill },
  scatter: undefined,
};

describe('GodsEyeScenesComponent', () => {
  function render(active: SceneInfo | null) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(GodsEyeScenesComponent);
    fixture.componentRef.setInput('scenes', [scene, plain]);
    fixture.componentRef.setInput('active', active);
    fixture.detectChanges();
    return fixture;
  }

  it('lists each scene as a button with its title and question, and opens one on click', () => {
    const fixture = render(null);
    const root = fixture.nativeElement as HTMLElement;
    const cards = root.querySelectorAll<HTMLButtonElement>('button.scene-card');
    expect(cards.length).toBe(2);
    expect(cards[0].textContent).toContain('Stations and people');
    expect(cards[0].textContent).toContain('Where do people live far from a station?');
    expect(root.querySelector('[data-testid="scene-banner"]')).toBeNull();
    const opened: SceneInfo[] = [];
    fixture.componentInstance.opened.subscribe((s) => opened.push(s));
    cards[1].click();
    expect(opened.map((s) => s.id)).toEqual(['plain']);
  });

  it('shows the open scene’s banner, its look-for and caveats on expand, the scatter link and Leave', () => {
    const fixture = render(scene);
    const root = fixture.nativeElement as HTMLElement;
    const banner = root.querySelector<HTMLElement>('[data-testid="scene-banner"]')!;
    expect(banner.textContent).toContain('Scene:');
    expect(banner.textContent).toContain('Stations and people');
    expect(banner.textContent).toContain('Where do people live far from a station?');
    expect(banner.textContent).not.toContain('Population is for 2023');
    expect(root.querySelector('button.scene-card[aria-current="true"]')?.textContent).toContain(
      'Stations and people',
    );

    const more = banner.querySelector<HTMLButtonElement>('button.scene-more')!;
    expect(more.getAttribute('aria-expanded')).toBe('false');
    more.click();
    fixture.detectChanges();
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(banner.textContent).toContain('Dark regions without a point.');
    expect(banner.textContent).toContain('Population is for 2023; the stations for 2025.');

    const link = banner.querySelector<HTMLAnchorElement>('a.scene-scatter')!;
    const href = decodeURIComponent(link.getAttribute('href') ?? '');
    expect(href).toContain('/analytics?tab=correlation');
    expect(href).toContain('x=xx-population/population&xperiod=2023');
    expect(href).toContain('y=xx-population/population&yperiod=2024&level=nuts3');

    let left = 0;
    fixture.componentInstance.left.subscribe(() => left++);
    banner.querySelector<HTMLButtonElement>('button.scene-leave')!.click();
    expect(left).toBe(1);
  });

  it('moves the focus to the card of the scene left, not to the top of the page', async () => {
    const fixture = render(scene);
    const root = fixture.nativeElement as HTMLElement;
    // The page closes the scene on "Leave scene", so the banner with the button pressed goes.
    fixture.componentInstance.left.subscribe(() => fixture.componentRef.setInput('active', null));
    const leave = root.querySelector<HTMLButtonElement>('button.scene-leave')!;
    leave.focus();
    leave.click();
    await fixture.whenStable();
    expect(root.querySelector('[data-testid="scene-banner"]')).toBeNull();
    const card = root.querySelector<HTMLButtonElement>('button.scene-card')!;
    expect(document.activeElement).toBe(card);
    expect(card.getAttribute('aria-current')).toBeNull();
  });

  it('says why the map is where it is, with the way back to the whole country', () => {
    const fixture = render(scene);
    const root = fixture.nativeElement as HTMLElement;
    const line = () => root.querySelector('[data-testid="scene-frame"]')!;
    expect(line().getAttribute('role')).toBe('status');
    expect(line().textContent).toBe('');
    expect(root.querySelector('button.scene-country')).toBeNull();
    fixture.componentRef.setInput('frame', 'Framed on North.');
    fixture.detectChanges();
    expect(line().textContent).toBe('Framed on North.');
    let asked = 0;
    fixture.componentInstance.country.subscribe(() => asked++);
    root.querySelector<HTMLButtonElement>('button.scene-country')!.click();
    expect(asked).toBe(1);
  });

  it('offers no scatter for a scene without one', () => {
    const root = render(plain).nativeElement as HTMLElement;
    expect(root.querySelector('a.scene-scatter')).toBeNull();
  });
});

describe("God's Eye scenes", () => {
  function catalog(): Catalog {
    const base = testCatalog();
    const stations = testOverlay();
    return {
      ...base,
      overlays: [{ ...stations, style: { ...stations.style, measures: ['meanTemp'] } }],
      scenes: [scene, plain],
    };
  }

  async function open(url: string) {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new FakeDataSource(catalog()) },
        provideRouter(
          [{ path: 'gods-eye', component: GodsEyeComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, GodsEyeComponent);
    const stable = async () => {
      for (let i = 0; i < 3; i++) {
        await harness.fixture.whenStable();
        harness.detectChanges();
      }
    };
    await stable();
    const router = TestBed.inject(Router);
    return {
      el: harness.routeNativeElement as HTMLElement,
      router,
      stable,
      query: () => router.parseUrl(router.url).queryParamMap,
      /** One of the page's feature-local services. */
      state: <T>(service: ProviderToken<T>): T => harness.routeDebugElement!.injector.get(service),
    };
  }

  it('opens a scene from its card: its layers and scene= in the link, and its banner', async () => {
    const { el, stable, query } = await open('/gods-eye?layer=none');
    el.querySelector<HTMLButtonElement>('button.scene-card')!.click();
    await stable();
    expect(query().get('scene')).toBe('stations-and-people');
    expect(query().get('layer')).toBe('xx-population/population');
    expect(query().get('period')).toBe('2024');
    expect(query().get('overlays')).toBe('xx-stations');
    expect(query().get('measures')).toBe('xx-stations:meanTemp');
    expect(el.querySelector('[data-testid="scene-banner"]')?.textContent).toContain(
      'Stations and people',
    );
  });

  it('shows the banner in the click’s own frame, before the router hands the link back', async () => {
    const { el, stable, query } = await open('/gods-eye?layer=none');
    el.querySelector<HTMLButtonElement>('button.scene-card')!.click();
    // One change detection, no waiting for the navigation.
    TestBed.inject(ApplicationRef).tick();
    expect(el.querySelector('[data-testid="scene-banner"]')?.textContent).toContain(
      'Stations and people',
    );
    await stable();
    expect(query().get('scene')).toBe('stations-and-people');
  });

  it('stays left when "Leave scene" is pressed before the scene’s link lands', async () => {
    const { el, stable, query } = await open('/gods-eye?layer=none');
    el.querySelector<HTMLButtonElement>('button.scene-card')!.click();
    TestBed.inject(ApplicationRef).tick();
    el.querySelector<HTMLButtonElement>('button.scene-leave')!.click();
    await stable();
    await stable();
    expect(el.querySelector('[data-testid="scene-banner"]')).toBeNull();
    expect(query().get('scene')).toBeNull();
    // The map goes back to how it was before the scene.
    expect(query().get('layer')).toBe('none');
    expect(query().get('overlays')).toBeNull();
  });

  it('leaves the scene when a layer changes, and "Leave scene" goes back to the map before the scene', async () => {
    const { el, stable, query, state } = await open(
      '/gods-eye?layer=xx-population/population&period=2024&overlays=xx-stations&measures=xx-stations:meanTemp&scene=stations-and-people',
    );
    expect(query().get('scene')).toBe('stations-and-people');
    expect(el.querySelector('[data-testid="scene-banner"]')).not.toBeNull();

    state(GodsEyeOverlays).toggleOverlay('xx-stations', false);
    await stable();
    expect(query().get('scene')).toBeNull();
    expect(query().get('overlays')).toBeNull();
    expect(el.querySelector('[data-testid="scene-banner"]')).toBeNull();

    el.querySelectorAll<HTMLButtonElement>('button.scene-card')[1].click();
    await stable();
    expect(query().get('scene')).toBe('plain');
    expect(query().get('overlays')).toBeNull();
    el.querySelector<HTMLButtonElement>('button.scene-leave')!.click();
    await stable();
    expect(query().get('scene')).toBeNull();
    expect(query().get('layer')).toBe('xx-population/population');
    expect(query().get('period')).toBe('2024');
    expect(el.querySelector('[data-testid="scene-banner"]')).toBeNull();
  });

  it('keeps the pins and the drawn area when the scene is left', async () => {
    const { el, stable, query, state } = await open(
      '/gods-eye?layer=xx-population/population&period=2024&scene=plain&pins=p:XX1&area=c:0.5,0.5,10',
    );
    state(GodsEyePins).toggle({ kind: 'place', id: 'XX2' });
    await stable();
    el.querySelector<HTMLButtonElement>('button.scene-leave')!.click();
    await stable();
    expect(query().get('scene')).toBeNull();
    expect(query().get('layer')).toBe('none');
    expect(query().get('pins')).toBe('p:XX1,p:XX2');
    expect(query().get('area')).toBe('c:0.5,0.5,10');
  });

  it('leaves to the map before the scene last opened, not before one left with Back', async () => {
    const { el, stable, query, state } = await open('/gods-eye?layer=none');
    const cards = () => el.querySelectorAll<HTMLButtonElement>('button.scene-card');
    cards()[0].click();
    await stable();
    // Back lands on the link without the scene.
    await TestBed.inject(Router).navigateByUrl('/gods-eye?layer=none');
    await stable();
    state(GodsEyeLayerChoice).setLayer('xx-population/population');
    await stable();
    cards()[1].click();
    await stable();
    el.querySelector<HTMLButtonElement>('button.scene-leave')!.click();
    await stable();
    expect(query().get('scene')).toBeNull();
    expect(query().get('layer')).toBe('xx-population/population');
  });

  /** Observations held back until `release` emits: the page is not ready meanwhile, as on a slow network. */
  class SlowDataSource extends FakeDataSource {
    readonly release = new Subject<void>();
    private released = false;
    override observations(datasetId: string): Observable<ObservationsArtifact> {
      const data = super.observations(datasetId);
      return defer(() =>
        this.released
          ? data
          : concat(
              new Observable<never>((s) => {
                const sub = this.release.subscribe(() => {
                  this.released = true;
                  s.complete();
                });
                return () => sub.unsubscribe();
              }),
              data,
            ),
      );
    }
  }

  /** The page on a slow network: it has written its own link once (it drops `borders=1`), its data held back. */
  async function openSlow() {
    const source = new SlowDataSource(catalog());
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        provideLocationMocks(),
        { provide: LocatrixDataSource, useValue: source },
        provideRouter(
          [{ path: 'gods-eye', component: GodsEyeComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    // Back and forward reach the router, as in the app (bootstrap sets this up there).
    TestBed.inject(Router).setUpLocationChangeListener();
    await harness.navigateByUrl('/gods-eye?layer=none&borders=1', GodsEyeComponent);
    // Not whenStable(): a held resource is a pending task, so it would not settle while the data is held back.
    const settle = async () => {
      for (let i = 0; i < 6; i++) {
        await new Promise((r) => setTimeout(r, 10));
        harness.detectChanges();
      }
    };
    await settle();
    const router = TestBed.inject(Router);
    const query = () => router.parseUrl(router.url).queryParamMap;
    expect(query().get('borders')).toBeNull();
    expect(query().get('layer')).toBe('none');
    return {
      source,
      settle,
      query,
      el: harness.routeNativeElement as HTMLElement,
      state: <T>(service: ProviderToken<T>): T => harness.routeDebugElement!.injector.get(service),
    };
  }

  it('shows only the layers of a second scene opened while the first still loads', async () => {
    const { source, settle, query, el } = await openSlow();
    const cards = () => el.querySelectorAll<HTMLButtonElement>('button.scene-card');
    cards()[0].click(); // with stations; its data is still loading
    await settle();
    expect(query().get('scene')).toBe('stations-and-people');
    expect(query().get('overlays')).toBe('xx-stations');

    cards()[1].click(); // plain: no overlay
    await settle();
    source.release.next();
    await settle();
    await settle();

    expect(query().get('scene')).toBe('plain');
    expect(el.querySelector('[data-testid="scene-banner"]')?.textContent).toContain('Plain');
    expect(query().get('overlays')).toBeNull();
    expect(query().get('measures')).toBeNull();
  });

  it('goes back to the view before a scene when Back is pressed while the scene still loads', async () => {
    const { source, settle, query, el, state } = await openSlow();
    el.querySelector<HTMLButtonElement>('button.scene-card')!.click();
    await settle();
    expect(query().get('scene')).toBe('stations-and-people');

    const shown = vi.spyOn(state(GodsEyeCamera), 'showLinked');
    TestBed.inject(Location).back();
    await settle();
    source.release.next();
    await settle();
    await settle();

    // The camera goes back too.
    expect(shown).toHaveBeenCalledTimes(1);
    expect(shown.mock.lastCall?.[0]).toEqual({ layer: 'none' });
    expect(query().get('scene')).toBeNull();
    expect(query().get('layer')).toBe('none');
    expect(query().get('overlays')).toBeNull();
    expect(el.querySelector('[data-testid="scene-banner"]')).toBeNull();
  });

  it('goes back to the view before a link followed while its data still loads', async () => {
    const { source, settle, query } = await openSlow();
    // A link from outside (a search result, another page), not this page's write: the page waits for its data.
    await TestBed.inject(Router).navigateByUrl('/gods-eye?layer=xx-population/population');
    await settle();
    expect(query().get('layer')).toBe('xx-population/population');

    // Back lands on the values the page wrote last; it is still no echo of that write.
    TestBed.inject(Location).back();
    await settle();
    source.release.next();
    await settle();
    await settle();

    expect(query().get('layer')).toBe('none');
  });

  it('says when the link names a scene the map does not have', async () => {
    const { el, query } = await open('/gods-eye?scene=nope');
    expect(el.textContent).toContain('“nope” is not a scene of this map');
    expect(query().get('scene')).toBeNull();
  });
});
