import { iconPath, loadMoreIcons } from '../../../core/config/icon-loader';
import { IconName } from '../../../core/config/icons.constants';
import { ColorTheme, glyphInk, themedColor } from '../../../core/theme/palette';
import { LINE_DASH, LINE_ICON, OUTLINED_OPACITY } from './marker-style';

/**
 * The map's marks drawn on a canvas: the images its layers show (`map-icons.ts`) and the legend under a downloaded image,
 * so both are the same marks.
 */

/** The icons' view box ("0 -960 960 960"). */
const VIEW_BOX = 960;
const LINE_WIDTH = 3;
const RING_WIDTH = 2;

/** What a map layer draws for one kind of thing. */
export interface MapMark {
  /** A point (`ring`: outlined), a line (`dashes`: dashed), a filled area, or the arrow of a moving point. */
  readonly shape: 'disc' | 'ring' | 'line' | 'dashes' | 'area' | 'arrow';
  /** As the layer has it (light theme). */
  readonly color: string;
  /** What stands in the point or along the line. */
  readonly icon?: IconName | null;
  /** A disc's or ring's own radius (px) where its size says something; at most half of {@link MARK_SIDE}. */
  readonly radius?: number;
}

/** The side of the square a {@link MapMark} is drawn in, in CSS pixels. */
export const MARK_SIDE = 2 * LINE_ICON.radius;

/** Resolves when the icons of these marks can be drawn. */
export async function markIconsReady(marks: readonly MapMark[]): Promise<void> {
  if (marks.some((m) => m.icon && !iconPath(m.icon))) {
    await loadMoreIcons();
  }
}

/** Draws a mark in the square whose top left corner is (x, y). */
export function drawMark(
  context: CanvasRenderingContext2D,
  mark: MapMark,
  x: number,
  y: number,
  theme: ColorTheme,
): void {
  const color = themedColor(mark.color, theme);
  const half = MARK_SIDE / 2;
  const radius = Math.min(mark.radius ?? half, half);
  const [cx, cy] = [x + half, y + half];
  const icon = (ink: string): void => {
    const path = mark.icon ? iconPath(mark.icon) : '';
    if (path) {
      const { icon: side } = LINE_ICON;
      drawIcon(context, path, ink, cx - side / 2, cy - side / 2, side);
    }
  };
  switch (mark.shape) {
    case 'disc':
      drawDisc(context, color, cx, cy, mark.icon || mark.radius ? radius : radius / 2);
      icon(glyphInk(color, theme));
      return;
    case 'ring':
      context.save();
      context.globalAlpha = OUTLINED_OPACITY;
      drawDisc(context, color, cx, cy, radius);
      context.restore();
      context.strokeStyle = color;
      context.lineWidth = RING_WIDTH;
      context.beginPath();
      context.arc(cx, cy, radius - RING_WIDTH / 2, 0, 2 * Math.PI);
      context.stroke();
      icon(color);
      return;
    case 'area':
      context.fillStyle = color;
      context.fillRect(x + 2, y + 2, MARK_SIDE - 4, MARK_SIDE - 4);
      return;
    case 'arrow':
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(cx, cy - radius / 2);
      context.lineTo(cx + radius / 2, cy + radius / 4);
      context.lineTo(cx - radius / 2, cy + radius / 4);
      context.fill();
      return;
    default:
      context.save();
      context.strokeStyle = color;
      context.lineWidth = LINE_WIDTH;
      context.setLineDash(mark.shape === 'dashes' ? LINE_DASH.map((n) => n * LINE_WIDTH) : []);
      context.beginPath();
      context.moveTo(x, cy);
      context.lineTo(x + MARK_SIDE, cy);
      context.stroke();
      context.restore();
      if (mark.icon) {
        drawDisc(context, color, cx, cy, radius);
        icon(glyphInk(color, theme));
      }
  }
}

export function drawDisc(
  context: CanvasRenderingContext2D,
  color: string,
  x: number,
  y: number,
  radius: number,
): void {
  context.fillStyle = color;
  context.beginPath();
  context.arc(x, y, radius, 0, 2 * Math.PI);
  context.fill();
}

/** Fills an icon in a square of `side` whose top left corner is (x, y). */
export function drawIcon(
  context: CanvasRenderingContext2D,
  path: string,
  ink: string,
  x: number,
  y: number,
  side: number,
): void {
  context.save();
  context.translate(x, y + side);
  context.scale(side / VIEW_BOX, side / VIEW_BOX);
  context.fillStyle = ink;
  context.fill(new Path2D(path));
  context.restore();
}
