import { computed, Injectable, signal } from '@angular/core';

/**
 * The one place the reader points at on a page, or holds keyboard focus on, lit in every view of the page (ADR-0123): the
 * maps outline it, the charts bring out its dot, the rows of the tables and lists take the accent tint.
 *
 * Provided by a page or a panel (`providers: [PointedPlace]`), never in root: its scope is the views that show the same
 * places. A map, a small map and a scatter chart join by themselves when they find one; a row joins with `lxPointsAt`.
 */
@Injectable()
export class PointedPlace {
  private readonly at = signal<{ readonly id: string; readonly by: object } | null>(null);

  readonly id = computed(() => this.at()?.id ?? null);

  /** `by` points at the place `id`, or at none any more: that ends only its own pointing, never another view's. */
  point(by: object, id: string | null): void {
    if (id !== null) {
      this.at.set({ id, by });
    } else if (this.at()?.by === by) {
      this.at.set(null);
    }
  }

  /** The place another view points at; null when it is `by` itself (it draws its own pointing) or none. */
  elsewhere(by: object): string | null {
    const at = this.at();
    return at && at.by !== by ? at.id : null;
  }
}
