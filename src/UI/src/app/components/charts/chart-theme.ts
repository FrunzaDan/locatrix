import {
  categoricalColor,
  CATEGORICAL,
  ChartInk,
  chartInk,
  ColorTheme,
  FONT_FAMILY,
} from '../../utils/palette';

/** Shared recessive chrome for all charts in one theme: hairline grid, secondary-ink axes, no dashed rules. */
export interface ChartChrome {
  readonly ink: ChartInk;
  readonly axisLabel: { color: string; fontFamily: string; fontSize: number };
  readonly valueAxisBase: {
    type: 'value';
    axisLabel: { color: string; fontFamily: string; fontSize: number };
    splitLine: { lineStyle: { color: string; type: 'solid'; width: number } };
    axisLine: { show: boolean };
    nameTextStyle: { color: string; fontFamily: string; fontSize: number };
  };
  readonly tooltipBase: {
    backgroundColor: string;
    borderColor: string;
    borderWidth: number;
    textStyle: { color: string; fontFamily: string; fontSize: number };
    extraCssText: string;
  };
  readonly textStyle: { fontFamily: string; color: string };
}

/**
 * The chart chrome of a theme (D12): the palette's chart inks ({@link chartInk}), so a chart drawn in dark mode has a
 * dark tooltip, light text and dark hairlines. Chart components read the theme and rebuild their options on a switch.
 */
export function chartChrome(theme: ColorTheme = 'light'): ChartChrome {
  const ink = chartInk(theme);
  const axisLabel = { color: ink.secondary, fontFamily: FONT_FAMILY, fontSize: 11 };
  const ring = theme === 'dark' ? 'rgba(255,255,255,0.10)' : 'rgba(11,11,11,0.10)';
  return {
    ink,
    axisLabel,
    valueAxisBase: {
      type: 'value',
      axisLabel,
      splitLine: { lineStyle: { color: ink.grid, type: 'solid', width: 1 } },
      axisLine: { show: false },
      nameTextStyle: { color: ink.secondary, fontFamily: FONT_FAMILY, fontSize: 11 },
    },
    tooltipBase: {
      backgroundColor: ink.surface,
      borderColor: ring,
      borderWidth: 1,
      textStyle: { color: ink.primary, fontFamily: FONT_FAMILY, fontSize: 12 },
      extraCssText: 'box-shadow: 0 2px 8px rgba(11,11,11,0.12); border-radius: 8px;',
    },
    textStyle: { fontFamily: FONT_FAMILY, color: ink.primary },
  };
}

/**
 * An ECharts theme from the palette (registered as `lx-light` and `lx-dark` in echarts-setup.ts): the defaults for
 * anything a chart's options leave out (series colours in categorical order, text, legend, tooltip, axes).
 */
export function echartsTheme(theme: ColorTheme): Record<string, unknown> {
  const chrome = chartChrome(theme);
  const axis = {
    axisLine: { lineStyle: { color: chrome.ink.axis } },
    axisLabel: chrome.axisLabel,
    splitLine: { lineStyle: { color: chrome.ink.grid } },
    nameTextStyle: chrome.valueAxisBase.nameTextStyle,
  };
  return {
    color: [...categoricalSlots(theme)],
    backgroundColor: 'transparent',
    textStyle: chrome.textStyle,
    legend: { textStyle: { color: chrome.ink.secondary } },
    tooltip: chrome.tooltipBase,
    categoryAxis: axis,
    valueAxis: axis,
  };
}

/** The ECharts theme name of a theme (see {@link echartsTheme}). */
export function echartsThemeName(theme: ColorTheme): string {
  return `lx-${theme}`;
}

/**
 * Chart motion: series draw in (lines trace, dots rise one after another) and later changes glide over half a
 * second. None under reduced motion (styles.scss turns CSS motion off; ECharts needs telling).
 */
export function chartMotion(): Record<string, unknown> {
  const reduce =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return reduce
    ? { animation: false }
    : {
        animation: true,
        animationDuration: 700,
        animationEasing: 'cubicOut',
        animationDurationUpdate: 450,
        animationEasingUpdate: 'cubicInOut',
      };
}

function categoricalSlots(theme: ColorTheme): string[] {
  return CATEGORICAL.map((_, i) => categoricalColor(i, theme));
}
