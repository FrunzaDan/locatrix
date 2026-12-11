import { afterNextRender, DestroyRef, Directive, ElementRef, inject, signal } from '@angular/core';

/** Below this many px left to scroll, an edge counts as reached (sub-pixel widths never quite reach 0). */
const EDGE_SLACK = 2;

/**
 * `<div class="table-scroll" lxScrollHint>` on a box that scrolls sideways: while there is more to see past an edge,
 * the content fades out at that edge (`lx-scroll-more-start`, `lx-scroll-more-end`; the mask is global, in
 * `styles.scss`), so a wide table on a phone says it scrolls. Nothing changes while the content fits. Follows the
 * box's scroll, its size and its content's size (a table filled after its data loads).
 */
@Directive({
  selector: '[lxScrollHint]',
  host: {
    class: 'lx-scroll-hint',
    '[class.lx-scroll-more-start]': 'moreStart()',
    '[class.lx-scroll-more-end]': 'moreEnd()',
    '(scroll)': 'measure()',
  },
})
export class ScrollHintDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly moreStart = signal(false);
  protected readonly moreEnd = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.measure();
      if (typeof ResizeObserver === 'undefined') {
        return;
      }
      const sizes = new ResizeObserver(() => this.measure());
      const watchChildren = (): void => {
        sizes.disconnect();
        sizes.observe(this.element);
        for (const child of Array.from(this.element.children)) {
          sizes.observe(child);
        }
      };
      watchChildren();
      // A child added later (the table once its data has loaded) is watched too.
      const children = new MutationObserver(() => {
        watchChildren();
        this.measure();
      });
      children.observe(this.element, { childList: true });
      destroyRef.onDestroy(() => {
        sizes.disconnect();
        children.disconnect();
      });
    });
  }

  protected measure(): void {
    const { scrollLeft, scrollWidth, clientWidth } = this.element;
    const left = Math.abs(scrollLeft);
    this.moreStart.set(left > EDGE_SLACK);
    this.moreEnd.set(scrollWidth - clientWidth - left > EDGE_SLACK);
  }
}
