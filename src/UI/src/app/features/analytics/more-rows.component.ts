import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  model,
  Signal,
  WritableSignal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { formatNumber } from '../../core/i18n/format';
import { focusIfLost } from '../../shared/ui/lost-focus';
import { IconComponent } from '../../shared/ui/icon/icon.component';

/** How many rows a long table draws at first and adds per "Show more". */
const ROWS_PER_PAGE = 50;

/** How many rows of a table are drawn; back to one page when its rows change. */
export function rowsShown(rows: Signal<readonly unknown[]>): WritableSignal<number> {
  return linkedSignal({ source: rows, computation: () => ROWS_PER_PAGE });
}

/** Whether a `<details>` is open, for a table drawn only then; a new element (the results came back) starts closed. */
export function openedDetails(
  details: Signal<ElementRef<HTMLDetailsElement> | undefined>,
): WritableSignal<boolean> {
  return linkedSignal({ source: () => details()?.nativeElement, computation: () => false });
}

/**
 * "Show 50 more" under a table that can hold every municipality: only the rows drawn cost anything while the page
 * answers the pointer. The button goes with the last rows; the focus it had moves to the table's scrolling box.
 */
@Component({
  selector: 'lx-more-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton],
  template: `
    @if (left() > 0) {
      <button matButton type="button" class="more" (click)="showMore()">
        <lx-icon name="expand_more" matButtonIcon class="lx-nudge-down" />{{ label() }}
      </button>
    }
  `,
  styles: `
    :host {
      display: block;
      text-align: center;
    }
    @media (pointer: coarse) {
      .more {
        min-height: 44px;
      }
    }
  `,
})
export class MoreRowsComponent {
  private readonly injector = inject(Injector);

  /** Rows of the table not drawn yet. */
  readonly left = input.required<number>();
  /** Rows drawn. */
  readonly shown = model.required<number>();
  /** The table's scrolling box; it can take the focus. */
  readonly scroller = input.required<HTMLElement>();

  protected readonly label = computed(() => {
    const count = formatNumber(Math.min(ROWS_PER_PAGE, this.left()));
    return $localize`:Button under the results table that draws more rows; count how many@@placeFinder.results.more:Show ${count}:count: more`;
  });

  protected showMore(): void {
    this.shown.update((n) => n + ROWS_PER_PAGE);
    void focusIfLost(Promise.resolve(), () => this.scroller(), this.injector);
  }
}
