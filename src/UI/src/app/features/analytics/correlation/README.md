# correlation-panel

The Analytics correlation tabs (2D and 3D): `lx-correlation-panel` and its parts. What they show and why:
`ai_docs/web-correlation.md`. Split by concern in modularity wave M3 (ADR-0062); no behaviour, text or look changed.

## Wiring

- `correlation-panel.component`: the inputs (query parameters), the layout, the view states, and the resolved
  state sent to the page (`stateChange`, with the notices). It provides the services below and calls
  `CorrelationSelection.connect()` with its inputs; its children inject the services (they live only in this panel).
- `correlation-model.ts`: shared types (`CorrelationParams`, `AxisKey`, `AxisValues`, `CorrelationPoint`) and helpers.

## Services (one instance per panel, `providers` of the panel)

| Service                | Concern                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| `CorrelationSelection` | indicator per axis, level, periods, % change starts, lag: each from the link or a default |
| `CorrelationData`      | observations, dot size by population, values and points, log scales, axes as drawn        |
| `CorrelationExamples`  | example questions: gallery state, stepping, the case shown, `identity` (two sources)      |
| `CorrelationReading`   | r, the reading, three-way, paradox check, residual view, r by lag, caveats                |
| `CorrelationChart`     | dot colours, sizes and tooltips, keys, the 2D frame held while loading, extremes          |
| `CorrelationNotices`   | why parts of the link were not used                                                       |
| `CorrelationExport`    | CSV, image footer, residual CSV notes                                                     |

## Children

- `lx-correlation-controls` (axes, options, level), `lx-correlation-cases` (stepper and case box),
  `lx-correlation-stats` (chips, association, caveats; the host is the `.stats` column).
- `lx-correlation-chart-2d`, `lx-correlation-chart-3d` (lazy echarts-gl inside `lx-scatter3d-chart`),
  `lx-correlation-dot-key`, `lx-correlation-extremes`.
- `lx-correlation-reading` (residuals, reading, lag table, explainer), `lx-correlation-table` (table and CSV).
- Input-only parts: `lx-correlation-gallery`, `lx-correlation-stat`, `lx-correlation-residuals`.

Specs: the panel is tested through Analytics (`analytics/*.spec.ts`) and the e2e specs `correlation-*`,
`analytics-*`, `image-export`; texts in `correlation-texts.ts`, `gallery-texts.ts`, `residual-texts.ts`.
