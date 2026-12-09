import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatPeriod, formatValue } from '../../../../core/i18n/format';
import { changeIcon } from '../../../../shared/indicators/data-icons';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { RowView } from '../../place-dataset.component';
import { SparklineComponent } from '../../sparkline/sparkline.component';
import { TrendTile } from '../place-overview';

/**
 * "Over time" on the Overview (2026-12-09): small charts of the key values with the longest series, each with its
 * first and latest published value and an arrow for the way it went (direction only; no change is computed or shown).
 */
@Component({
  selector: 'lx-place-trend-tiles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink, SparklineComponent],
  templateUrl: './place-trend-tiles.component.html',
  styleUrl: './place-trend-tiles.component.scss',
})
export class PlaceTrendTilesComponent {
  readonly tiles = input.required<readonly TrendTile[]>();

  protected readonly changeIcon = changeIcon;

  protected formatOf(view: RowView, value: number): string {
    return formatValue(value, view.row.indicator.unit, view.row.indicator.decimals);
  }

  protected periodOf(period: string): string {
    return formatPeriod(period);
  }
}
