# correlation-panel

The Analytics correlation tabs (2D and 3D): `lx-correlation-panel` and its parts. What they show and why:
`ai_docs/web-correlation.md`. Split by concern in ADR-0062.

## Wiring

- `correlation-panel.component` holds the inputs (query parameters), layout and view states, and sends the resolved
  state to the page (`stateChange`, with notices). It provides the services below (one instance per panel) and calls
  `CorrelationSelection.connect()` with its inputs; its children inject them.
- Shared types and helpers: `correlation-model.ts`.

| Service                | Concern                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| `CorrelationSelection` | indicator per axis, level, periods, % change starts, lag: each from the link or a default |
| `CorrelationData`      | observations, dot size by population, values and points, log scales, axes as drawn        |
| `CorrelationExamples`  | example questions: gallery state, stepping, the case shown, `identity` (two sources)      |
| `CorrelationReading`   | r, the reading, three-way, paradox check, residual view, r by lag, caveats                |
| `CorrelationChart`     | dot colours, sizes and tooltips, keys, the 2D frame held while loading, extremes          |
| `CorrelationNotices`   | why parts of the link were not used                                                       |
| `CorrelationExport`    | CSV, image footer, residual CSV notes                                                     |

## Sub-folders

- `linked/`: "Pick out places" under the 2D chart (`CorrelationLink`: box, above/below trend, highest fifth, map
  clicks). Kept across indicator changes, cleared on a level change; off for 3D and for sensitive data (ADR-0048).
- `matrix/`: the matrix of many pairs on the 2D tab (`cview` in the URL, owned by the page; `MatrixModel`: at most 12
  indicators, a level and a year).

Specs: through Analytics (`analytics/*.spec.ts`) and e2e `correlation-*`, `analytics-*`, `image-export`. Texts:
`correlation-texts.ts`, `gallery-texts.ts`, `residual-texts.ts`, `matrix/matrix-texts.ts`.
