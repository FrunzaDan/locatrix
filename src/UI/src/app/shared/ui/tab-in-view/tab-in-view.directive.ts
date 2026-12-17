import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { MatTabGroup } from '@angular/material/tabs';

/**
 * `<mat-tab-group lxTabInView>`: keeps the selected tab's label in view when the row of labels pages. Material scrolls
 * to the selected label once, before its arrows show; the arrows then take ~64 px and the label of a far tab opened by
 * a link (Clusters, Stand-outs; Gaps on a phone) is left half under the "next" arrow. This scrolls to the label again
 * whenever the labels' box changes size (the arrows appearing, a window resize). It uses the group's header
 * (`_tabHeader._scrollToLabel`, public in Material's typings), which only moves the row when the label is not fully
 * visible, so a row the reader paged stays where it is until the box resizes.
 */
@Directive({ selector: 'mat-tab-group[lxTabInView]' })
export class TabInViewDirective {
  private readonly group = inject(MatTabGroup);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const labels = this.element.querySelector('.mat-mdc-tab-label-container');
      if (!labels || typeof ResizeObserver === 'undefined') {
        return;
      }
      const sizes = new ResizeObserver(() => this.reveal());
      sizes.observe(labels);
      destroyRef.onDestroy(() => sizes.disconnect());
    });
  }

  /** Scrolls the row so the selected label is fully visible (nothing when it already is). */
  reveal(): void {
    this.group._tabHeader?._scrollToLabel(this.group.selectedIndex ?? 0);
  }
}
