import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  ActivationEnd,
  Event,
  NavigationSkipped,
  NavigationSkippedCode,
  Router,
} from '@angular/router';
import { Subject } from 'rxjs';
import { MAX_WAIT_MS, NAME_ATTRIBUTE, RouteNode } from './view-transition';
import { TransitionHandle, ViewTransitionService } from './view-transition.service';

const PLACE = { path: 'places/:id' };
const DASHBOARD = { path: 'dashboard' };

function route(config: unknown, ...path: string[]): RouteNode {
  return {
    url: [],
    routeConfig: null,
    firstChild: { url: path.map((p) => ({ path: p })), routeConfig: config, firstChild: null },
  };
}

/** A view transition whose promises the test settles. */
function fakeTransition() {
  let drawn!: () => void;
  let finish!: () => void;
  const handle = {
    skipTransition: vi.fn(),
    updateCallbackDone: new Promise<void>((r) => (drawn = r)),
    finished: new Promise<void>((r) => (finish = r)),
  };
  return {
    handle: handle as TransitionHandle & { skipTransition: ReturnType<typeof vi.fn> },
    drawn,
    finish,
  };
}

const nameOf = (el: HTMLElement) => el.getAttribute(NAME_ATTRIBUTE);
const captured = () => new ActivationEnd({} as ActivatedRouteSnapshot);

describe('ViewTransitionService', () => {
  let events: Subject<Event>;
  let service: ViewTransitionService;
  let a: HTMLElement;
  let b: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    events = new Subject<Event>();
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { events } }] });
    service = TestBed.inject(ViewTransitionService);
    a = document.createElement('a');
    b = document.createElement('a');
  });
  afterEach(() => vi.useRealTimers());

  it('names only the last pressed link, until the old page is captured', () => {
    service.markSource(a, 'lx-title-places-A');
    service.markSource(b, 'lx-title-places-B');
    expect(nameOf(a)).toBeNull();
    expect(nameOf(b)).toBe('lx-title-places-B');
    events.next(captured());
    expect(nameOf(b)).toBeNull();
  });

  it('lets a pressed link go when no navigation follows', () => {
    service.markSource(a, 'lx-title-places-A');
    events.next(
      new NavigationSkipped(1, '/x', 'same', NavigationSkippedCode.IgnoredSameUrlNavigation),
    );
    expect(nameOf(a)).toBeNull();
    service.markSource(a, 'lx-title-places-A');
    vi.advanceTimersByTime(3000);
    expect(nameOf(a)).toBeNull();
  });

  it('skips a query-only change at once and lets the link go', () => {
    const t = fakeTransition();
    service.markSource(a, 'lx-title-places-A');
    service.begin(t.handle, route(PLACE, 'places', 'A'), route(PLACE, 'places', 'A'));
    expect(t.handle.skipTransition).toHaveBeenCalled();
    expect(nameOf(a)).toBeNull();
  });

  it('offers the page left to one link on the next page, then takes it back at the end', async () => {
    const t = fakeTransition();
    service.begin(t.handle, route(PLACE, 'places', 'B'), route(DASHBOARD, 'dashboard'));
    // Not before the old page is captured: its own title holds that name.
    expect(service.returning()).toBeNull();
    expect(service.claim(a, 'lx-title-places-B')).toBe(false);
    events.next(captured());
    expect(service.returning()).toBe('lx-title-places-B');
    expect(service.claim(a, 'lx-title-places-B')).toBe(true);
    expect(service.claim(b, 'lx-title-places-B')).toBe(false);
    expect(service.claim(b, 'lx-title-places-C')).toBe(false);
    expect(nameOf(a)).toBe('lx-title-places-B');
    expect(nameOf(b)).toBeNull();
    t.finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(nameOf(a)).toBeNull();
    expect(service.returning()).toBeNull();
  });

  it('tells the next page which name is coming in while the transition runs', async () => {
    const t = fakeTransition();
    service.markSource(a, 'lx-title-places-A');
    service.begin(t.handle, route(DASHBOARD, 'dashboard'), route(PLACE, 'places', 'A'));
    expect(service.incoming()).toBe('lx-title-places-A');
    t.finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(service.incoming()).toBeNull();
  });

  it('names same-page elements only from one place to another', async () => {
    service.registerSamePage(a, 'lx-same-place-map');
    const page = fakeTransition();
    service.begin(page.handle, route(DASHBOARD, 'dashboard'), route(PLACE, 'places', 'A'));
    expect(nameOf(a)).toBeNull();
    const same = fakeTransition();
    service.begin(same.handle, route(PLACE, 'places', 'A'), route(PLACE, 'places', 'B'));
    expect(nameOf(a)).toBe('lx-same-place-map');
    // An element created on the new page while it runs takes its name too; the old one left.
    service.forget(a);
    service.registerSamePage(b, 'lx-same-place-map');
    expect(nameOf(b)).toBe('lx-same-place-map');
    // The first transition ending late changes nothing of the second.
    page.finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(nameOf(b)).toBe('lx-same-place-map');
    same.finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(nameOf(b)).toBeNull();
  });

  it('drops a transition whose page takes too long to draw, never one that is quick', async () => {
    const slow = fakeTransition();
    service.begin(slow.handle, route(DASHBOARD, 'dashboard'), route(PLACE, 'places', 'A'));
    vi.advanceTimersByTime(MAX_WAIT_MS);
    expect(slow.handle.skipTransition).toHaveBeenCalledTimes(1);

    const quick = fakeTransition();
    service.begin(quick.handle, route(PLACE, 'places', 'A'), route(DASHBOARD, 'dashboard'));
    quick.drawn();
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS);
    expect(quick.handle.skipTransition).not.toHaveBeenCalled();
  });

  it('skips every transition under reduced motion', () => {
    const matchMedia = vi.fn(() => ({ matches: true }) as MediaQueryList);
    Object.defineProperty(window, 'matchMedia', { value: matchMedia, configurable: true });
    try {
      const t = fakeTransition();
      service.begin(t.handle, route(DASHBOARD, 'dashboard'), route(PLACE, 'places', 'A'));
      expect(t.handle.skipTransition).toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(window, 'matchMedia');
    }
  });
});
