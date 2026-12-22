import { FitPadding } from '../../shared/map/choropleth-map/choropleth-map.component';
import { DEFAULT_CONTROLS_RIGHT } from './controls-clearance';

/** What stands on the left of the map: the layer panel, the table view, or nothing. */
export type LeftPanel = 'panel' | 'table' | null;

/** The map's stage as measured (`MapControlsClearanceDirective`), in CSS pixels. */
export interface StageRoom {
  readonly width: number;
  readonly height: number;
  /** How far from the right edge the right column starts (its CSS property `--lx-map-controls-right`). */
  readonly controlsRight: number;
}

// The widths of gods-eye.component.scss (`.stage`): change them together.
const GAP = 12;
const LAYERS_WIDTH = 300;
const TABLE_WIDTH = { min: 240, max: 520 };
const COLUMN_WIDTH = { min: 240, max: 360 };
/**
 * Up to this width the table and the right column would leave no map between them: the column stands under the table,
 * and both leave `STACKED_ROOM` of the stage to the map.
 */
export const STACKED_BELOW = 1200;
const STACKED_ROOM = 340;
/** The status bar and its gap, under the timeline. */
const TIMELINE_BOTTOM = 48;
/** The narrow layout's sheet (dossier, cards): at most this share of the stage, this far from its bottom. The page hands both to the stylesheet. */
export const SHEET = { heightPercent: 55, bottom: 36 };
/** The room around a framed place on a narrow screen. */
const NARROW_ROOM = 24;
/** And above it: the map's buttons (`.open-panel`) end 56 px from the top. */
const NARROW_TOP = 64;
/** The least height of map left for the place before it may reach under them. */
const LEAST_HEIGHT = 120;
/** The strip of map left for a framed place where the panels leave less: it then reaches under them on both sides. */
const LEAST_ROOM = 200;

const clamp = (value: number, { min, max }: { readonly min: number; readonly max: number }) =>
  Math.max(min, Math.min(max, value));

/**
 * Room around a framed place, clear of the panel on the left and of the right column (the dossier opens there), as
 * wide as they are on this stage. MapLibre does not move at all when the padding is wider than the map, so a stage too
 * narrow for both keeps `LEAST_ROOM` between them. Stacked (`STACKED_BELOW`), the right side has only the map's buttons,
 * and the timeline (`timelineHeight`) lies under the place.
 */
export function framePadding(
  left: LeftPanel,
  stage: StageRoom | null,
  timelineHeight = 0,
): FitPadding {
  const width = stage?.width ?? Infinity;
  const controls = stage?.controlsRight ?? DEFAULT_CONTROLS_RIGHT;
  if (left === 'table' && width <= STACKED_BELOW) {
    const table = clamp(width - controls - STACKED_ROOM, TABLE_WIDTH);
    const bottom = timelineHeight > 0 ? TIMELINE_BOTTOM + timelineHeight + GAP : 40;
    return { top: 40, bottom, left: Math.round(table + 2 * GAP + 16), right: controls + 16 };
  }
  const leftWidth =
    left === 'table'
      ? clamp(width - controls - COLUMN_WIDTH.min - 2 * GAP, TABLE_WIDTH)
      : left === 'panel'
        ? LAYERS_WIDTH
        : 0;
  const leftRoom = leftWidth > 0 ? leftWidth + 2 * GAP : GAP;
  const column = clamp(width - leftRoom - controls, COLUMN_WIDTH);
  const padding = { left: leftRoom + 16, right: controls + column + 4 };
  const over = Math.max(0, padding.left + padding.right + LEAST_ROOM - width) / 2;
  return {
    top: 40,
    bottom: 40,
    left: Math.max(0, Math.round(padding.left - over)),
    right: Math.max(0, Math.round(padding.right - over)),
  };
}

/** Room around a framed place on a narrow screen: above the sheet, at its full height, when one is open or opens. */
export function narrowPadding(sheet: boolean, stage: StageRoom | null): FitPadding {
  const covered =
    sheet && stage ? Math.round((stage.height * SHEET.heightPercent) / 100) + SHEET.bottom : 0;
  const bottom = covered + NARROW_ROOM;
  // On the shortest screens the place may reach under the buttons rather than shrink to nothing.
  const short = !!stage && stage.height - bottom - NARROW_TOP < LEAST_HEIGHT;
  return {
    top: short ? NARROW_ROOM : NARROW_TOP,
    bottom,
    left: NARROW_ROOM,
    right: NARROW_ROOM,
  };
}
