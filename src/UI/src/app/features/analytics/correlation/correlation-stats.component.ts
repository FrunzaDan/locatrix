import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { formatNumber } from '../../../core/i18n/format';
import { STAT_ICONS } from './correlation-icons';
import { placeCount } from './correlation-texts';
import { CorrelationStatComponent } from './correlation-stat.component';
import { CorrelationSelection } from './correlation-selection.service';
import { CorrelationData } from './correlation-data.service';
import { CorrelationExamples } from './correlation-examples.service';
import { CorrelationReading } from './correlation-reading.service';
import { CorrelationChart } from './correlation-chart.service';

/**
 * The numbers beside the correlation chart: r, partial r, R², ρ and n as stat chips (and "Same sign in" of the paradox
 * check), the association in words, and the caveats (causation, ecological fallacy, axis notes, coverage gaps, % change
 * exclusions, totals). "Loading" while the next case loads. Reads the panel's services; the host is its `.stats` column.
 */
@Component({
  selector: 'lx-correlation-stats',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CorrelationStatComponent, IconComponent, ViewStateComponent],
  templateUrl: './correlation-stats.component.html',
  styleUrl: './correlation-stats.component.scss',
  host: { class: 'stats', 'aria-live': 'polite' },
})
export class CorrelationStatsComponent {
  private readonly selection = inject(CorrelationSelection);
  private readonly data = inject(CorrelationData);
  private readonly statistics = inject(CorrelationReading);

  protected readonly is3d = this.selection.is3d;
  protected readonly levelNoun = this.selection.levelNoun;
  protected readonly sizeOutline = this.data.sizeOutline;
  protected readonly sizeIndex = this.data.sizeIndex;
  protected readonly identity = inject(CorrelationExamples).identity;
  protected readonly holding = inject(CorrelationChart).holding;
  protected readonly correlation = this.statistics.correlation;
  protected readonly threeWay = this.statistics.threeWay;
  protected readonly withinChip = this.statistics.withinChip;
  protected readonly strengthLabel = this.statistics.strengthLabel;
  protected readonly axisNotes = this.statistics.axisNotes;
  protected readonly gapsLeftOut = this.statistics.gapsLeftOut;
  protected readonly changeCaveats = this.statistics.changeCaveats;
  protected readonly bothTotals = this.statistics.bothTotals;
  protected readonly reading = this.statistics.reading;
  /** Stat chips' icons (UX wave 2). */
  protected readonly statIcons = STAT_ICONS;

  protected fixed(value: number | null, decimals: number): string {
    return formatNumber(value, decimals);
  }

  protected placeCount(n: number): string {
    return placeCount(n);
  }
}
