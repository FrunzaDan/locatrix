import { KeyEvent } from '../../core/config/country-content.constants';
import { iconPath } from '../../core/config/icon-loader';
import { formatLocale } from '../../core/i18n/locale';
import { ChartInk } from '../../core/theme/palette';
import { escapeHtml } from '../map/attribution';

// The country's key events on a time chart (ADR-0093): a date, never a value. An event is drawn at the axis period
// that holds its day (the month, the quarter or the year, whichever the axis has); one outside the axis is not drawn,
// and an axis of multi-year spans (climate normals) draws none.

/** A key event at the axis period that holds its date. */
export interface PlacedEvent {
  readonly event: KeyEvent;
  readonly period: string;
}

/** The size of an event's icon on a chart, in pixels. */
export const EVENT_ICON_SIZE = 14;

/** The axis period among `periods` that holds the day `date` (`yyyy-MM-dd`): its month, quarter or year; else null. */
export function eventPeriod(date: string, periods: ReadonlySet<string>): string | null {
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(date);
  if (!match) {
    return null;
  }
  const [, year, month] = match;
  const quarter = Math.ceil(Number(month) / 3);
  return [`${year}-${month}`, `${year}-Q${quarter}`, year].find((p) => periods.has(p)) ?? null;
}

/** The events that fall on the axis, oldest first, each at its period. */
export function placedEvents(
  events: readonly KeyEvent[],
  periods: readonly string[],
): PlacedEvent[] {
  const axis = new Set(periods);
  return events.flatMap((event) => {
    const period = eventPeriod(event.date, axis);
    return period ? [{ event, period }] : [];
  });
}

/**
 * The ECharts series that draw the events, one per event (ECharts takes a mark line's end symbols from its series, not
 * from a single-value item): no data of their own, silent (the axis tooltip names them), a dotted vertical line with
 * the event's icon upright at the top. Two events in one period sit side by side. Not in the legend (no name), so
 * hiding every line keeps them. `inverse`: the y axis runs downwards (a rank chart), where ECharts draws a line's last
 * end at the bottom, so the icon goes on its first.
 */
export function keyEventSeries(
  placed: readonly PlacedEvent[],
  ink: ChartInk,
  inverse = false,
): object[] {
  return placed.map((p, i) => {
    const path = iconPath(p.event.icon);
    const before = placed.slice(0, i).filter((q) => q.period === p.period).length;
    const icon = path ? `path://${path}` : 'circle';
    const offset = [before * (EVENT_ICON_SIZE + 2), 0];
    return {
      id: `key-event:${p.event.id}`,
      type: 'line',
      data: [],
      silent: true,
      tooltip: { show: false },
      z: 1,
      markLine: {
        silent: true,
        animation: false,
        symbol: inverse ? [icon, 'none'] : ['none', icon],
        symbolSize: EVENT_ICON_SIZE,
        symbolOffset: inverse ? [offset, [0, 0]] : [[0, 0], offset],
        symbolRotate: 0,
        symbolKeepAspect: true,
        label: { show: false },
        emphasis: { disabled: true },
        lineStyle: { color: ink.secondary, type: 'dotted', width: 1, opacity: 0.8 },
        itemStyle: { color: ink.secondary },
        data: [{ name: p.event.label, xAxis: p.period }],
      },
    };
  });
}

/** The tooltip lines of the events at `period`: "Joined the EU (1 Jan 2007)", in italics after the values. */
export function eventTooltipLines(placed: readonly PlacedEvent[], period: string): string[] {
  return placed
    .filter((p) => p.period === period)
    .map((p) => `<i>${escapeHtml(eventText(p.event))}</i>`);
}

/** "Joined the EU (1 Jan 2007)": an event in words with its day. */
export function eventText(event: KeyEvent): string {
  const label = event.label;
  const date = eventDay(event.date);
  return $localize`:A key event of the country on a time chart, with its LABEL and DATE, e.g. Joined the EU (01 Jan 2007)@@keyEvents.chart.text:${label}:label: (${date}:date:)`;
}

/** The day of an event in the page's language ("1 Jan 2007"): read as a calendar day, so no time zone shifts it. */
export function eventDay(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(formatLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
