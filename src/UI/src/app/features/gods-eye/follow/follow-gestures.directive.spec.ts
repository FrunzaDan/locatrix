import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FollowGesturesDirective } from './follow-gestures.directive';
import { GodsEyeSceneFrame } from '../scenes/gods-eye-scene-frame.service';
import { GodsEyeFollow } from './gods-eye-follow.service';

/** The map's element as MapLibre builds it: the canvas, and a zoom button over it. */
@Component({
  selector: 'lx-choropleth-map',
  template: `<div class="maplibregl-canvas-container"><canvas tabindex="0"></canvas></div>
    <button class="maplibregl-ctrl-zoom-in">+</button>
    <p class="legend"></p>`,
})
class FakeMapComponent {}

@Component({
  imports: [FakeMapComponent, FollowGesturesDirective],
  template: '<lx-choropleth-map lxFollowGestures />',
})
class HostComponent {}

describe('FollowGesturesDirective', () => {
  function setup() {
    const following = signal(true);
    const held = signal(false);
    const waiting = signal(false);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: GodsEyeFollow,
          useValue: { following, held, stop: () => following.set(false) },
        },
        {
          provide: GodsEyeSceneFrame,
          useValue: { waiting, giveUp: () => waiting.set(false) },
        },
      ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const find = (selector: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector)!;
    const pointer = (type: string, target: EventTarget, x: number) =>
      target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: 0 }));
    return { fixture, following, held, waiting, canvas: find('canvas'), find, pointer };
  }

  it('stops on a drag, and only waits during a click', () => {
    const { following, held, canvas, pointer } = setup();
    pointer('pointerdown', canvas, 10);
    expect(held()).toBe(true);
    pointer('pointermove', window, 12);
    pointer('pointerup', window, 12);
    expect([following(), held()]).toEqual([true, false]);

    pointer('pointerdown', canvas, 10);
    pointer('pointermove', window, 30);
    expect([following(), held()]).toEqual([false, false]);
  });

  it('stops on the wheel, a double-click, the camera keys and the zoom buttons', () => {
    const { following, canvas, find } = setup();
    const stops = (target: HTMLElement, event: Event) => {
      following.set(true);
      target.dispatchEvent(event);
      return !following();
    };
    const key = (name: string) => new KeyboardEvent('keydown', { key: name, bubbles: true });
    expect(stops(canvas, new Event('wheel', { bubbles: true }))).toBe(true);
    expect(stops(canvas, new Event('dblclick', { bubbles: true }))).toBe(true);
    expect(stops(canvas, key('ArrowLeft'))).toBe(true);
    expect(stops(canvas, key('?'))).toBe(false);
    expect(stops(find('button'), new Event('click', { bubbles: true }))).toBe(true);
    // The legend and other parts over the map scroll on their own.
    expect(stops(find('.legend'), new Event('wheel', { bubbles: true }))).toBe(false);
  });

  it('gives up framing a scene once the reader moves the map, with nothing followed', () => {
    const { following, waiting, canvas, pointer } = setup();
    following.set(false);
    waiting.set(true);
    pointer('pointerdown', canvas, 10);
    pointer('pointerup', window, 10);
    expect(waiting()).toBe(true);
    canvas.dispatchEvent(new Event('wheel', { bubbles: true }));
    expect(waiting()).toBe(false);
  });

  it('lets the camera go when the page closes while the pointer is down', () => {
    const { fixture, held, canvas, pointer } = setup();
    pointer('pointerdown', canvas, 10);
    fixture.destroy();
    expect(held()).toBe(false);
  });
});
