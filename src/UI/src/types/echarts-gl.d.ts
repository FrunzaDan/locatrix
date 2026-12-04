/**
 * echarts-gl (MIT, with claygl BSD-2-Clause) ships no type definitions. Its prebuilt bundle is imported only for its
 * side effect: it registers the 3D series and components on the CommonJS build of ECharts it requires (ADR-0028).
 */
declare module 'echarts-gl/dist/echarts-gl.min.js';

/** ECharts' CommonJS build, the instance echarts-gl registers on: the same API as `echarts/core`. */
declare module 'echarts/dist/echarts.js' {
  export * from 'echarts/core';
}
