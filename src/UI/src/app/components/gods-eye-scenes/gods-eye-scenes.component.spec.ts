import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Catalog, SceneInfo } from '../../interfaces/catalog';
import { FakeDataSource, testCatalog, testOverlay } from '../../testing/fake-data-source';
import { provideFakeData } from '../../testing/fake-data-source';
import { LocatrixDataSource } from '../../services/data-source.service';
import { GodsEyeComponent } from '../gods-eye/gods-eye.component';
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
      page: () => harness.routeDebugElement!.componentInstance as GodsEyeComponent,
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

  it('leaves the scene when a layer changes, and keeps the layers on "Leave scene"', async () => {
    const { el, stable, query, page } = await open(
      '/gods-eye?layer=xx-population/population&period=2024&overlays=xx-stations&measures=xx-stations:meanTemp&scene=stations-and-people',
    );
    expect(query().get('scene')).toBe('stations-and-people');
    expect(el.querySelector('[data-testid="scene-banner"]')).not.toBeNull();

    (page() as unknown as { toggleOverlay(id: string, on: boolean): void }).toggleOverlay(
      'xx-stations',
      false,
    );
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

  it('says when the link names a scene the map does not have', async () => {
    const { el, query } = await open('/gods-eye?scene=nope');
    expect(el.textContent).toContain('“nope” is not a scene of this map');
    expect(query().get('scene')).toBeNull();
  });
});
