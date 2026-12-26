import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { mapKeyAction } from '../../../shared/map/map-keys';
import { GodsEyeSceneFrame } from '../scenes/gods-eye-scene-frame.service';
import { GodsEyeFollow } from './gods-eye-follow.service';

/** How far a pressed pointer moves, in px, before it is a drag and not a click (MapLibre's own tolerance). */
const DRAG_PX = 3;
/** The map's own surface, without the controls and the legend over it. */
const SURFACE = '.maplibregl-canvas-container';
/** The controls that move the camera. */
const CAMERA_CONTROLS =
  '.maplibregl-ctrl-zoom-in, .maplibregl-ctrl-zoom-out, .maplibregl-ctrl-compass';

/**
 * Stops following a vehicle, or waiting to frame a scene, when the reader moves the map: a drag, the wheel, a double-click, the map's camera keys or
 * its zoom buttons. Read from the page's own events: while the clock plays, every tick moves the camera, which ends
 * MapLibre's gestures before it reports them. Listeners of our own rather than host bindings, so a moving pointer
 * checks nothing.
 */
@Directive({ selector: 'lx-choropleth-map[lxFollowGestures]' })
export class FollowGesturesDirective {
  private readonly follow = inject(GodsEyeFollow);
  private readonly frame = inject(GodsEyeSceneFrame);
  private release: (() => void) | null = null;

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const listening = new AbortController();
    const listen = <K extends keyof HTMLElementEventMap>(
      type: K,
      handle: (event: HTMLElementEventMap[K]) => void,
    ) =>
      element.addEventListener(
        type,
        (event) => {
          if (this.follow.following() || this.frame.waiting()) {
            handle(event);
          }
        },
        { signal: listening.signal, passive: true },
      );
    listen('pointerdown', (event) => {
      if (within(event, SURFACE)) {
        this.hold(event);
      }
    });
    listen('wheel', (event) => this.stopIf(within(event, SURFACE)));
    listen('dblclick', (event) => this.stopIf(within(event, SURFACE)));
    listen('click', (event) => this.stopIf(within(event, CAMERA_CONTROLS)));
    listen('keydown', (event) =>
      this.stopIf(within(event, SURFACE) && mapKeyAction(event) === 'camera'),
    );
    inject(DestroyRef).onDestroy(() => {
      listening.abort();
      this.release?.();
    });
  }

  private stopIf(moves: boolean): void {
    if (moves) {
      this.stop();
    }
  }

  private stop(): void {
    this.follow.stop();
    this.frame.giveUp();
  }

  /** The camera waits while the pointer is down: a drag stops following, a click lets it go on. */
  private hold(down: PointerEvent): void {
    this.release?.();
    const pressed = new AbortController();
    const release = () => {
      pressed.abort();
      this.release = null;
      this.follow.held.set(false);
    };
    this.release = release;
    this.follow.held.set(true);
    const options = { signal: pressed.signal, passive: true };
    window.addEventListener(
      'pointermove',
      (move) => {
        if (Math.hypot(move.clientX - down.clientX, move.clientY - down.clientY) > DRAG_PX) {
          this.stop();
          release();
        }
      },
      options,
    );
    window.addEventListener('pointerup', release, options);
    window.addEventListener('pointercancel', release, options);
  }
}

function within(event: Event, selector: string): boolean {
  return event.target instanceof Element && event.target.closest(selector) !== null;
}
