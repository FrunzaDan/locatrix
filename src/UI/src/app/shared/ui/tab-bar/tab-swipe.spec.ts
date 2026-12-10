import { Component, ElementRef, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TabBarTab } from './tab-bar';
import { swipeBetweenTabs, swipeBlocked, swipeStep } from './tab-swipe';

describe('swipeStep', () => {
  const at = (x: number, y = 300, t = 0) => ({ x, y, t });

  it('asks for the next tab when the finger goes left and the previous when it goes right', () => {
    expect(swipeStep(at(300), at(200, 310, 200), 400)).toBe(1);
    expect(swipeStep(at(100), at(220, 290, 200), 400)).toBe(-1);
  });

  it('ignores a short, steep or slow move and one from the screen edge', () => {
    expect(swipeStep(at(300), at(260, 300, 100), 400)).toBe(0);
    expect(swipeStep(at(300), at(200, 380, 200), 400)).toBe(0);
    expect(swipeStep(at(300), at(200, 300, 900), 400)).toBe(0);
    expect(swipeStep(at(10), at(200, 300, 200), 400)).toBe(0);
    expect(swipeStep(at(390), at(200, 300, 200), 400)).toBe(0);
  });
});

describe('swipeBlocked', () => {
  const win = {
    getComputedStyle: (el: Element) => ({ overflowX: (el as HTMLElement).style.overflowX }),
  };

  function tree(html: string): { root: HTMLElement; find: (s: string) => Element } {
    const root = document.createElement('div');
    root.innerHTML = html;
    return { root, find: (s) => root.querySelector(s)! };
  }

  it('leaves maps, fields, sliders and marked parts their gestures', () => {
    const { root, find } = tree(
      '<div class="maplibregl-map"><div><canvas></canvas></div></div><input id="i"/>' +
        '<div data-no-swipe><span id="s"></span></div><div role="slider" id="r"></div><p id="p">x</p>',
    );
    for (const s of ['canvas', '#i', '#s', '#r']) {
      expect(swipeBlocked(find(s), root, win as never)).toBe(true);
    }
    expect(swipeBlocked(find('#p'), root, win as never)).toBe(false);
  });

  it('leaves a box that scrolls sideways its scrolling, but not one that fits', () => {
    const { root, find } = tree(
      '<div id="box" style="overflow-x: auto"><span id="in">x</span></div>',
    );
    const box = find('#box') as HTMLElement;
    Object.defineProperty(box, 'clientWidth', { value: 300 });
    Object.defineProperty(box, 'scrollWidth', { value: 300, configurable: true });
    expect(swipeBlocked(find('#in'), root, win as never)).toBe(false);
    Object.defineProperty(box, 'scrollWidth', { value: 900 });
    expect(swipeBlocked(find('#in'), root, win as never)).toBe(true);
  });
});

const TABS: TabBarTab[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'economy', label: 'Economy' },
  { id: 'data', label: 'Data' },
];

@Component({
  template: `<div #panels id="panels">
    <p id="text">Some text</p>
    <div id="map" class="maplibregl-map"></div>
  </div>`,
})
class HostComponent {
  readonly active = signal('economy');
  readonly tabs = signal(TABS);
  readonly panels = viewChild<ElementRef<HTMLElement>>('panels');
  constructor() {
    swipeBetweenTabs({
      panels: this.panels,
      tabs: this.tabs,
      active: this.active,
      clear: ['twins'],
    });
  }
}

/** A synthetic pointer event (jsdom has `PointerEvent` but no `pointerType`, `pointerId`, `isPrimary` setters). */
function pointer(type: string, x: number, pointerType = 'touch', y = 300): Event {
  const event = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
  Object.defineProperties(event, {
    pointerType: { value: pointerType },
    pointerId: { value: 1 },
    isPrimary: { value: true },
  });
  return event;
}

async function render() {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(HostComponent);
  await fixture.whenStable();
  const router = TestBed.inject(Router);
  const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  const el = fixture.nativeElement as HTMLElement;
  const swipe = (target: string, from: number, to: number, pointerType = 'touch') => {
    const node = el.querySelector(target)!;
    node.dispatchEvent(pointer('pointerdown', from, pointerType));
    node.dispatchEvent(pointer('pointerup', to, pointerType));
  };
  return { fixture, el, navigate, swipe };
}

describe('swipeBetweenTabs', () => {
  it('opens the next tab on a swipe to the left and the previous one on a swipe to the right', async () => {
    const { el, navigate, swipe } = await render();
    expect(el.querySelector<HTMLElement>('#panels')!.style.touchAction).toBe('pan-y pinch-zoom');
    swipe('#text', 300, 150);
    expect(navigate).toHaveBeenLastCalledWith([], {
      queryParams: { twins: null, tab: 'data' },
      queryParamsHandling: 'merge',
    });
    swipe('#text', 100, 250);
    expect(navigate).toHaveBeenLastCalledWith([], {
      queryParams: { twins: null, tab: null },
      queryParamsHandling: 'merge',
    });
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  it('does nothing past the last tab, for a mouse, on a map or for a short move', async () => {
    const { fixture, navigate, swipe } = await render();
    swipe('#text', 300, 150, 'mouse');
    swipe('#map', 300, 150);
    swipe('#text', 300, 270);
    fixture.componentInstance.active.set('data');
    swipe('#text', 300, 150);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('does nothing while text is selected', async () => {
    const { el, navigate, swipe } = await render();
    // `selectAllChildren` replaces any selection an earlier test left (`addRange` would keep that one).
    document.getSelection()!.selectAllChildren(el.querySelector('#text')!);
    expect(document.getSelection()!.isCollapsed).toBe(false);
    swipe('#text', 300, 150);
    document.getSelection()!.removeAllRanges();
    expect(navigate).not.toHaveBeenCalled();
  });
});
