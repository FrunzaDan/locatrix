import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatNumber } from '../../../../core/i18n/format';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { DATA_TAB, STAND_OUT_TAB } from '../../place-tabs';

/** What the strip counts: the place's values on the page and the level's datasets. */
export interface OverviewCoverage {
  readonly values: number;
  readonly categories: number;
  readonly datasets: number;
  readonly published: number;
  /** `datasets / published`, for the ring only. */
  readonly share: number;
}

/** How many ranked values sit in the top and bottom tenth among the places of the level. */
export interface OverviewTenths {
  readonly top: number;
  readonly bottom: number;
  readonly ranked: number;
}

/**
 * The big numbers under the Overview's map (2026-12-09): the values and categories on the page, how many values are
 * in the top and bottom tenth (counts of published positions, linking to Stands out), and how many of the level's
 * datasets have a value here (a ring, linking to Data and sources).
 */
@Component({
  selector: 'lx-place-stat-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  templateUrl: './place-stat-strip.component.html',
  styleUrl: './place-stat-strip.component.scss',
})
export class PlaceStatStripComponent {
  readonly coverage = input.required<OverviewCoverage>();
  readonly tenths = input.required<OverviewTenths>();

  protected readonly standOutTab = STAND_OUT_TAB;
  protected readonly dataTab = DATA_TAB;
  protected readonly formatCount = (n: number): string => formatNumber(n);

  protected tenthText(n: number, top: boolean): string {
    const count = formatNumber(n);
    return top
      ? $localize`:Big number caption on a place's overview, how many of its values are among the top tenth of places of its level@@placeOverview.stats.top:${count}:count: in the top tenth`
      : $localize`:Big number caption on a place's overview, how many of its values are among the bottom tenth of places of its level@@placeOverview.stats.bottom:${count}:count: in the bottom tenth`;
  }
}
