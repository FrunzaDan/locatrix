import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { placeLink } from '../../../shared/url/app-links';
import { formatValue } from '../../../core/i18n/format';
import { CorrelationData } from './correlation-data.service';
import { CorrelationChart } from './correlation-chart.service';

/**
 * "Places far from the line" under the 2D chart ({@link CorrelationChart.extremes}): an up and a down list, linked to
 * the places' pages; sensitive data in alphabetical order with no ranking words (ADR-0048). Re-created for each case,
 * so its lines rise again; none while the next case loads.
 */
@Component({
  selector: 'lx-correlation-extremes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent],
  templateUrl: './correlation-extremes.component.html',
  styleUrl: './correlation-extremes.component.scss',
})
export class CorrelationExtremesComponent {
  private readonly data = inject(CorrelationData);
  private readonly chart = inject(CorrelationChart);

  protected readonly holding = this.chart.holding;
  protected readonly extremesList = this.chart.extremesList;

  protected placeCommands(id: string): readonly string[] {
    return placeLink(id).commands;
  }

  protected formatX(value: number): string {
    return formatValue(value, this.data.xAxis().unit, this.data.xAxis().decimals);
  }

  protected formatY(value: number): string {
    return formatValue(value, this.data.yAxis().unit, this.data.yAxis().decimals);
  }
}
