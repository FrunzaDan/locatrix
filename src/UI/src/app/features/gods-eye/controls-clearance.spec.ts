import { controlsClearance, DEFAULT_CONTROLS_RIGHT } from './controls-clearance';

describe('controlsClearance', () => {
  it('clears a wide labelled control column with a gap', () => {
    // Stage right edge at 1440; the column starts 150 px from it ("Resetați vederea").
    expect(controlsClearance({ right: 1440 }, { left: 1290, width: 140 })).toBe(158);
  });

  it('never goes below the stylesheet offset', () => {
    expect(controlsClearance({ right: 1440 }, { left: 1400, width: 29 })).toBe(
      DEFAULT_CONTROLS_RIGHT,
    );
  });

  it('keeps the stylesheet offset while the column is empty or not laid out', () => {
    expect(controlsClearance({ right: 1440 }, { left: 0, width: 0 })).toBe(DEFAULT_CONTROLS_RIGHT);
  });

  it('rounds up, so a fractional width never overlaps by a pixel', () => {
    expect(controlsClearance({ right: 1000 }, { left: 899.4, width: 90 }, 0)).toBe(101);
  });
});
