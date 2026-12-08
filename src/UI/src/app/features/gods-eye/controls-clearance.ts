/** The panel's right offset in the stylesheet: clears the zoom and compass buttons only. */
export const DEFAULT_CONTROLS_RIGHT = 56;

/**
 * Pixels from the stage's right edge that keep a panel clear of the map's top-right control column. The column holds
 * labelled buttons ("Reset view", "Keyboard") whose width depends on the language, so it is measured, never assumed.
 * Never less than the stylesheet's offset; an empty or unmeasured column keeps that offset.
 */
export function controlsClearance(
  stage: Pick<DOMRect, 'right'>,
  corner: Pick<DOMRect, 'left' | 'width'>,
  gap = 8,
): number {
  if (!(corner.width > 0)) return DEFAULT_CONTROLS_RIGHT;
  return Math.max(DEFAULT_CONTROLS_RIGHT, Math.ceil(stage.right - corner.left + gap));
}
