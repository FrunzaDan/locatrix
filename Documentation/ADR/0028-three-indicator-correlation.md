# ADR-0028: Correlation (2D) and Correlation (3D) tabs, a written reading, and echarts-gl for the 3D chart

**Status:** Accepted (2026-12-03, owner request: "prepare the ground work for 3d charts/correlations", "split the
correlation tab in correlation (2d) and correlation (3d)"). Extends the analytics URL (ADR-0008) and the charts rule
(every chart has a table view and a CSV).

## Context
The correlation tab showed one scatter of two indicators with Pearson r. Readers asked two things it could not answer:
"what am I looking at?" (r alone says little to most people) and "is it really X, or a third thing behind both?"
(wealth behind doctors, cities behind EVs). The example questions (step 1 of the correlation plan) made both questions
concrete. A third indicator needs a 3D view, and ECharts' 3D series live in a separate package, echarts-gl.

## Options
1. **Third indicator as colour or bubble size on the 2D scatter.** Cheap, no new dependency, but colour and size are
   read poorly as quantities and the colour rule (better / worse against a reference) does not fit a third axis.
2. **One tab with an optional Z.** Mixes two different readings (two-way and three-way) in one panel; links and
   examples become ambiguous.
3. **Two tabs, one panel component in two modes**, with a rotatable 3D scatter (echarts-gl) and a numeric reading
   (partial correlation) that does not depend on seeing the 3D chart.

## Decision
Option 3.
- **Tabs and URL:** `tab=correlation` ("Correlation (2D)") and `tab=correlation3d` ("Correlation (3D)") share
  `x/xperiod/y/yperiod/level`; the 3D tab adds `z/zperiod` (default: an indicator of a third dataset with the level).
  The 2D tab passes `z` through untouched, so switching tabs keeps the view. Levels: those all shown indicators share.
- **Examples:** `CorrelationTemplate.z` (optional). A template with `z` is offered only on the 3D tab, one without only
  on the 2D tab; `z` must be published too. 14 two-indicator and 6 three-indicator examples, chosen by computing r, ρ
  and partial r on the published data; their texts ask and point, never state a number.
- **Reading (both tabs, `utils/correlation-reading.ts`, `utils/stats.ts`):** sentences built only from the points
  shown: the trend line slope in a round step (1/2/5 × 10ᵏ near one SD of X), R², Spearman ρ when it differs from r by
  ≥ 0.2, the most influential place (r without it, when it moves r by ≥ 0.1), places ≥ 2 SD from the line (≤ 3 each
  side, named on the chart), a crowded axis (≥ 60 % of places in its lowest tenth). 3D: r(X,Y), r(X,Z), r(Y,Z), the
  partial r(X,Y | Z), R² from X vs from X and Z, and a verdict (Z explains / hides / reverses / changes little) with a
  0.15 gap and a 0.1 sign floor. A "How to read this chart" explainer per tab. The CSV notes carry the same numbers.
- **3D chart (`charts/scatter3d-chart`):** echarts-gl 2.1.0 (MIT; its deps claygl BSD-2-Clause, zrender BSD-3-Clause,
  checked from their LICENSE files). Its ES build deep-imports `echarts/lib/...` without extensions, which the Angular
  builder cannot resolve, so `charts/echarts-gl-setup.ts` imports `echarts-gl/dist/echarts-gl.min.js`, which registers
  itself on the CommonJS `echarts/dist/echarts.js` it requires: a second ECharts instance, given to this component only
  through its own `provideEchartsCore`. Both files are in `allowedCommonJsDependencies`. Loaded lazily on the 3D tab.
  X across, Z in depth, Y up; drag to turn, wheel to zoom; tooltip with all three values.
- **Fallback:** no WebGL → a message; the stats, the reading and the table (with a Z column) carry everything the chart
  shows, so the tab stays usable with a screen reader or without WebGL.

## Consequences
+ Readers get the numbers explained in words, and can test a "third factor" themselves on any three indicators.
+ The initial bundle is unchanged; the 2D tab keeps the tree-shaken ECharts.
− The 3D tab loads a ~1.8 MB (≈ 450 kB compressed) chunk holding a second, full ECharts build. Revisit if echarts-gl
  ships extension-ful ESM imports (then it can share the tree-shaken instance).
− A rotating 3D scatter is hard to read precisely; the partial correlation is the reliable reading, the chart a guide.
− Partial correlation is linear and assumes Z acts the same everywhere; the explainer says so.
- The % change between two periods (plan step B2, approved) is decided in [ADR-0030](0030-values-computed-in-the-browser.md) (2026-12-04).
