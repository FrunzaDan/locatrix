import { StandOutView } from './place-page.views';
import { standOutTenths } from './place-tab-views';

const at = (meter: number) => ({ view: { meter } }) as unknown as StandOutView;

describe('standOutTenths', () => {
  it('counts what each list of the Stands out tab has', () => {
    expect(standOutTenths([at(0.95), at(1), at(0.02)], 42)).toEqual({ top: 2, bottom: 1 });
    expect(standOutTenths([], 42)).toEqual({ top: 0, bottom: 0 });
  });

  it('counts nothing where too few places are ranked for any to stand out, nor for the country', () => {
    expect(standOutTenths([], 8)).toBeNull();
    expect(standOutTenths([], null)).toBeNull();
  });
});
