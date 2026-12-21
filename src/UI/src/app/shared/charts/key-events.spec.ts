import { KeyEvent } from '../../core/config/country-content.constants';
import { chartInk } from '../../core/theme/palette';
import {
  eventDay,
  eventPeriod,
  eventText,
  eventTooltipLines,
  keyEventSeries,
  placedEvents,
} from './key-events';

const union: KeyEvent = {
  id: 'union',
  date: '2007-01-01',
  label: 'Joined the Union',
  icon: 'flag',
  sourceName: 'Union',
  sourceUrl: 'https://example.org/union',
};
const alliance: KeyEvent = {
  ...union,
  id: 'alliance',
  date: '2004-03-29',
  label: 'Joined the Alliance',
  icon: 'shield',
};
const borders: KeyEvent = { ...union, id: 'borders', date: '2007-11-15', label: 'Open borders' };

interface EventSeries {
  readonly id: string;
  readonly data: unknown[];
  readonly markLine: {
    readonly symbol: string[];
    readonly symbolOffset: number[][];
    readonly data: { name: string; xAxis: string }[];
  };
}

describe('key events on time charts (ADR-0093)', () => {
  it('puts an event at the month, the quarter or the year that holds its day', () => {
    expect(eventPeriod('2004-03-29', new Set(['2004-02', '2004-03']))).toBe('2004-03');
    expect(eventPeriod('2004-03-29', new Set(['2004-Q1', '2004-Q2']))).toBe('2004-Q1');
    expect(eventPeriod('2004-11-02', new Set(['2004-Q3', '2004-Q4']))).toBe('2004-Q4');
    expect(eventPeriod('2004-03-29', new Set(['2003', '2004']))).toBe('2004');
  });

  it('draws no event off the axis, nor on an axis of multi-year spans', () => {
    expect(eventPeriod('2025-01-01', new Set(['2023', '2024']))).toBeNull();
    expect(eventPeriod('2004-03-29', new Set(['1971-2000', '1991-2020']))).toBeNull();
    expect(
      placedEvents([alliance, union], ['2005', '2006', '2007']).map((p) => p.event.id),
    ).toEqual(['union']);
  });

  it('draws a dotted line per event with its icon upright at the top, side by side in one period', () => {
    const placed = placedEvents([union, borders], ['2006', '2007']);
    const [first, second] = keyEventSeries(placed, chartInk('light')) as EventSeries[];

    expect(first.id).toBe('key-event:union');
    expect(first.data).toEqual([]);
    expect(first.markLine.data).toEqual([{ name: 'Joined the Union', xAxis: '2007' }]);
    expect(first.markLine.symbol[0]).toBe('none');
    expect(first.markLine.symbol[1]).toMatch(/^path:\/\/M/);
    expect(first.markLine.symbolOffset[1]).toEqual([0, 0]);
    expect(second.markLine.symbolOffset[1][0]).toBeGreaterThan(0);
    expect(keyEventSeries([], chartInk('light'))).toEqual([]);
  });

  it('puts the icon on the first end where the y axis runs downwards', () => {
    const [series] = keyEventSeries(
      placedEvents([union], ['2007']),
      chartInk('light'),
      true,
    ) as EventSeries[];

    expect(series.markLine.symbol[0]).toMatch(/^path:\/\//);
    expect(series.markLine.symbol[1]).toBe('none');
  });

  it('names the events of a period in the tooltip with their day, escaped', () => {
    const placed = placedEvents([{ ...union, label: 'A <b> union' }], ['2007']);

    expect(eventTooltipLines(placed, '2006')).toEqual([]);
    expect(eventTooltipLines(placed, '2007')).toEqual([
      `<i>A &lt;b&gt; union (${eventDay('2007-01-01')})</i>`,
    ]);
  });

  it('reads the day as a calendar day, so no time zone moves it to the year before', () => {
    expect(eventDay('2007-01-01')).toMatch(/2007/);
    expect(eventDay('2007-01-01')).toMatch(/\b1\b/);
    expect(eventText(union)).toBe(`Joined the Union (${eventDay('2007-01-01')})`);
  });
});
