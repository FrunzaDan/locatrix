import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../icon/icon.component';
import { reducedMotion } from '../motion';
import { publishScrollTop } from './tab-start';
import { keyTarget, stepTab, tabBarItems, TabBarTab, tabParams } from './tab-bar';

/**
 * A page's tab bar (UX wave 4, `phone`; was the place page's and a copy on the dataset page): a sticky row of links,
 * one per tab, each naming its tab in the address (`?tab=economy`), so a tab can be bookmarked, shared, opened in a new
 * tab and reached with Back. The current one is marked `aria-current="page"` and a marker slides under it; the row
 * takes a second line on a wide screen when it is too long, and up to 960 px scrolls sideways, the current tab in the
 * middle. Tabs with a `theme` stand under it on a wide screen: a line of themes and single tabs, and the open theme's
 * tabs on the line below; a narrow one has every tab in its row, without the themes; ← → Home End move between the links. On a phone
 * (≤ 600 px) the row is a compact strip with links to the previous and next tab at its ends. README here.
 */
@Component({
  selector: 'lx-tab-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  templateUrl: './tab-bar.component.html',
  styleUrl: './tab-bar.component.scss',
})
export class TabBarComponent {
  readonly tabs = input.required<readonly TabBarTab[]>();
  readonly active = input.required<string>();
  /** Accessible name of the bar. */
  readonly label = input.required<string>();
  /** The id of the panel the tabs show (`aria-controls`). */
  readonly panelId = input.required<string>();
  /** The query parameter naming the tab. */
  readonly param = input('tab');
  /** Other query parameters a change of tab drops (the place page's `twins`). */
  readonly clear = input<readonly string[]>([]);
  /** `data-testid` of the list of links (tests find a page's tabs by it). */
  readonly testId = input<string | null>(null);

  private readonly links = viewChild<ElementRef<HTMLElement>>('links');
  /** Where the sliding marker under the current link sits (px in the links' box); null until measured. */
  protected readonly marker = signal<{ left: number; top: number; width: number } | null>(null);
  protected readonly items = computed(() => tabBarItems(this.tabs(), this.active()));
  protected readonly previous = computed(() => stepTab(this.tabs(), this.active(), -1));
  protected readonly next = computed(() => stepTab(this.tabs(), this.active(), 1));

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    // Links to a part of the page stop under the bar, however many rows its tabs take.
    afterNextRender(() => destroyRef.onDestroy(publishScrollTop(host)));
    let first = true;
    const place = (atOnce: boolean) => {
      const row = this.links()?.nativeElement;
      const current = row?.querySelector<HTMLElement>('a.current');
      const next = current
        ? {
            left: current.offsetLeft,
            top: current.offsetTop + current.offsetHeight + 1,
            width: current.offsetWidth,
          }
        : null;
      const was = this.marker();
      if (next?.left !== was?.left || next?.top !== was?.top || next?.width !== was?.width) {
        this.marker.set(next);
      }
      // Keep the current tab in the middle of the sideways-scrolling row (at once the first time, then smoothly).
      if (row && current) {
        const left = current.offsetLeft - row.clientWidth / 2 + current.offsetWidth / 2;
        row.scrollTo?.({ left, behavior: atOnce || reducedMotion() ? 'auto' : 'smooth' });
        first = false;
      }
    };
    afterRenderEffect(() => {
      this.active();
      this.tabs();
      place(first);
    });
    // Another width (a turned phone, a resized window) moves the tabs: the marker and the current tab follow. The height
    // alone changes with the open theme, which the effect above has placed.
    afterNextRender(() => {
      const row = this.links()?.nativeElement;
      if (!row || typeof ResizeObserver === 'undefined') {
        return;
      }
      let width = row.clientWidth;
      const observer = new ResizeObserver(() => {
        if (row.clientWidth !== width) {
          width = row.clientWidth;
          place(true);
        }
      });
      observer.observe(row);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected params(id: string): Record<string, string | null> {
    return tabParams(this.tabs(), id, this.param(), this.clear());
  }

  protected previousLabel(tab: string): string {
    return $localize`:Accessible name of the arrow link to the previous tab of a page, on a phone@@uiPhone.tabs.previous:Previous tab: ${tab}:tab:`;
  }

  protected nextLabel(tab: string): string {
    return $localize`:Accessible name of the arrow link to the next tab of a page, on a phone@@uiPhone.tabs.next:Next tab: ${tab}:tab:`;
  }

  /** ← and → move the focus to the previous or next tab link (Home and End to the first and last). */
  protected onKey(event: KeyboardEvent): void {
    // Only the links in sight: a wide window hides the tabs of the themes that are not open, a narrow one the themes.
    const all = [...(this.links()?.nativeElement.querySelectorAll<HTMLElement>('a') ?? [])].filter(
      (a) => a === event.target || getComputedStyle(a.parentElement!).display !== 'none',
    );
    const at = all.indexOf(event.target as HTMLElement);
    const to = at < 0 ? null : keyTarget(event.key, at, all.length);
    if (to === null) {
      return;
    }
    event.preventDefault();
    all[to]?.focus();
  }
}
