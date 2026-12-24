import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { formatNumber } from '../../../core/i18n/format';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import { showAllLabel, showAllName } from '../../../shared/ui/connected-data/connected-texts';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { RankPlotComponent } from '../overview/rank-plot.component';
import { StandOutGroup } from '../place-tab-views';
import { tabQuery } from '../place-tabs';
import { OpenedStandOuts } from './opened-stand-outs.service';

/** How many values of a category are listed first. */
export const STAND_OUTS_SHOWN = 3;
/** A category with no more than this many is listed whole: a button that hides one or two values saves nothing. */
export const STAND_OUTS_WHOLE = 5;

/**
 * One list of the Stands out tab (ADR-0126): the values by category, each category named once with a link to its tab
 * and a count, its first few values, and a button that lists them all. What is held back is always counted.
 */
@Component({
  selector: 'lx-place-stand-out-groups',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton, RankPlotComponent, RouterLink],
  templateUrl: './stand-out-groups.component.html',
  styleUrl: './stand-out-groups.component.scss',
})
export class StandOutGroupsComponent {
  readonly placeId = input.required<string>();
  readonly side = input.required<'top' | 'bottom'>();
  readonly groups = input.required<readonly StandOutGroup[]>();

  private readonly opened = inject(OpenedStandOuts);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly tabQuery = tabQuery;

  protected readonly views = computed(() =>
    this.groups().map((g) => {
      const total = g.rows.length;
      const whole = total <= STAND_OUTS_WHOLE || this.opened.has(this.keyOf(g.id));
      return {
        id: g.id,
        name: g.name,
        icon: categoryIcon(g.id),
        rows: whole ? g.rows : g.rows.slice(0, STAND_OUTS_SHOWN),
        whole,
        count: whole ? formatNumber(total) : shownOf(STAND_OUTS_SHOWN, total),
        showAll: showAllLabel(total),
        showAllName: showAllName(total, g.name),
      };
    }),
  );

  /** Lists the whole category; the pressed button is gone then, so the keyboard goes on at the first value it added. */
  protected showAll(id: string): void {
    this.opened.open(this.keyOf(id));
    afterNextRender(
      () => {
        const names = this.host.nativeElement.querySelectorAll<HTMLElement>(
          `[data-category="${CSS.escape(id)}"] .row a.name`,
        );
        names[STAND_OUTS_SHOWN]?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  private keyOf(id: string): string {
    return `${this.placeId()}/${this.side()}/${id}`;
  }
}

function shownOf(shown: number, total: number): string {
  return $localize`:Beside a category's name in the list of values where a place stands out, how many are shown of how many, e.g. 3 of 58@@placeTabs.standOut.shownOf:${formatNumber(shown)}:shown: of ${formatNumber(total)}:total:`;
}
