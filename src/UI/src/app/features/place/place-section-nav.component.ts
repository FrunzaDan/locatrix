import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
  ElementRef,
  afterRenderEffect,
} from '@angular/core';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { IconName } from '../../core/config/icons.constants';
import { DOCUMENT } from '@angular/common';
import { activeSection } from './section-spy';

/** One entry of a page's table of contents: the id of the heading it scrolls to, and its words. */
export interface SectionNavItem {
  readonly id: string;
  readonly label: string;
  /** A picture of what kind of section it is (decoration beside the label). */
  readonly icon?: IconName;
}

/**
 * The place page's table of contents (UX wave, agent P): a sticky bar of links to the page's sections, the current
 * one marked `aria-current="true"` as the reader scrolls (IntersectionObserver). Scrolling is smooth, and instant
 * under reduced motion. On a narrow screen the links collapse into one select. The page passes the items; the
 * headings they point at carry the ids.
 */
@Component({
  selector: 'lx-section-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  templateUrl: './place-section-nav.component.html',
  styleUrl: './place-section-nav.component.scss',
})
export class PlaceSectionNavComponent {
  readonly items = input.required<readonly SectionNavItem[]>();
  readonly label = input.required<string>();

  private readonly document = inject(DOCUMENT);
  private readonly current = signal<string | null>(null);
  protected readonly active = computed(() => this.current() ?? this.items()[0]?.id ?? null);

  private readonly links = viewChild<ElementRef<HTMLElement>>('links');
  /** Where the sliding marker under the current link sits (px in the link row); null until measured. */
  protected readonly marker = signal<{ left: number; width: number } | null>(null);

  constructor() {
    afterRenderEffect(() => {
      this.active();
      this.items();
      const current = this.links()?.nativeElement.querySelector<HTMLElement>('a.current');
      const next = current ? { left: current.offsetLeft, width: current.offsetWidth } : null;
      const was = this.marker();
      if (next?.left !== was?.left || next?.width !== was?.width) {
        this.marker.set(next);
      }
    });
    const win = this.document.defaultView;
    const Observer = win?.IntersectionObserver;
    if (!Observer) {
      return;
    }
    const visible = new Set<string>();
    let previous: string | null = null;
    const observer = new Observer(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            visible.add(e.target.id);
          } else {
            visible.delete(e.target.id);
          }
        }
        previous = activeSection(
          this.items().map((i) => i.id),
          visible,
          previous,
        );
        this.current.set(previous);
      },
      // The band under the sticky top bars (56 px bar + this one) and above the lower half of the screen.
      { rootMargin: '-120px 0px -55% 0px' },
    );
    effect((onCleanup) => {
      visible.clear();
      for (const item of this.items()) {
        const el = this.document.getElementById(item.id);
        if (el) {
          observer.observe(el);
        }
      }
      onCleanup(() => observer.disconnect());
    });
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  protected go(event: Event | null, id: string): void {
    event?.preventDefault();
    const el = this.document.getElementById(id);
    if (!el) {
      return;
    }
    const reduce = this.document.defaultView?.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    this.current.set(id);
  }

  protected choose(event: Event): void {
    this.go(null, (event.target as HTMLSelectElement).value);
  }
}
