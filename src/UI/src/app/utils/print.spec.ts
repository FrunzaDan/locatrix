import { wantsPrint } from './print';

describe('wantsPrint', () => {
  const key = (
    k: string,
    mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey', boolean>> = {},
  ) => ({
    key: k,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    ...mods,
  });

  it('is true for Ctrl+P and Cmd+P, either case', () => {
    expect(wantsPrint(key('p', { ctrlKey: true }))).toBe(true);
    expect(wantsPrint(key('P', { metaKey: true }))).toBe(true);
  });

  it('is false for a plain p, other keys and Alt combinations', () => {
    expect(wantsPrint(key('p'))).toBe(false);
    expect(wantsPrint(key('s', { ctrlKey: true }))).toBe(false);
    expect(wantsPrint(key('p', { ctrlKey: true, altKey: true }))).toBe(false);
  });
});
