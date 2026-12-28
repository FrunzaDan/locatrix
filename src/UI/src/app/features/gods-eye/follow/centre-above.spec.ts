import { centreAbove } from './centre-above';

describe('centreAbove', () => {
  const view = { zoom: 8, bearing: 0 };
  /** Degrees of longitude in 100 px at zoom 8. */
  const step = (100 * 360) / (512 * 2 ** 8);

  it('is the position itself with nothing to clear', () => {
    const [lng, lat] = centreAbove([25.6, 45.6], view, 0);
    expect(lng).toBeCloseTo(25.6, 9);
    expect(lat).toBeCloseTo(45.6, 9);
  });

  it('is below the position on the screen, also on a turned map', () => {
    const south = centreAbove([25.6, 45.6], view, 100);
    expect(south[0]).toBeCloseTo(25.6, 9);
    // A pixel is fewer degrees of latitude than of longitude, by the cosine of the latitude.
    expect(45.6 - south[1]).toBeCloseTo(step * Math.cos((45.6 * Math.PI) / 180), 2);
    // East is up: down is west.
    const west = centreAbove([25.6, 45.6], { zoom: 8, bearing: 90 }, 100);
    expect(25.6 - west[0]).toBeCloseTo(step, 9);
    expect(west[1]).toBeCloseTo(45.6, 9);
  });
});
