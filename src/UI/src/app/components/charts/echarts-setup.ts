/**
 * Tree-shaken ECharts build (ADR-0007): register only what Locatrix uses. Loaded lazily by ngx-echarts,
 * so the chart library is not part of the initial bundle.
 */
import { LineChart, ScatterChart } from 'echarts/charts';
import {
  DatasetComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  MarkPointComponent,
  TooltipComponent,
} from 'echarts/components';
import * as echarts from 'echarts/core';
import { LabelLayout } from 'echarts/features';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([
  LineChart,
  ScatterChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkPointComponent,
  MarkLineComponent,
  DatasetComponent,
  LabelLayout,
  CanvasRenderer,
]);

export { echarts };
