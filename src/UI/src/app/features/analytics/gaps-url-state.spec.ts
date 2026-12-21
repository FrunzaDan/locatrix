import { gapsParams, parseGaps } from './gaps-url-state';

describe('Gaps URL state', () => {
  it('writes null when no theme is chosen', () => {
    expect(parseGaps({}).theme).toBeNull();
    expect(gapsParams(parseGaps({ gtheme: '' })).gtheme).toBeNull();
  });
});
