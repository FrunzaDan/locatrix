import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, Scroll } from '@angular/router';
import { Subject } from 'rxjs';
import { SCROLL_TOP } from '../shared/ui/tab-bar/tab-start';
import {
  FLASH_CLASS,
  FragmentScrollService,
  SETTLE_MS,
  whenElement,
} from './fragment-scroll.service';
import { PageScrollService } from './page-scroll.service';

describe('whenElement', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('resolves at once for an element that exists', async () => {
    document.body.innerHTML = '<p id="a"></p>';
    expect(await whenElement(document, 'a', 100).promise).toBe(document.getElementById('a'));
  });

  it('waits for an element that is rendered later', async () => {
    const wait = whenElement(document, 'late', 2000);
    setTimeout(() => document.body.insertAdjacentHTML('beforeend', '<p id="late"></p>'), 10);
    expect(await wait.promise).toBe(document.getElementById('late'));
  });

  it('gives up after the timeout and when cancelled', async () => {
    expect(await whenElement(document, 'none', 20).promise).toBeNull();
    const wait = whenElement(document, 'none', 5000);
    wait.cancel();
    expect(await wait.promise).toBeNull();
  });
});

describe('FragmentScrollService', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('scrolls to, focuses and flashes the target', async () => {
    document.body.innerHTML = '<section id="source-x">Source</section>';
    const el = document.getElementById('source-x')!;
    const scroll = vi.fn();
    el.scrollIntoView = scroll;
    const found = await TestBed.inject(FragmentScrollService).scrollTo('source-x');
    expect(found).toBe(true);
    expect(scroll).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(el);
    expect(el.getAttribute('tabindex')).toBe('-1');
    expect(el.classList.contains(FLASH_CLASS)).toBe(true);
  });

  it('reports a target that never renders', async () => {
    vi.useFakeTimers();
    const result = TestBed.inject(FragmentScrollService).scrollTo('missing');
    await vi.advanceTimersByTimeAsync(5100);
    expect(await result).toBe(false);
    vi.useRealTimers();
  });

  it('scrolls after the router has scrolled to the top, not before', async () => {
    @Component({ template: '' })
    class Page {}
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'page', component: Page }])],
    });
    document.body.innerHTML = '<section id="source-x">Source</section>';
    const scroll = vi.fn();
    document.getElementById('source-x')!.scrollIntoView = scroll;
    TestBed.inject(FragmentScrollService);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/page#source-x');
    expect(scroll).not.toHaveBeenCalled();
    const end = router.lastSuccessfulNavigation()!;
    (router.events as Subject<unknown>).next(new Scroll(end as never, null, 'source-x'));
    await Promise.resolve();
    await Promise.resolve();
    expect(scroll).toHaveBeenCalledOnce();
  });

  it('leaves the page alone when Back returned the reader to where they were', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    document.body.innerHTML = '<section id="source-x">Source</section>';
    const scroll = vi.fn();
    document.getElementById('source-x')!.scrollIntoView = scroll;
    TestBed.inject(FragmentScrollService);
    const returned = vi.spyOn(TestBed.inject(PageScrollService), 'returnedBy');
    const send = async () => {
      const event = new Scroll({} as never, null, 'source-x');
      (TestBed.inject(Router).events as Subject<unknown>).next(event);
      await Promise.resolve();
      await Promise.resolve();
    };
    returned.mockReturnValue(true);
    await send();
    expect(scroll).not.toHaveBeenCalled();
    returned.mockReturnValue(false);
    await send();
    expect(scroll).toHaveBeenCalledOnce();
  });

  it('holds the target while the page grows, until the reader moves it', async () => {
    let resized: () => void = () => undefined;
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe = vi.fn();
        disconnect = disconnect;
      },
    );
    let height = 1000;
    const spy = vi.spyOn(document.body, 'offsetHeight', 'get').mockImplementation(() => height);
    document.body.innerHTML = '<section id="source-x">Source</section>';
    const scroll = vi.fn();
    document.getElementById('source-x')!.scrollIntoView = scroll;
    await TestBed.inject(FragmentScrollService).scrollTo('source-x');
    resized(); // the observer's first call: nothing changed yet
    expect(scroll).toHaveBeenCalledTimes(1);
    height = 2000;
    resized();
    expect(scroll).toHaveBeenCalledTimes(2);
    document.dispatchEvent(new Event('wheel'));
    expect(disconnect).toHaveBeenCalledOnce();
    spy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('holds the target until the page has not grown for a while, and puts it back at once', async () => {
    vi.useFakeTimers();
    let resized: () => void = () => undefined;
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe = vi.fn();
        disconnect = disconnect;
      },
    );
    let height = 1000;
    const spy = vi.spyOn(document.body, 'offsetHeight', 'get').mockImplementation(() => height);
    const grow = () => {
      height += 500;
      resized();
    };
    try {
      document.body.innerHTML = '<section id="source-x">Source</section>';
      const el = document.getElementById('source-x')!;
      const scroll = vi.fn();
      el.scrollIntoView = scroll;
      await TestBed.inject(FragmentScrollService).scrollTo('source-x');
      // Under the page's sticky bars, however high they are.
      expect(el.style.scrollMarginTop).toBe(SCROLL_TOP);
      // The page's details arrive 4.5 s later, more of them 8 s after that.
      vi.advanceTimersByTime(4500);
      grow();
      expect(scroll).toHaveBeenCalledTimes(2);
      expect(scroll).toHaveBeenLastCalledWith({ behavior: 'instant', block: 'start' });
      vi.advanceTimersByTime(8000);
      grow();
      expect(scroll).toHaveBeenCalledTimes(3);
      vi.advanceTimersByTime(SETTLE_MS - 1);
      expect(disconnect).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(disconnect).toHaveBeenCalledOnce();
    } finally {
      spy.mockRestore();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
