import { choosePeriod, PeriodChoice } from './period-choice';

// Which period God's Eye shows when the link, the layer or the level filled changes.

describe('choosePeriod', () => {
  const COUNTIES = ['2021', '2011'];
  const TOWNS = ['2011'];
  const unchanged = (period?: string) => ({ period, fromOutside: false });
  const outside = (period?: string) => ({ period, fromOutside: true });
  const next = (
    periods: readonly string[],
    link: { period: string | undefined; fromOutside: boolean },
    choice: PeriodChoice | null,
    shown = choice?.shown,
    layer = 'a',
  ) => choosePeriod({ layer, periods }, link, { choice, shown }, periods[0]);

  it('gives the period asked for back once a level has it again', () => {
    const counties = next(COUNTIES, outside('2021'), null);
    expect(counties.shown).toBe('2021');
    const towns = next(TOWNS, unchanged('2021'), counties);
    expect(towns.shown).toBe('2011');
    // The page has written the year shown to its link meanwhile.
    const echo = next(TOWNS, unchanged('2011'), towns);
    expect(next(COUNTIES, unchanged('2011'), echo).shown).toBe('2021');
  });

  it('keeps a period the reader chose since', () => {
    const counties = next(COUNTIES, outside('2021'), null);
    expect(next(COUNTIES, unchanged('2021'), counties, '2011').shown).toBe('2011');
  });

  it('waits with the link’s period while the periods load', () => {
    const loading = next([], outside('2011'), null);
    expect(loading.shown).toBeUndefined();
    expect(next(COUNTIES, unchanged('2011'), loading).shown).toBe('2011');
  });

  it('shows a period set while another layer loads, not the link’s; without one the period stays', () => {
    const before = next(COUNTIES, outside('2011'), null);
    const loading = next([], unchanged('2011'), before, '2011', 'b');
    expect(next(COUNTIES, unchanged('2011'), loading, '2021', 'b').shown).toBe('2021');
    expect(next(COUNTIES, unchanged('2011'), loading, undefined, 'b').shown).toBe('2011');
  });

  it('shows the first of the periods when none asked for is there', () => {
    expect(next(COUNTIES, outside('1900'), null).shown).toBe('2021');
    expect(next(COUNTIES, outside(), null).shown).toBe('2021');
  });
});
