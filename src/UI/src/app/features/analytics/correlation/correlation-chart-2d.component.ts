import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ScatterChartComponent } from '../../../shared/charts/scatter-chart/scatter-chart.component';
import { ImageExportComponent } from '../../../shared/export/image-export/image-export.component';
import { CorrelationChart } from './correlation-chart.service';
import { CorrelationExport } from './correlation-export.service';
import { CorrelationLink } from './linked/correlation-link.service';

/**
 * The 2D scatter of the correlation panel and its image download. Draws the panel's held frame
 * ({@link CorrelationChart.chartFrame}): while the next case loads the chart stays, then the dots move to their new
 * places; the download waits for the new frame.
 */
@Component({
  selector: 'lx-correlation-chart-2d',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ImageExportComponent, ScatterChartComponent],
  templateUrl: './correlation-chart-2d.component.html',
  styles: ':host { display: block; }',
})
export class CorrelationChart2dComponent {
  private readonly chart = inject(CorrelationChart);

  protected readonly link = inject(CorrelationLink);
  protected readonly chartFrame = this.chart.chartFrame;
  protected readonly holding = this.chart.holding;
  protected readonly focusIds = this.chart.focusIds;
  protected readonly imageFooter = inject(CorrelationExport).imageFooter;
}
