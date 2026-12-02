import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { Icon } from '../../shared/ui/icon';
import { LineChart, LineSeries } from '../../shared/ui/charts/line-chart';
import { formatPeriod, formatRank, formatValue } from '../../shared/util/format';

export interface EntityDetail {
  readonly id: string;
  readonly name: string;
  readonly levelLabel: string;
  /** Short reference line under the name, e.g. kind and county of a municipality. */
  readonly context?: string;
  readonly value: number | undefined;
  readonly rank: number | undefined;
  readonly of: number;
  readonly series: readonly LineSeries[];
}

/** Details of the selected entity: value, rank, and its time series (optionally with the national reference). */
@Component({
  selector: 'lx-entity-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LineChart, MatIconButton, Icon],
  template: `
    <header>
      <div>
        <div class="level">{{ detail().levelLabel }}</div>
        <h2>{{ detail().name }}</h2>
        @if (detail().context) {
          <div class="context lx-muted">{{ detail().context }}</div>
        }
      </div>
      <button matIconButton type="button" (click)="closed.emit()" aria-label="Clear selection">
        <lx-icon name="close" />
      </button>
    </header>
    <div class="value">{{ format(detail().value) }}</div>
    <div class="lx-muted">
      {{ indicatorName() }} · {{ periodLabel() }}
      @if (detail().rank) {
        · {{ rankLabel() }}
      }
    </div>
    @if (detail().series.length > 0 && detail().series[0].points.length > 1) {
      <h3>Trend</h3>
      <lx-line-chart
        [series]="detail().series"
        [unit]="unit()"
        [decimals]="decimals()"
        [height]="220"
      />
    }
  `,
  styles: `
    :host {
      display: block;
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
    }
    .level {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--lx-text-secondary);
      font-weight: 600;
    }
    h2 {
      margin: 2px 0 12px;
      font-size: 20px;
    }
    .context {
      margin: -8px 0 12px;
      font-size: 13px;
    }
    h3 {
      margin: 20px 0 8px;
      font-size: 13px;
      color: var(--lx-text-secondary);
      font-weight: 600;
    }
    .value {
      font-size: 28px;
      font-weight: 650;
      letter-spacing: -0.02em;
    }
  `,
})
export class EntityPanel {
  readonly detail = input.required<EntityDetail>();
  readonly indicatorName = input('');
  readonly unit = input('');
  readonly decimals = input(0);
  readonly period = input<string | undefined>();
  readonly closed = output<void>();

  protected format(value: number | undefined): string {
    return formatValue(value, this.unit(), this.decimals());
  }

  protected rankLabel(): string {
    return formatRank(this.detail().rank, this.detail().of);
  }

  protected periodLabel(): string {
    return formatPeriod(this.period());
  }
}
