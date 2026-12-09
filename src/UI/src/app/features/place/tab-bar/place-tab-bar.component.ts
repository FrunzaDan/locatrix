import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { reducedMotion } from '../../../shared/ui/motion';
import { PlaceTab, tabQuery } from '../place-tabs';

/**
 * The place page's tab bar (2026-12-09): a sticky row of links, one per tab, each naming its tab in the address
 * (`?tab=economy`), so a tab can be bookmarked, shared, opened in a new tab and reached with Back. The current one is
 * marked `aria-current="page"` and a marker slides under it; the row scrolls sideways and keeps the current tab in
 * view; ← and → move between the links. On a narrow screen the links become one select.
 */
@Component({
  selector: 'lx-place-tab-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  templateUrl: './place-tab-bar.component.html',
  styleUrl: './place-tab-bar.component.scss',
})
export class PlaceTabBarComponent {
  readonly tabs = input.required<readonly PlaceTab[]>();
  readonly active = input.required<string>();
  readonly label = input.required<string>();
  /** The id of the panel the tabs show (`aria-controls`). */
  readonly panelId = input.required<string>();

  private readonly router = inject(Router);
  private readonly links = viewChild<ElementRef<HTMLElement>>('links');
  /** Where the sliding marker under the current link sits (px in the link row); null until measured. */
  protected readonly marker = signal<{ left: number; width: number } | null>(null);
  protected readonly tabQuery = tabQuery;

  constructor() {
    let first = true;
    afterRenderEffect(() => {
      this.active();
      this.tabs();
      const row = this.links()?.nativeElement;
      const current = row?.querySelector<HTMLElement>('a.current');
      const next = current ? { left: current.offsetLeft, width: current.offsetWidth } : null;
      const was = this.marker();
      if (next?.left !== was?.left || next?.width !== was?.width) {
        this.marker.set(next);
      }
      // Keep the current tab in view in the sideways-scrolling row (at once the first time, then smoothly).
      if (row && current) {
        const left = current.offsetLeft - row.clientWidth / 2 + current.offsetWidth / 2;
        row.scrollTo?.({ left, behavior: first || reducedMotion() ? 'auto' : 'smooth' });
        first = false;
      }
    });
  }

  /** ← and → move the focus to the previous or next tab link (Home and End to the first and last). */
  protected onKey(event: KeyboardEvent): void {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) {
      return;
    }
    const all = [...(this.links()?.nativeElement.querySelectorAll<HTMLElement>('a') ?? [])];
    const at = all.indexOf(event.target as HTMLElement);
    if (at < 0) {
      return;
    }
    const to =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? all.length - 1
          : (at + (event.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length;
    event.preventDefault();
    all[to]?.focus();
  }

  protected choose(event: Event): void {
    const id = (event.target as HTMLSelectElement).value;
    void this.router.navigate([], {
      queryParams: { tab: tabQuery(id), twins: null },
      queryParamsHandling: 'merge',
    });
  }
}
