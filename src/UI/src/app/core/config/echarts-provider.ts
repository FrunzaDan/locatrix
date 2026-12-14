import { inject, Provider } from '@angular/core';
import { NGX_ECHARTS_CONFIG, NgxEchartsConfig } from 'ngx-echarts';

/**
 * ECharts, loaded when a chart is first drawn. Each chart component lists this in its `providers`, not the application
 * config, so `ngx-echarts` stays out of the initial bundle (the chart chunks load it anyway). A configuration provided
 * further up (a test's stand-in, a page with its own build as the 3D chart has) is used as it is.
 */
export const ECHARTS_PROVIDER: Provider = {
  provide: NGX_ECHARTS_CONFIG,
  useFactory: (): NgxEchartsConfig =>
    inject(NGX_ECHARTS_CONFIG, { skipSelf: true, optional: true }) ?? {
      echarts: () => import('../../shared/charts/echarts-setup').then((m) => m.echarts),
    },
};
