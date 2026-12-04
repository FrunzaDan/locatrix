/**
 * The WebGL part of ECharts (echarts-gl, ADR-0028), loaded only by the 3D correlation chart, so neither the initial
 * bundle nor the 2D charts carry it.
 *
 * echarts-gl's source modules import ECharts internals by paths ECharts 6's `exports` map does not resolve without an
 * extension, so its prebuilt bundle is used. That bundle `require`s `echarts`, which resolves to ECharts' CommonJS
 * build (`dist/echarts.js`), a separate instance from the tree-shaken `echarts/core` of the 2D charts. The 3D chart
 * therefore draws with that instance ({@link echarts3d}), given to it through its own `provideEchartsCore`.
 */
// A namespace import: the CommonJS build marks itself `__esModule`, so it has no default export.
import * as echartsFull from 'echarts/dist/echarts.js';
import * as echartsGl from 'echarts-gl/dist/echarts-gl.min.js';

/**
 * Referenced so the bundler keeps the import: echarts-gl's `sideEffects` list leaves out its prebuilt bundle, so a bare
 * import would be dropped and nothing would register.
 */
export const echartsGlModule: unknown = echartsGl;

/** The ECharts instance the 3D series and components are registered on. */
export const echarts3d = echartsFull;
