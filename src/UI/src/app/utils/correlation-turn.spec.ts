import { orbitControlOf, quarterTurned } from './correlation-turn';

describe('quarterTurned', () => {
  it('is true from a quarter turn either way', () => {
    expect(quarterTurned(35, 100)).toBe(false);
    expect(quarterTurned(35, 125)).toBe(true);
    expect(quarterTurned(35, 140)).toBe(true);
    expect(quarterTurned(35, -55)).toBe(true);
  });
});

describe('orbitControlOf', () => {
  const control = {
    autoRotate: false,
    autoRotateSpeed: 10,
    autoRotateAfterStill: 3,
    getBeta: () => 35,
  };

  it('finds the 3D grid view’s orbit control among the component views', () => {
    const chart = { _componentsViews: [{ type: 'title' }, null, { _control: control }] };
    expect(orbitControlOf(chart)).toBe(control);
  });

  it('is null without component views or without a control that looks like one', () => {
    expect(orbitControlOf({})).toBeNull();
    expect(orbitControlOf({ _componentsViews: 'no' })).toBeNull();
    expect(orbitControlOf({ _componentsViews: [{ _control: { getBeta: 1 } }] })).toBeNull();
    expect(orbitControlOf({ _componentsViews: [{ _control: { getBeta: () => 0 } }] })).toBeNull();
  });
});
