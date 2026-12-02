import { CHART_INK, FONT_FAMILY } from '../../utils/palette';

/** Shared recessive chrome for all charts: hairline grid, secondary-ink axes, no dashed rules. */
export const AXIS_LABEL = { color: CHART_INK.secondary, fontFamily: FONT_FAMILY, fontSize: 11 };

export const VALUE_AXIS_BASE = {
  type: 'value' as const,
  axisLabel: AXIS_LABEL,
  splitLine: { lineStyle: { color: CHART_INK.grid, type: 'solid' as const, width: 1 } },
  axisLine: { show: false },
  nameTextStyle: { color: CHART_INK.secondary, fontFamily: FONT_FAMILY, fontSize: 11 },
};

export const TOOLTIP_BASE = {
  backgroundColor: '#ffffff',
  borderColor: 'rgba(11,11,11,0.10)',
  borderWidth: 1,
  textStyle: { color: CHART_INK.primary, fontFamily: FONT_FAMILY, fontSize: 12 },
  extraCssText: 'box-shadow: 0 2px 8px rgba(11,11,11,0.12); border-radius: 8px;',
};

export const TEXT_STYLE = { fontFamily: FONT_FAMILY, color: CHART_INK.primary };
