# ADR-0028: Correlation (2D) and Correlation (3D) tabs, a written reading, and echarts-gl for the 3D chart

**Status:** Accepted (2026-12-03, owner request). Every chart keeps a table view and a CSV.

## Context
The correlation tab showed one scatter with Pearson r. Readers asked "what am I looking at?" and "is a third thing
behind both?". A third indicator needs a 3D view; ECharts' 3D series are in echarts-gl. Colour or bubble size for the
third indicator (poorly read) and one tab with optional Z (ambiguous links) were rejected.

## Decision
- **Tabs and URL**: `tab=correlation` and `tab=correlation3d` share `x/xperiod/y/yperiod/level`; 3D adds `z/zperiod`.
- **Examples**: templates with `z` only on the 3D tab; texts ask and point, never state a number.
- **Reading** (`correlation-reading.ts`, `stats.ts`): sentences from the points shown: trend slope, R², Spearman ρ when
  it differs from r by ≥ 0.2, influential places, outliers ≥ 2 SD, crowded axes. 3D: pairwise r, partial r(X,Y | Z),
  R² with and without Z, a verdict (explains / hides / reverses / changes little). CSV notes carry the same numbers.
- **3D chart**: echarts-gl 2.1.0 (MIT; claygl BSD-2-Clause, zrender BSD-3-Clause), loaded from its dist bundle on its
  own ECharts instance (its ES build cannot be resolved by the Angular builder), lazily on the 3D tab.
- **Fallback**: no WebGL → a message; stats, reading and table carry everything.

## Consequences
+ Numbers explained in words; readers can test a third factor on any three indicators.
− The 3D tab loads a ~1.8 MB (≈ 450 kB compressed) chunk with a second ECharts build.
− Partial correlation is linear; the explainer says so. Change values are in ADR-0030.
