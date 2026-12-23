import { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl';
import { iconPath, loadMoreIcons } from '../../../core/config/icon-loader';
import { IconName, isIconName } from '../../../core/config/icons.constants';
import { FONT_FAMILY } from '../../../core/theme/palette';
import { FeatureIcons } from '../../indicators/thing-icons';
import { drawDisc, drawIcon } from './marker-canvas';
import { GROUP, groupCountText, LINE_ICON, POINT_RING } from './marker-style';

/**
 * The app's own icons and the counts of groups as map images. A symbol layer names what it wants (an icon and its colour,
 * {@link iconImage}; an icon on a disc, {@link discImage}; a number, {@link countImage}); the image is drawn the first time
 * the map asks for it ({@link drawIconsOnDemand}), also after a new basemap style threw the old ones away. So an icon in
 * the table is an icon on the map: nothing else to register. Numbers are images too, as not every basemap has a font to
 * draw text with, and the map without a basemap has none.
 */

const PREFIX = 'lx-icon';
const DISC_PREFIX = 'lx-disc';
const COUNT_PREFIX = 'lx-count';
/** An icon's side on the map at `icon-size` 1, in CSS pixels; drawn finer, so it stays sharp on dense screens. */
export const ICON_PX = 24;
const PIXEL_RATIO = 3;

/** The image id of an icon in a colour. */
export function iconImageId(name: IconName, color: string): string {
  return `${PREFIX}|${name}|${color}`;
}

/** The `icon-image` of a layer whose icon and colour may each depend on the feature. */
export function iconImage(
  icon: FeatureIcons,
  color: string | ExpressionSpecification,
): string | ExpressionSpecification {
  if (typeof icon === 'string' && typeof color === 'string') {
    return iconImageId(icon, color);
  }
  return ['concat', `${PREFIX}|`, iconNames(icon), '|', color] as ExpressionSpecification;
}

/** The `icon-image` of an icon in `ink` on a disc of `color` with a thin `ring`: for lines, which have no point to draw. */
export function discImage(
  icon: FeatureIcons,
  color: string | ExpressionSpecification,
  ink: string | ExpressionSpecification,
  ring: string,
): ExpressionSpecification {
  return [
    'concat',
    `${DISC_PREFIX}|`,
    iconNames(icon),
    '|',
    ink,
    '|',
    color,
    `|${ring}`,
  ] as ExpressionSpecification;
}

/** The `icon-image` of the number an expression gives, written in `ink`. */
export function countImage(
  count: ExpressionSpecification,
  ink: string | ExpressionSpecification,
): ExpressionSpecification {
  return ['concat', `${COUNT_PREFIX}|`, ['to-string', count], '|', ink] as ExpressionSpecification;
}

/** Only the features that have an icon; undefined when all do. */
export function hasIcon(icon: FeatureIcons): ExpressionSpecification | undefined {
  return typeof icon === 'string' || icon.fallback !== null
    ? undefined
    : (['!=', iconNames(icon), ''] as ExpressionSpecification);
}

function iconNames(icon: FeatureIcons): string | ExpressionSpecification {
  if (typeof icon === 'string') {
    return icon;
  }
  const pairs = Object.entries(icon.icons).flat();
  return pairs.length === 0
    ? (icon.fallback ?? '')
    : ([
        'match',
        ['to-string', ['get', icon.property]],
        ...pairs,
        icon.fallback ?? '',
      ] as unknown as ExpressionSpecification);
}

/** Draws each image the map's layers name, when the map first needs it; other missing images are left missing. */
export function drawIconsOnDemand(map: MapLibreMap): void {
  map.setMissingStyleImageResolver(async (id) => {
    const image = await ownImage(id);
    // Two tiles can wait for the same image.
    if (image && !map.hasImage(id)) {
      map.addImage(id, image, { pixelRatio: PIXEL_RATIO });
    }
  });
}

/** The image of an id made here; null for any other. */
async function ownImage(id: string): Promise<ImageData | null> {
  const [prefix, what, ink, disc, ring] = id.split('|');
  if (!ink) {
    return null;
  }
  if (prefix === COUNT_PREFIX) {
    return countPixels(groupCountText(Number(what)), ink);
  }
  if ((prefix !== PREFIX && prefix !== DISC_PREFIX) || !isIconName(what)) {
    return null;
  }
  if (!iconPath(what)) {
    await loadMoreIcons();
  }
  const path = iconPath(what);
  if (!path) {
    return null;
  }
  return prefix === PREFIX
    ? pixels(ICON_PX, ICON_PX, (context) => drawIcon(context, path, ink, 0, 0, ICON_PX))
    : discPixels(path, ink, disc, ring);
}

function discPixels(path: string, ink: string, disc: string, ring: string): ImageData | null {
  const radius = LINE_ICON.radius + POINT_RING;
  return pixels(2 * radius, 2 * radius, (context) => {
    for (const [color, r] of [
      [ring, radius],
      [disc, LINE_ICON.radius],
    ] as const) {
      drawDisc(context, color, radius, radius, r);
    }
    const corner = radius - LINE_ICON.icon / 2;
    drawIcon(context, path, ink, corner, corner, LINE_ICON.icon);
  });
}

function countPixels(text: string, ink: string): ImageData | null {
  const font = `${GROUP.weight} ${GROUP.text}px ${FONT_FAMILY}`;
  const measure = document.createElement('canvas').getContext('2d');
  if (!measure) {
    return null;
  }
  measure.font = font;
  const width = Math.ceil(measure.measureText(text).width) + 2;
  const height = GROUP.text + 4;
  return pixels(width, height, (context) => {
    context.font = font;
    context.fillStyle = ink;
    context.textAlign = 'center';
    // On the digits' own height, not the font's: a number has no part below the line, so it would sit high.
    const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } =
      context.measureText('0');
    context.fillText(text, width / 2, (height + up - down) / 2);
  });
}

/** What `draw` draws in a box of CSS pixels, finer; null where there is no canvas to draw on. */
function pixels(
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D) => void,
): ImageData | null {
  const canvas = document.createElement('canvas');
  canvas.width = width * PIXEL_RATIO;
  canvas.height = height * PIXEL_RATIO;
  const context = canvas.getContext('2d');
  if (!context) {
    return null;
  }
  context.scale(PIXEL_RATIO, PIXEL_RATIO);
  draw(context);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}
