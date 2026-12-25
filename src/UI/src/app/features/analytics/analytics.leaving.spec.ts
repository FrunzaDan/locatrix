import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { first, Observable, of, Subject, switchMap } from 'rxjs';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { Catalog } from '../../interfaces/catalog';
import { FakeDataSource, provideFakeData } from '../../testing/fake-data-source';
import { AnalyticsComponent } from './analytics.component';

@Component({ template: '' })
class StartPageComponent {}

/** A catalog that arrives only when the test says so: the page writes its address after that. */
class LateCatalog extends FakeDataSource {
  readonly arrive = new Subject<void>();

  override catalog(): Observable<Catalog> {
    return this.arrive.pipe(
      first(),
      switchMap(() => super.catalog()),
    );
  }
}

describe('Analytics on the way to another page', () => {
  // jsdom has no ResizeObserver, and the page asks for one.
  beforeAll(() =>
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    ),
  );
  afterAll(() => vi.unstubAllGlobals());

  /** The page opened from a start page that, once left, waits for `allow` before it opens again. */
  async function openFromStart() {
    const source = new LateCatalog();
    const allow = new Subject<boolean>();
    let visits = 0;
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: source },
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
        provideRouter(
          [
            {
              path: 'start',
              component: StartPageComponent,
              canActivate: [() => (visits++ === 0 ? of(true) : allow.pipe(first()))],
            },
            { path: 'analytics', component: AnalyticsComponent },
          ],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create('/start');
    await harness.navigateByUrl('/analytics', AnalyticsComponent);
    const router = TestBed.inject(Router);
    // The harness opens no first page through the router, which would listen for Back from then on.
    router.setUpLocationChangeListener();
    // Not whenStable: it would wait for the navigation the test holds.
    const settle = async () => {
      for (let i = 0; i < 5; i++) {
        await new Promise((resolve) => setTimeout(resolve));
        harness.detectChanges();
      }
    };
    return { source, allow, router, settle, location: TestBed.inject(Location) };
  }

  it('goes Back although the data arrives on the way', async () => {
    const { source, allow, router, settle, location } = await openFromStart();
    location.back();
    await vi.waitFor(() => expect(router.currentNavigation()).not.toBeNull());
    source.arrive.next();
    await settle();
    expect(location.path()).toBe('/start');
    allow.next(true);
    await settle();
    expect(router.url).toBe('/start');
    expect(location.path()).toBe('/start');
  });

  it('writes its address after all when the visitor stays', async () => {
    const { source, allow, router, settle } = await openFromStart();
    const before = router.url;
    const leave = router.navigateByUrl('/start');
    await vi.waitFor(() => expect(router.currentNavigation()).not.toBeNull());
    source.arrive.next();
    await settle();
    expect(router.url).toBe(before);
    allow.next(false);
    await leave;
    await settle();
    expect(router.url).toMatch(/^\/analytics\?/);
    expect(router.url).not.toBe(before);
  });
});
