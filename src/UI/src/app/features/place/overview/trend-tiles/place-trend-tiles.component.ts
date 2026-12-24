import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconName } from '../../../../core/config/icons.constants';
import { formatPeriod, formatValue } from '../../../../core/i18n/format';
import { ValueFlag, valueFlag } from '../../../../shared/analytics/flags';
import { changeIcon } from '../../../../shared/indicators/data-icons';
import { indicatorIcon } from '../../../../shared/indicators/topic-icons';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { ValueFlagComponent } from '../../../../shared/ui/value-flag/value-flag.component';
import { RowView } from '../../place-dataset.component';
import { SparklineComponent } from '../../../../shared/charts/sparkline/sparkline.component';
import { PopulationWhoComponent } from '../population-who.component';
import { TrendTile } from '../place-overview';

/**
 * "Over time" on the Overview (2026-12-09): small charts of the key values with the longest series, each with its
 * first and latest published value and an arrow for the way it went (direction only; no change is computed or shown).
 * The small chart breaks at a series break, leaves a gap for a missing period and says it under the line, and hollows
 * a flagged value (`lx-sparkline`, ADR-0080 idea 3); a printed end that the source flags carries its flag in words.
 */
@Component({
  selector: 'lx-place-trend-tiles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    RouterLink,
    SparklineComponent,
    PopulationWhoComponent,
    ValueFlagComponent,
  ],
  templateUrl: './place-trend-tiles.component.html',
  styleUrl: './place-trend-tiles.component.scss',
})
export class PlaceTrendTilesComponent {
  readonly tiles = input.required<readonly TrendTile[]>();

  protected readonly changeIcon = changeIcon;

  protected iconOf({ row }: RowView): IconName {
    return indicatorIcon(row.indicator.id, row.dataset.category, row.dataset.id);
  }

  protected formatOf(view: RowView, value: number): string {
    return formatValue(value, view.row.indicator.unit, view.row.indicator.decimals);
  }

  /** The source's flag on the row's value of `period`, in words; null when it has none. */
  protected flagAt(view: RowView, period: string): ValueFlag | null {
    return valueFlag(view.row.dataset, view.row.series.find((p) => p.period === period)?.flag);
  }

  protected periodOf(period: string): string {
    return formatPeriod(period);
  }
}
