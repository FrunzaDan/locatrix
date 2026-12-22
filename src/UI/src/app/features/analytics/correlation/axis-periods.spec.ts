import { IndicatorOption } from '../../../interfaces/catalog';
import { axisPeriod, AxisPeriods } from './axis-periods';

const axis = (periods: readonly string[], more: Partial<AxisPeriods> = {}): AxisPeriods => ({
  requested: undefined,
  periods,
  option: undefined,
  failed: false,
  pending: false,
  ...more,
});
const modelled = { indicator: { kind: 'modelled' } } as unknown as IndicatorOption;

describe('the period of a correlation axis (ADR-0101)', () => {
  it('opens two figures at the closest years they have', () => {
    const x = axis(['2025', '2021', '2011']);
    const y = axis(['2024', '2021']);
    expect(axisPeriod(x, [y])).toEqual({ value: '2021', rejected: null });
    expect(axisPeriod(y, [x])).toEqual({ value: '2021', rejected: null });
  });

  it('keeps a requested period and brings the other to it', () => {
    const x = axis(['2025', '2021', '2011'], { requested: '2011' });
    const y = axis(['2024', '2021', '2013']);
    expect(axisPeriod(x, [y]).value).toBe('2011');
    expect(axisPeriod(y, [x]).value).toBe('2013');
  });

  it('says a request it cannot meet was rejected', () => {
    const x = axis(['2025', '2021'], { requested: '1999' });
    expect(axisPeriod(x, [axis(['2021'])])).toEqual({ value: '2021', rejected: '1999' });
  });

  it('waits for the other axis unless it failed', () => {
    const x = axis(['2025', '2021']);
    expect(axisPeriod(x, [axis([], { pending: true })]).value).toBeNull();
    expect(axisPeriod(x, [axis([], { failed: true })]).value).toBe('2025');
    expect(
      axisPeriod(axis(['2025'], { requested: '2025' }), [axis([], { pending: true })]).value,
    ).toBe('2025');
    expect(axisPeriod(axis([], { failed: true, requested: '2019' }), [x]).value).toBe('2019');
  });

  it('takes the latest without another axis', () => {
    expect(axisPeriod(axis(['2025', '2021']), []).value).toBe('2025');
  });

  it('leaves a modelled figure at the current year and brings the other to it', () => {
    const now = new Date().getFullYear();
    const x = axis([`${now + 50}`, `${now}`, `${now - 50}`], { option: modelled });
    const y = axis([`${now - 1}`, `${now - 50}`]);
    const own = axisPeriod(x, [y]).value!;
    expect(own).not.toBe(`${now + 50}`);
    expect(axisPeriod(y, [x]).value).toBe(`${now - 1}`);
  });

  it('brings a third axis to the years of the first two', () => {
    const x = axis(['2025', '2021']);
    const y = axis(['2021', '2011']);
    expect(axisPeriod(axis(['2025', '2022', '2020']), [x, y]).value).toBe('2022');
  });
});
