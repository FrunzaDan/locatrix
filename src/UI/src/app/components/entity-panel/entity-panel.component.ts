import { IconName } from '../../constants/icons.constants';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { IconComponent } from '../icon/icon.component';
import { LineChartComponent, LineSeries } from '../charts/line-chart/line-chart.component';
import { formatPeriod, formatRank, formatValue } from '../../utils/format';
import { Verdict } from '../../utils/color-scale';
import { ValueFlag } from '../../utils/flags';
import { ValueFlagComponent } from '../value-flag/value-flag.component';

export interface EntityDetail {
  readonly id: string;
  readonly name: string;
  readonly levelLabel: string;
  /** Short reference line under the name, e.g. kind and county of a municipality. */
  readonly context?: string;
  readonly value: number | undefined;
  /** Better or worse than the national value, for indicators with a direction (ADR-0015). */
  readonly comparison?: {
    readonly verdict: Verdict;
    readonly text: string;
    /** Thumbs (better/worse) or arrows (higher/lower), from `verdictIcon`. */
    readonly icon: IconName | null;
    /** Colour class of the icon, from `verdictClass` (green, red, or ochre for "lower"). */
    readonly tone: string;
  };
  readonly rank: number | undefined;
  readonly of: number;
  /** The source's status flag on the value (ADR-0009 amendment). */
  readonly flag?: ValueFlag | null;
  readonly series: readonly LineSeries[];
}

/** Details of the selected entity: value, rank, and its time series (optionally with the national reference). */
@Component({
  selector: 'lx-entity-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LineChartComponent, MatIconButton, IconComponent, ValueFlagComponent],
  templateUrl: './entity-panel.component.html',
  styleUrl: './entity-panel.component.scss',
})
export class EntityPanelComponent {
  readonly detail = input.required<EntityDetail>();
  readonly indicatorName = input('');
  readonly unit = input('');
  readonly decimals = input(0);
  readonly period = input<string | undefined>();
  /** What rank 1 means: the best place (indicator with a direction) or the highest value. */
  readonly rankOrder = input<'best' | 'highest'>('highest');
  readonly closed = output<void>();

  protected format(value: number | undefined): string {
    return formatValue(value, this.unit(), this.decimals());
  }

  protected rankLabel(): string {
    return formatRank(this.detail().rank, this.detail().of, this.rankOrder());
  }

  protected periodLabel(): string {
    return formatPeriod(this.period());
  }
}
