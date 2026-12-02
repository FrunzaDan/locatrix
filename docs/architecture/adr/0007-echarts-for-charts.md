# ADR-0007: Apache ECharts for charts

**Status:** Accepted (2026-12-02)

## Decision
Apache ECharts 6 via ngx-echarts 22 (verified Angular 22 peer support), tree-shaken (`echarts/core` with
explicit chart/component registration).

## Alternatives
Chart.js (simpler, fewer analytics features), D3 (low-level, high effort), Highcharts (commercial licence),
Plotly (large bundle).

## Consequences
+ Line/bar/scatter/heatmap, dataZoom, large-data modes, theming, Apache-2.0 licence.
− Option-object API is verbose. Mitigation: build options in small typed factory functions in `shared/ui`.
