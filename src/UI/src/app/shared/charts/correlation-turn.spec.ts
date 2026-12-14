import { betaOf, quarterTurned, TURN_DEGREES_PER_SECOND, turnOption } from './correlation-turn';

describe('quarterTurned', () => {
  it('is true from a quarter turn either way', () => {
    expect(quarterTurned(35, 100)).toBe(false);
    expect(quarterTurned(35, 125)).toBe(true);
    expect(quarterTurned(35, 140)).toBe(true);
    expect(quarterTurned(35, -55)).toBe(true);
  });
});

describe('turnOption', () => {
  it('starts the camera’s auto-rotate at the turn speed, never resuming after a stop', () => {
    expect(turnOption(true).grid3D.viewControl).toEqual({
      autoRotate: true,
      autoRotateSpeed: TURN_DEGREES_PER_SECOND,
      autoRotateAfterStill: 0,
    });
  });

  it('stops it without touching the camera angles', () => {
    expect(turnOption(false).grid3D.viewControl).toEqual({ autoRotate: false });
  });
});

describe('betaOf', () => {
  it('reads beta from a camera event', () => {
    expect(betaOf({ type: 'grid3dcamerachanged', beta: 41.5 })).toBe(41.5);
  });

  it('is null without a finite beta', () => {
    expect(betaOf(null)).toBeNull();
    expect(betaOf({})).toBeNull();
    expect(betaOf({ beta: 'x' })).toBeNull();
    expect(betaOf({ beta: NaN })).toBeNull();
  });
});
