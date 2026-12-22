import { holdInView } from './hold-in-view';

describe('holdInView', () => {
  afterEach(() => vi.useRealTimers());

  /** A ResizeObserver the test drives, and an element whose top the test sets. */
  function setup() {
    let notify: () => void = () => undefined;
    let disconnected = 0;
    class FakeObserver {
      constructor(callback: () => void) {
        notify = callback;
      }
      observed = 0;
      observe(): void {
        this.observed++;
      }
      disconnect(): void {
        disconnected++;
      }
    }
    const element = document.createElement('section');
    let top = 0;
    element.getBoundingClientRect = () => ({ top }) as DOMRect;
    const scroll = vi.fn(() => (top = 0));
    element.scrollIntoView = scroll;
    return {
      element,
      Observer: FakeObserver as unknown as typeof ResizeObserver,
      scroll,
      shift: (px: number) => {
        top = px;
        notify();
      },
      disconnected: () => disconnected,
    };
  }

  it('scrolls to the element, and back to it when content above pushes it down', () => {
    vi.useFakeTimers();
    const t = setup();
    holdInView(t.element, false, 2000, t.Observer);
    expect(t.scroll).toHaveBeenCalledTimes(1);
    t.shift(300);
    expect(t.scroll).toHaveBeenCalledTimes(2);
    expect(t.scroll).toHaveBeenLastCalledWith({ behavior: 'auto', block: 'start' });
  });

  it('lets go after the hold, or as soon as the reader scrolls', () => {
    vi.useFakeTimers();
    const t = setup();
    holdInView(t.element, true, 2000, t.Observer);
    vi.advanceTimersByTime(2000);
    expect(t.disconnected()).toBe(1);

    const u = setup();
    holdInView(u.element, true, 2000, u.Observer);
    document.dispatchEvent(new Event('wheel'));
    expect(u.disconnected()).toBe(1);
  });

  it('leaves a section alone that settled under the sticky bars', () => {
    vi.useFakeTimers();
    const t = setup();
    document.body.appendChild(t.element);
    t.element.style.scrollMarginTop = '203px';
    holdInView(t.element, false, 2000, t.Observer);
    t.shift(203);
    expect(t.scroll).toHaveBeenCalledTimes(1);
    t.shift(500);
    expect(t.scroll).toHaveBeenCalledTimes(2);
    t.element.remove();
  });
});
