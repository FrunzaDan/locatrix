import { closeInSize } from './close-in-size';

describe('closeInSize', () => {
  it('holds for a band whose largest place has at most twice the people of its smallest', () => {
    expect(closeInSize({ from: 2522, to: 3524 })).toBe(true);
    expect(closeInSize({ from: 100, to: 200 })).toBe(true);
    expect(closeInSize({ from: 5529, to: 2108049 })).toBe(false);
  });
});
