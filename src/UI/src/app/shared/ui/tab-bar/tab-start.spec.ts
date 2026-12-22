import {
  bringStartIntoView,
  publishScrollTop,
  SCROLL_GAP,
  stickyBottom,
  TOP_BAR,
} from './tab-start';

const box = (el: HTMLElement, top: number, height: number) =>
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 100, height));

describe('tab start', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('measures the tab bar, whose tabs wrap to more rows', () => {
    document.body.innerHTML =
      '<lx-tab-bar><a aria-controls="panels"></a></lx-tab-bar><div id="panels"></div>';
    vi.spyOn(
      document.querySelector<HTMLElement>('lx-tab-bar')!,
      'offsetHeight',
      'get',
    ).mockReturnValue(131);
    expect(stickyBottom(document.getElementById('panels')!)).toBe(TOP_BAR + 131);
  });

  it('counts only the top bar on a page without a tab bar', () => {
    document.body.innerHTML = '<div id="panels"></div>';
    expect(stickyBottom(document.getElementById('panels')!)).toBe(TOP_BAR);
  });

  it('scrolls back only when the reader is past the start', () => {
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
    const el = document.body.appendChild(document.createElement('div'));
    box(el, 300, 500);
    bringStartIntoView(el, 56);
    expect(scrollBy).not.toHaveBeenCalled();
    box(el, -900, 1500);
    bringStartIntoView(el, 56);
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: -956 }));
  });

  it('publishes where scroll targets start on the page around the bar, as its rows change', () => {
    document.body.innerHTML = '<div id="page"><lx-tab-bar></lx-tab-bar></div>';
    const bar = document.querySelector<HTMLElement>('lx-tab-bar')!;
    let height = 51;
    vi.spyOn(bar, 'offsetHeight', 'get').mockImplementation(() => height);
    let resized: () => void = () => undefined;
    const disconnect = vi.fn();
    class Observer {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe = vi.fn();
      disconnect = disconnect;
    }
    const stop = publishScrollTop(bar, Observer as unknown as typeof ResizeObserver);
    const top = () => document.getElementById('page')!.style.getPropertyValue('--lx-scroll-top');
    expect(top()).toBe(`${TOP_BAR + 51 + SCROLL_GAP}px`);
    height = 131;
    resized();
    expect(top()).toBe(`${TOP_BAR + 131 + SCROLL_GAP}px`);
    // Not drawn (print): what was measured stays.
    height = 0;
    resized();
    expect(top()).toBe(`${TOP_BAR + 131 + SCROLL_GAP}px`);
    stop();
    expect(disconnect).toHaveBeenCalledOnce();
  });
});
