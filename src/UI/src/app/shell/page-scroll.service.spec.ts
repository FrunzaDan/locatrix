import { Location, ViewportScroller } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  NavigationEnd,
  NavigationSkipped,
  NavigationStart,
  provideRouter,
  Router,
  Scroll,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Subject } from 'rxjs';
import {
  LEFT_KEPT,
  OPENS_PAGE,
  PageScrollService,
  pathOf,
  RESTORE_WAIT_MS,
} from './page-scroll.service';

@Component({ template: '' })
class Page {}

describe('pathOf', () => {
  it('drops the query and the fragment', () => {
    expect(pathOf('/places/RO113?tab=health#x')).toBe('/places/RO113');
    expect(pathOf('/about#colours')).toBe('/about');
    expect(pathOf('/find')).toBe('/find');
  });
});

describe('PageScrollService', () => {
  /**
   * The router sends `Scroll` only in a bootstrapped app: here a listener sends one after each navigation, as it does.
   * `tops` counts the scrolls to the top since it was last asked, and fails when no `Scroll` was sent.
   */
  async function setup() {
    const scrollToPosition = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'explore', component: Page },
          { path: 'find', component: Page },
        ]),
        {
          provide: ViewportScroller,
          useValue: {
            scrollToPosition,
            setHistoryScrollRestoration: vi.fn(),
            getScrollPosition: () => [0, 0],
          },
        },
      ],
    });
    TestBed.inject(PageScrollService);
    const router = TestBed.inject(Router);
    let sent = 0;
    router.events.subscribe((e) => {
      if (e instanceof NavigationEnd || e instanceof NavigationSkipped) {
        sent++;
        (router.events as Subject<unknown>).next(new Scroll(e, null, null));
      }
    });
    const harness = await RouterTestingHarness.create();
    const tops = () => {
      expect(sent).toBe(1);
      sent = 0;
      const count = scrollToPosition.mock.calls.length;
      scrollToPosition.mockClear();
      return count;
    };
    await harness.navigateByUrl('/explore');
    return { router, tops };
  }

  it('starts another page at its top, also with a query', async () => {
    const { router, tops } = await setup();
    expect(tops()).toBe(1);
    await router.navigateByUrl('/find?level=nuts3');
    expect(tops()).toBe(1);
  });

  it('stays where the reader is when only the query or fragment changes', async () => {
    const { router, tops } = await setup();
    tops();
    await router.navigate([], { queryParams: { place: 'RO113' }, queryParamsHandling: 'merge' });
    expect(tops()).toBe(0);
    await router.navigate([], { queryParams: { place: null }, queryParamsHandling: 'merge' });
    expect(tops()).toBe(0);
    await router.navigateByUrl('/explore#table');
    expect(tops()).toBe(0);
  });

  it('goes to the top for a link that opens the page shown afresh', async () => {
    const { router, tops } = await setup();
    tops();
    await router.navigateByUrl('/explore?place=RO113');
    expect(tops()).toBe(0);
    await router.navigateByUrl('/explore', { info: OPENS_PAGE });
    expect(tops()).toBe(1);
    // The same address again: the router skips it.
    await router.navigateByUrl('/explore', { info: OPENS_PAGE });
    expect(tops()).toBe(1);
  });
});

describe('PageScrollService, Back and Forward', () => {
  /** The window: `y` is where it is scrolled to, as far as the page's `height` lets it. */
  const VIEW = 800;
  let y = 0;
  let height = 0;
  let resized: () => void = () => undefined;

  /** The page gets another height, as when its data arrives. */
  function grow(to: number): void {
    height = to;
    y = Math.min(y, Math.max(0, to - VIEW));
    resized();
  }

  beforeEach(() => {
    y = 0;
    height = 10_000;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe = () => undefined;
        disconnect = () => (resized = () => undefined);
      },
    );
    vi.stubGlobal('innerHeight', VIEW);
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockImplementation(() => height);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** The frames in which a jump still takes a movement for the rest of a smooth scroll (`jump`). */
  const settled = () => new Promise((resolve) => setTimeout(resolve, 150));

  /** The dataset list read down to 6,000 px, then a dataset opened from it. */
  async function leaveList() {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'datasets', component: Page },
          { path: 'datasets/:id', component: Page },
        ]),
        {
          provide: ViewportScroller,
          useValue: {
            scrollToPosition: (to: [number, number]) =>
              (y = Math.min(to[1], Math.max(0, height - VIEW))),
            setHistoryScrollRestoration: vi.fn(),
            getScrollPosition: () => [0, y],
          },
        },
      ],
    });
    TestBed.inject(PageScrollService);
    const router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    const ended = { count: 0 };
    router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) {
        const anchor = router.parseUrl(e.urlAfterRedirects).fragment;
        (router.events as Subject<unknown>).next(new Scroll(e, null, anchor));
        ended.count++;
      }
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/datasets');
    // The site just opened: a scroll in its first frames stays.
    y = 6000;
    await settled();
    expect(y).toBe(6000);
    await harness.navigateByUrl('/datasets/a');
    expect(y).toBe(0);
    await settled();
    const go = async (delta: -1 | 1) => {
      const before = ended.count;
      TestBed.inject(Location).historyGo(delta);
      await vi.waitFor(() => expect(ended.count).toBe(before + 1));
    };
    return { router, go };
  }

  it('returns to where the reader was, and forward again', async () => {
    const { go } = await leaveList();
    y = 300;
    await go(-1);
    expect(y).toBe(6000);
    await go(1);
    expect(y).toBe(300);
  });

  it('returns past a filter or tab changed on the way', async () => {
    const { router, go } = await leaveList();
    y = 400;
    await router.navigateByUrl('/datasets/a?tab=details');
    // The tab itself moves nothing; the reader goes on.
    expect(y).toBe(400);
    y = 900;
    await go(-1);
    expect(y).toBe(400);
    await go(-1);
    expect(y).toBe(6000);
  });

  /** How many left positions the service holds. */
  const kept = () =>
    (TestBed.inject(PageScrollService) as unknown as { left: ReadonlyMap<number, unknown> }).left
      .size;

  it('returns past a page that rewrote its own address many times, keeping nothing of those', async () => {
    const { router, go } = await leaveList();
    const before = kept();
    for (let i = 0; i < LEFT_KEPT + 20; i++) {
      await router.navigateByUrl(`/datasets/a?step=${i}`, { replaceUrl: true });
    }
    expect(kept()).toBeLessThanOrEqual(before + 1);
    y = 300;
    await go(-1);
    expect(y).toBe(6000);
    await go(1);
    expect(y).toBe(300);
  });

  it('keeps nothing more for going back and forward', async () => {
    const { go } = await leaveList();
    for (let i = 0; i < 5; i++) {
      await go(-1);
      await go(1);
    }
    expect(kept()).toBeLessThanOrEqual(3);
    await go(-1);
    expect(y).toBe(6000);
  });

  it('keeps the page left when a rewrite of its address overtakes Back', async () => {
    const { router, go } = await leaveList();
    y = 300;
    // Back is on its way when the page shown writes its address, over the entry the browser is already at.
    let overtake = true;
    router.events.subscribe((e) => {
      if (overtake && e instanceof NavigationStart && e.navigationTrigger === 'popstate') {
        overtake = false;
        void router.navigateByUrl('/datasets/a?step=1', { replaceUrl: true });
      }
    });
    await go(-1);
    expect(router.url).toBe('/datasets/a?step=1');
    y = 700;
    await go(1);
    expect(router.url).toBe('/datasets/a');
    expect(y).toBe(300);
  });

  it('keeps only the positions left last, and returns to those', async () => {
    const { router, go } = await leaveList();
    for (let i = 0; i < LEFT_KEPT + 20; i++) {
      y = 1000 + i;
      await router.navigateByUrl(`/datasets/a?step=${i}`);
    }
    expect(kept()).toBe(LEFT_KEPT);
    for (let i = LEFT_KEPT + 19; i > LEFT_KEPT + 9; i--) {
      await go(-1);
      expect(y).toBe(1000 + i);
    }
  });

  it('undoes a jump to a section: back to the link pressed, forward to where it was read', async () => {
    const { router, go } = await leaveList();
    y = 1100;
    await router.navigateByUrl('/datasets/a#notes');
    y = 5000; // revealed by `FragmentScrollService`, then read on
    await go(-1);
    expect(y).toBe(1100);
    await go(1);
    expect(y).toBe(5000);
  });

  it('returns to the top of the page shown too', async () => {
    const { router, go } = await leaveList();
    await router.navigateByUrl('/datasets/a#notes');
    y = 5000;
    await go(-1);
    expect(y).toBe(0);
  });

  it('waits at the top until the page is tall enough, and holds the place while it grows', async () => {
    const { go } = await leaveList();
    height = 1000;
    await go(-1);
    expect(y).toBe(0);
    grow(3000);
    expect(y).toBe(0);
    grow(8000);
    expect(y).toBe(6000);
    grow(2000);
    grow(9000);
    expect(y).toBe(6000);
  });

  it.each(['wheel', 'touchstart', 'pointerdown', 'keydown'])(
    'leaves the page to the reader at their first %s',
    async (type) => {
      const { go } = await leaveList();
      height = 1000;
      await go(-1);
      document.dispatchEvent(new Event(type));
      grow(9000);
      expect(y).toBe(0);
    },
  );

  it('leaves the page to a reader who drags the scroll bar', async () => {
    const { go } = await leaveList();
    await go(-1);
    await settled();
    y = 4000;
    window.dispatchEvent(new Event('scroll'));
    grow(9000);
    expect(y).toBe(4000);
  });

  it('undoes the last step of a smooth scroll that Back cut short, and still holds the place', async () => {
    const { go } = await leaveList();
    await go(-1);
    y = 6468;
    window.dispatchEvent(new Event('scroll'));
    await settled();
    expect(y).toBe(6000);
    grow(12_000);
    expect(y).toBe(6000);
  });

  it('is not moved by the late `Scroll` event of the page already left', async () => {
    const { router, go } = await leaveList();
    const ends: NavigationEnd[] = [];
    router.events.subscribe((e) => e instanceof NavigationEnd && ends.push(e));
    await go(-1);
    await go(1);
    await go(-1);
    expect(y).toBe(6000);
    (router.events as Subject<unknown>).next(new Scroll(ends[1], null, null));
    expect(y).toBe(6000);
  });

  it('gives up after a few seconds', async () => {
    await leaveList();
    height = 1000;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    TestBed.inject(Location).back();
    await vi.advanceTimersByTimeAsync(RESTORE_WAIT_MS + 100);
    expect(TestBed.inject(Router).url).toBe('/datasets');
    grow(9000);
    expect(y).toBe(0);
  });

  it('opens a link at the top, also to a page read before', async () => {
    const { router } = await leaveList();
    y = 500;
    await router.navigateByUrl('/datasets');
    expect(y).toBe(0);
  });

  it('returns to where the reader was, not to the element the address names, and says so', async () => {
    const { router, go } = await leaveList();
    const service = TestBed.inject(PageScrollService);
    const returned: boolean[] = [];
    router.events.subscribe((e) => {
      if ((e as unknown) instanceof Scroll) {
        returned.push(service.returnedBy(e as unknown as Scroll));
      }
    });
    await router.navigateByUrl('/datasets#filters');
    y = 700;
    await router.navigateByUrl('/datasets/b');
    expect(returned).toEqual([false, false]);
    await go(-1);
    expect(y).toBe(700);
    expect(returned).toEqual([false, false, true]);
  });
});
