import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { formatNumber } from '../../../../core/i18n/format';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { DATA_TAB, STAND_OUT_BOTTOM, STAND_OUT_TAB, STAND_OUT_TOP } from '../../place-tabs';

/** What the strip counts: the place's values on the page and the level's datasets. */
export interface OverviewCoverage {
  readonly values: number;
  readonly categories: number;
  readonly datasets: number;
  readonly published: number;
  /** `datasets / published`, for the ring only. */
  readonly share: number;
}

/** How many values each list of the Stands out tab has. */
export interface OverviewTenths {
  readonly top: number;
  readonly bottom: number;
}

/**
 * The big numbers under the Overview's map (2026-12-09): the values and categories on the page, how many values are
 * in the top and bottom tenth (counts of published positions, each linking to its list in Stands out), and how many of the level's
 * datasets have a value here (a ring, linking to Data and sources).
 */
@Component({
  selector: 'lx-place-stat-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatTooltip, RouterLink],
  templateUrl: './place-stat-strip.component.html',
  styleUrl: './place-stat-strip.component.scss',
})
export class PlaceStatStripComponent {
  readonly coverage = input.required<OverviewCoverage>();
  /** Null: no value can stand out here (the country, or too few places of the level), so the counts are left out. */
  readonly tenths = input.required<OverviewTenths | null>();
  /** Whether the Stands out tab has a list of each side: its number leads straight to it, else to the tab. */
  readonly lists = input<{ readonly top: boolean; readonly bottom: boolean }>({
    top: false,
    bottom: false,
  });
  /** The places of the level in the plural, e.g. "counties". */
  readonly places = input.required<string>();

  protected readonly standOutTab = STAND_OUT_TAB;
  protected readonly dataTab = DATA_TAB;
  protected readonly topList = computed(() => (this.lists().top ? STAND_OUT_TOP : undefined));
  protected readonly bottomList = computed(() =>
    this.lists().bottom ? STAND_OUT_BOTTOM : undefined,
  );
  protected readonly formatCount = (n: number): string => formatNumber(n);

  protected readonly topText = computed(() => {
    const places = this.places();
    return $localize`:Caption under a big number on a place's overview, how many of its values are among the top 10% of places of its level; PLACES e.g. counties@@placeOverview.stats.topTenth:Values in the top 10% of ${places}:places:`;
  });
  protected readonly bottomText = computed(() => {
    const places = this.places();
    return $localize`:Caption under a big number on a place's overview, how many of its values are among the bottom 10% of places of its level; PLACES e.g. counties@@placeOverview.stats.bottomTenth:Values in the bottom 10% of ${places}:places:`;
  });
  protected readonly topHint = computed(() => {
    const places = this.places();
    return $localize`:Tooltip of how many of a place's values are in the top 10%; PLACES e.g. counties@@placeOverview.stats.topHint:Values better than in at least 90% of ${places}:places: (or higher, when there is no better side, such as population). Values that many places share are not counted. Click to see what stands out.`;
  });
  protected readonly bottomHint = computed(() => {
    const places = this.places();
    return $localize`:Tooltip of how many of a place's values are in the bottom 10%; PLACES e.g. counties@@placeOverview.stats.bottomHint:Values where at most 10% of ${places}:places: do worse (or have less, when there is no better side, such as population). Values that many places share are not counted. Click to see what stands out.`;
  });
}
