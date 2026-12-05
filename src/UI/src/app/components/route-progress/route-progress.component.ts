import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  NavigationStart,
  Router,
} from '@angular/router';

/** A navigation faster than this shows no bar (it would only flicker). */
export const ROUTE_PROGRESS_DELAY_MS = 150;

/**
 * A thin bar under the top bar while a navigation (lazy chunk, resolvers) takes longer than ~150 ms. Decoration
 * only: hidden from assistive technology, and a static full bar under reduced motion.
 */
@Component({
  selector: 'lx-route-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (visible()) {
    <div class="bar" role="progressbar" aria-hidden="true"></div>
  }`,
  styleUrl: './route-progress.component.scss',
})
export class RouteProgressComponent {
  protected readonly visible = signal(false);
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const sub = inject(Router).events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.visible.set(true), ROUTE_PROGRESS_DELAY_MS);
      } else if (
        event instanceof NavigationEnd ||
        event instanceof NavigationCancel ||
        event instanceof NavigationError ||
        event instanceof NavigationSkipped
      ) {
        clearTimeout(this.timer);
        this.visible.set(false);
      }
    });
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      clearTimeout(this.timer);
    });
  }
}
