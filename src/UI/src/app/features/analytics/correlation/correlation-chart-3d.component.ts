import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Scatter3dChartComponent } from '../../../shared/charts/scatter3d-chart/scatter3d-chart.component';
import { ImageExportComponent } from '../../../shared/export/image-export/image-export.component';
import { CorrelationData } from './correlation-data.service';
import { isSensitive } from '../../../shared/indicators/indicator-traits';
import { CorrelationSelection } from './correlation-selection.service';
import { CorrelationChart } from './correlation-chart.service';
import { CorrelationExport } from './correlation-export.service';

/**
 * The rotatable 3D scatter of the correlation panel (ADR-0028) and its image download. The chart loads its WebGL code
 * (echarts-gl) in a chunk of its own when first shown.
 */
@Component({
  selector: 'lx-correlation-chart-3d',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ImageExportComponent, Scatter3dChartComponent],
  templateUrl: './correlation-chart-3d.component.html',
  styles: ':host { display: block; }',
})
export class CorrelationChart3dComponent {
  private readonly data = inject(CorrelationData);

  private readonly chart = inject(CorrelationChart);
  protected readonly chartPoints = this.chart.chartPoints;
  private readonly selection = inject(CorrelationSelection);
  /** Any of the three indicators is sensitive (ADR-0048): the hover card then has no position bars. */
  protected readonly sensitive = computed(() =>
    [this.selection.xOption(), this.selection.yOption(), this.selection.zOption()].some((o) =>
      isSensitive(o?.indicator),
    ),
  );
  protected readonly labelOrder = this.chart.labelOrder;
  protected readonly xAxis = this.data.xAxis;
  protected readonly yAxis = this.data.yAxis;
  protected readonly zAxis = this.data.zAxis;
  protected readonly logOn = this.data.logOn;
  protected readonly imageFooter = inject(CorrelationExport).imageFooter;
}
