import { testOverlay } from '../../testing/fake-data-source';
import {
  formatOverlayDate,
  NOT_AVAILABLE,
  OTHER_COLOR,
  overlayColors,
  overlayValueText,
  pointRadius,
  POINT_RADIUS,
} from './overlay-format';
import { CATEGORICAL } from './palette';

describe('overlay formatting', () => {
  const overlay = testOverlay();
  const property = (id: string) => overlay.properties.find((p) => p.id === id)!;

  it('formats numbers with unit and decimals, categories by label, and missing values', () => {
    expect(overlayValueText(overlay, property('meanTemp'), 9.84)).toBe('9.8 °C');
    expect(overlayValueText(overlay, property('kind'), 'climate')).toBe('Climate');
    expect(overlayValueText(overlay, property('kind'), 'other')).toBe('other');
    expect(overlayValueText(overlay, property('meanTemp'), null)).toBe(NOT_AVAILABLE);
    expect(overlayValueText(overlay, property('kind'), '')).toBe(NOT_AVAILABLE);
  });

  it('writes dates in UTC so a calendar date never shifts', () => {
    expect(formatOverlayDate('2008-01-01')).toBe('1 Jan 2008');
    expect(formatOverlayDate('1977-03-04T19:21:54Z')).toBe('4 Mar 1977, 19:21 UTC');
    expect(formatOverlayDate('soon')).toBe('soon');
  });

  it('colours categories in palette order and plain overlays from the end of the palette', () => {
    const plain1 = testOverlay({ id: 'p1', style: {} });
    const plain2 = testOverlay({ id: 'p2', style: { sizeBy: 'meanTemp', sizeDomain: [0, 10] } });
    const all = [overlay, plain1, plain2];

    expect(overlayColors(overlay, all).categories.map((c) => c.color)).toEqual([
      CATEGORICAL[0],
      CATEGORICAL[1],
    ]);
    expect(overlayColors(plain1, all).single).toBe(CATEGORICAL[CATEGORICAL.length - 1]);
    expect(overlayColors(plain2, all).single).toBe(CATEGORICAL[CATEGORICAL.length - 2]);
    expect(OTHER_COLOR).toBeTruthy();
  });

  it('sizes points linearly over the domain and clamps outside it', () => {
    expect(pointRadius(2.5, [2.5, 8])).toBe(POINT_RADIUS[0]);
    expect(pointRadius(8, [2.5, 8])).toBe(POINT_RADIUS[1]);
    expect(pointRadius(20, [2.5, 8])).toBe(POINT_RADIUS[1]);
    expect(pointRadius(5.25, [2.5, 8])).toBeCloseTo((POINT_RADIUS[0] + POINT_RADIUS[1]) / 2);
  });
});
