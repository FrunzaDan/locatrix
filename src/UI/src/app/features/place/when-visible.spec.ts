import { describe, expect, it, vi } from 'vitest';
import { ObserverConstructor, VisibilityEntry, whenVisible } from './when-visible';

/** A stand-in observer whose entries the test sends by hand. */
function fakeObserver() {
  const state = {
    observed: [] as Element[],
    disconnected: 0,
    options: undefined as IntersectionObserverInit | undefined,
    send: ((isIntersecting: boolean) => void isIntersecting) as (isIntersecting: boolean) => void,
    sendEntry: ((entry: VisibilityEntry) => void entry) as (entry: VisibilityEntry) => void,
  };
  const ctor: ObserverConstructor = class {
    constructor(
      callback: (entries: readonly VisibilityEntry[]) => void,
      options?: IntersectionObserverInit,
    ) {
      state.options = options;
      state.send = (isIntersecting) => callback([{ isIntersecting }]);
      state.sendEntry = (entry) => callback([entry]);
    }
    observe(element: Element) {
      state.observed.push(element);
    }
    disconnect() {
      state.disconnected++;
    }
  };
  return { ctor, state };
}

describe('whenVisible', () => {
  it('loads once the element comes into view, and only once', () => {
    const { ctor, state } = fakeObserver();
    const load = vi.fn();
    const element = document.createElement('div');
    whenVisible(element, load, '0px 0px 100px 0px', ctor);
    expect(state.observed).toEqual([element]);
    expect(state.options?.rootMargin).toBe('0px 0px 100px 0px');
    state.send(false);
    expect(load).not.toHaveBeenCalled();
    state.send(true);
    state.send(true);
    expect(load).toHaveBeenCalledTimes(1);
    expect(state.disconnected).toBe(1);
  });

  it('loads when the reader is already past the element (a jump, or a zero-height marker at the edge)', () => {
    const { ctor, state } = fakeObserver();
    const load = vi.fn();
    whenVisible(document.createElement('div'), load, undefined, ctor);
    state.sendEntry({
      isIntersecting: false,
      boundingClientRect: { bottom: 400, width: 600, height: 0 },
    });
    expect(load).not.toHaveBeenCalled();
    state.sendEntry({
      isIntersecting: false,
      boundingClientRect: { bottom: -0.39, width: 600, height: 0 },
    });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('waits while the element is not drawn (a hidden tab: an empty box at 0)', () => {
    const { ctor, state } = fakeObserver();
    const load = vi.fn();
    whenVisible(document.createElement('div'), load, undefined, ctor);
    state.sendEntry({
      isIntersecting: false,
      boundingClientRect: { bottom: 0, width: 0, height: 0 },
    });
    expect(load).not.toHaveBeenCalled();
    state.send(true);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('loads at once without IntersectionObserver', () => {
    const load = vi.fn();
    whenVisible(document.createElement('div'), load, undefined, null);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('never loads after it was stopped', () => {
    const { ctor, state } = fakeObserver();
    const load = vi.fn();
    const stop = whenVisible(document.createElement('div'), load, undefined, ctor);
    stop();
    state.send(true);
    expect(load).not.toHaveBeenCalled();
    expect(state.disconnected).toBe(1);
  });
});
