# ADR-0007: Apache ECharts for charts

**Status:** Accepted (2026-12-02)

## Decision
Apache ECharts 6 via ngx-echarts 22, tree-shaken (`echarts/core` with explicit registration). Rejected: Chart.js
(fewer analytics features), D3 (low-level), Highcharts (commercial licence), Plotly (large bundle).

## Consequences
+ Line/bar/scatter/heatmap, dataZoom, large-data modes, theming; Apache-2.0.
− Verbose option objects: build them in small typed factory functions.
