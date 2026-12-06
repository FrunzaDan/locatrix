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
import { LabelLayout, UniversalTransition } from 'echarts/features';
import { CanvasRenderer } from 'echarts/renderers';
import { echartsTheme, echartsThemeName } from './chart-theme';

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
  // The correlation chart's dots move from one case to the next, each place to its new position (analytics wave).
  UniversalTransition,
  CanvasRenderer,
]);

// The palette's light and dark chart themes (D12); chart components pick one with `[theme]`.
for (const theme of ['light', 'dark'] as const) {
  echarts.registerTheme(echartsThemeName(theme), echartsTheme(theme));
}

export { echarts };
