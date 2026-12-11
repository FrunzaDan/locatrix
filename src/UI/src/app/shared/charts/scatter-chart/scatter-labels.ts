import type { ECharts } from 'echarts/core';
import { FONT_FAMILY } from '../../../core/theme/palette';
import { ChartChrome } from '../chart-theme';
import { LabelSide, LabelSpot, PixelBox } from '../label-placement';
import type { ScatterPoint } from './scatter-chart.component';

/** Place names on the scatter chart: how a placed name ({@link LabelSpot}) is drawn and measured. */

/** No names placed yet (the chart has not drawn the current points). */
export const NO_SPOTS: ReadonlyMap<string, LabelSpot> = new Map();
/** Names: 11 px, the reading's own names in bold; a halo in the chart's surface colour over grid and trend lines. */
export const LABEL_FONT_SIZE = 11;
export const HALO = 3;
/** Space between a dot's ring and its name, px. */
export const LABEL_GAP = 4;
const DEFAULT_DOT = 10;

export function labelFont(strong: boolean): string {
  return `${strong ? 600 : 400} ${LABEL_FONT_SIZE}px ${FONT_FAMILY}`;
}

/** A dot's radius in px with its ring (1–2 px). */
export function dotRadius(p: ScatterPoint): number {
  return (p.size ?? DEFAULT_DOT) / 2 + 1;
}

/**
 * A point's label on one side of its dot. ECharts places the four sides itself (`distance` from the ring); a corner is
 * given as a point relative to the top-left of the dot's box, where the 45° ray leaves the dot, the text aligned away.
 */
export function labelOption(
  side: LabelSide,
  p: ScatterPoint,
  strong: boolean,
  chrome: ChartChrome,
): Record<string, unknown> {
  const r = dotRadius(p);
  const near = r - r * Math.SQRT1_2 - LABEL_GAP;
  const far = r + r * Math.SQRT1_2 + LABEL_GAP;
  const corners: Partial<Record<LabelSide, [number, number, 'left' | 'right', 'top' | 'bottom']>> =
    {
      topRight: [far, near, 'left', 'bottom'],
      bottomRight: [far, far, 'left', 'top'],
      topLeft: [near, near, 'right', 'bottom'],
      bottomLeft: [near, far, 'right', 'top'],
    };
  const corner = corners[side];
  return {
    show: true,
    ...(corner
      ? { position: [corner[0], corner[1]], align: corner[2], verticalAlign: corner[3] }
      : { position: side, distance: LABEL_GAP }),
    formatter: '{b}',
    color: strong ? chrome.ink.primary : chrome.ink.secondary,
    fontFamily: FONT_FAMILY,
    fontSize: LABEL_FONT_SIZE,
    fontWeight: strong ? 600 : 400,
    textBorderColor: chrome.ink.surface,
    textBorderWidth: HALO,
  };
}

/** The grid's plot area in the chart's pixels (ECharts' grid model; null before the first draw). */
export function plotRect(chart: ECharts): PixelBox | null {
  const model = (chart as unknown as { getModel?: () => unknown }).getModel?.() as
    { getComponent(type: string, index: number): unknown } | undefined;
  const grid = model?.getComponent('grid', 0) as
    | { coordinateSystem?: { getRect(): { x: number; y: number; width: number; height: number } } }
    | undefined;
  const rect = grid?.coordinateSystem?.getRect();
  return rect ? { left: rect.x, top: rect.y, width: rect.width, height: rect.height } : null;
}

let measureContext: CanvasRenderingContext2D | null | undefined;

/** A text's width in px in a CSS font (a canvas measures it; about 6 px a letter where there is none). */
export function textWidth(text: string, font: string): number {
  if (measureContext === undefined) {
    measureContext =
      typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  if (!measureContext) {
    return text.length * 6.5;
  }
  measureContext.font = font;
  return measureContext.measureText(text).width;
}

export function sameSpots(
  a: ReadonlyMap<string, LabelSpot>,
  b: ReadonlyMap<string, LabelSpot>,
): boolean {
  if (b === NO_SPOTS || a.size !== b.size) {
    return false;
  }
  for (const [id, spot] of a) {
    if (b.get(id)?.side !== spot.side) {
      return false;
    }
  }
  return true;
}
