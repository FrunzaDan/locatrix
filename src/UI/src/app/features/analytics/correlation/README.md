# correlation-panel

The Analytics correlation tabs (2D and 3D): `lx-correlation-panel` and its parts. What they show and why:
`ai_docs/web/web-correlation.md`.

`correlation-panel.component` holds the inputs, layout and view states and provides the services below (one instance
per panel); its children inject them. Shared types and helpers: `correlation-model.ts`.

| Service                | Concern                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------- |
| `CorrelationSelection` | indicator per axis, level, periods, % change starts, computed axes, lag: each from the link or a default |
| `CorrelationData`      | observations, dot size by population, values and points, log scales, axes as drawn                       |
| `CorrelationExamples`  | example questions: gallery state, stepping, the case shown                                               |
| `CorrelationReading`   | r, the reading, three-way, paradox check, residual view, r by lag, caveats                               |
| `CorrelationChart`     | dot colours, sizes and tooltips, keys, extremes                                                          |
| `CorrelationNotices`   | why parts of the link were not used                                                                      |
| `CorrelationExport`    | CSV, image footer, residual CSV notes                                                                    |

Computed axes (ADR-0092): `axis-combine.ts` and `correlation-combine.ts`. `xBase()` is an axis's own indicator as
published; `xOption()` is what the axis shows.

Sub-folders: `linked/` ("Pick out places" under the 2D chart; off for 3D and for sensitive data, ADR-0048) and
`matrix/` (the matrix of many pairs on the 2D tab).
