import { formatNumber, formatTime } from './format';
import { pluralCategory } from './locale';
import { byNewest, LiveEvent } from './live-feed';
import { LivePause, LiveState } from './live-state';
import { MapKeyBinding } from './map-keys';

/**
 * The words of live layers (ADR-0050): ages, the chip's "updated" line, the states, one line per event and the
 * "Live summary" sentence. The publisher's place text is kept as given.
 */

/** "45 s ago", "3 min ago", "2 h ago", "3 d ago": abbreviated units, so no plural forms are needed. */
export function ageText(ageMs: number): string {
  const seconds = Math.max(0, Math.floor(ageMs / 1000));
  if (seconds < 60) {
    const n = formatNumber(seconds);
    return $localize`:Age of a live update or event in seconds@@live.age.seconds:${n}:count: s ago`;
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    const n = formatNumber(minutes);
    return $localize`:Age of a live update or event in minutes@@live.age.minutes:${n}:count: min ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 48) {
    const n = formatNumber(hours);
    return $localize`:Age of a live update or event in hours@@live.age.hours:${n}:count: h ago`;
  }
  const n = formatNumber(Math.floor(hours / 24));
  return $localize`:Age of a live update or event in days (d is the abbreviation of day)@@live.age.days:${n}:count: d ago`;
}

/** "14:02" in the reader's time zone. */
export function clockText(time: number): string {
  return formatTime(new Date(time).toISOString());
}

/** The chip's "updated 14:02 (45 s ago)". */
export function updatedText(lastSuccess: number, now: number): string {
  const clock = clockText(lastSuccess);
  const age = ageText(now - lastSuccess);
  return $localize`:Chip of a live layer, when its feed last answered@@live.chip.updated:updated ${clock}:time: (${age}:age:)`;
}

/** "the last 24 hours" for a feed window; an unknown window is named by its id. */
export function windowText(window: string | null): string {
  switch (window) {
    case 'hour':
      return $localize`:A live feed's time window, inside a sentence@@live.window.hour:the last hour`;
    case 'day':
      return $localize`:A live feed's time window, inside a sentence@@live.window.day:the last 24 hours`;
    case 'week':
      return $localize`:A live feed's time window, inside a sentence@@live.window.week:the last 7 days`;
    default:
      return window ?? '';
  }
}

/** The short label of a window on its button: "1 h", "24 h", "7 d". */
export function windowLabel(window: string): string {
  switch (window) {
    case 'hour':
      return $localize`:Button of a live feed's time window, one hour@@live.window.hourShort:1 h`;
    case 'day':
      return $localize`:Button of a live feed's time window, 24 hours@@live.window.dayShort:24 h`;
    case 'week':
      return $localize`:Button of a live feed's time window, 7 days (d for days)@@live.window.weekShort:7 d`;
    default:
      return window;
  }
}

/** What the chip and the announcement say about a layer's state (a pause comes first). */
export function stateText(title: string, state: LiveState, pause: LivePause | null): string {
  switch (pause) {
    case 'saveData':
      return $localize`:Live layer state, the browser asks to save data@@live.state.saveData:${title}:layer: is not updated automatically because your browser asks to save data.`;
    case 'history':
      return $localize`:Live layer state, the map shows an earlier period@@live.state.history:${title}:layer: is paused while the map shows history. Choose Now to resume.`;
    case 'hidden':
      return $localize`:Live layer state, the browser tab is hidden@@live.state.hidden:${title}:layer: is paused while this tab is hidden.`;
    case 'idle':
      return $localize`:Live layer state, paused after 10 minutes without use@@live.state.idle:Live paused: ${title}:layer: stopped updating after 10 minutes without use.`;
  }
  switch (state) {
    case 'loading':
      return $localize`:Live layer state, the first answer is awaited@@live.state.loading:${title}:layer: is loading.`;
    case 'live':
      return $localize`:Live layer state, updating@@live.state.live:${title}:layer: is live.`;
    case 'stale':
      return $localize`:Live layer state, no answer for three refresh periods@@live.state.stale:${title}:layer: has not been updated for a while; the last answer is shown.`;
    case 'failed':
      return $localize`:Live layer state, the feed could not be read@@live.state.failed:${title}:layer: could not be loaded. Locatrix will try again.`;
  }
}

/** "M 4.1" (or "M ?" when the feed gives no magnitude). */
export function magnitudeText(magnitude: number | null): string {
  const m = magnitude === null ? '?' : formatNumber(magnitude, 1);
  return $localize`:An earthquake's magnitude, M for magnitude@@live.event.magnitude:M ${m}:magnitude:`;
}

/** "12 km deep" (empty when unknown). */
export function depthText(depthKm: number | null): string {
  if (depthKm === null) {
    return '';
  }
  const km = formatNumber(depthKm, depthKm < 10 ? 1 : 0);
  return $localize`:An earthquake's depth@@live.event.depth:${km}:depth: km deep`;
}

/** "14:02 (2 h ago)". */
export function whenText(time: number, now: number): string {
  return `${clockText(time)} (${ageText(now - time)})`;
}

/** The table's cells of one event: magnitude, depth, time, place. */
export function eventCells(event: LiveEvent, now: number): string[] {
  return [
    magnitudeText(event.magnitude),
    depthText(event.depthKm),
    whenText(event.time, now),
    event.place,
  ];
}

/** "3 earthquakes" in the plural form of the language. */
export function eventCount(n: number): string {
  const count = formatNumber(n);
  switch (pluralCategory(n)) {
    case 'one':
      return $localize`:A count of earthquakes, plural form "one" (English and Romanian 1)@@live.count.one:${count}:count: earthquake`;
    case 'few':
      return $localize`:A count of earthquakes, plural form "few" (Romanian 0, 2–19; unused in English)@@live.count.few:${count}:count: earthquakes`;
    default:
      return $localize`:A count of earthquakes, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@live.count.other:${count}:count: earthquakes`;
  }
}

/**
 * The "Live summary" sentence of a layer: how many events in the window and area, and the strongest with its depth,
 * place and time; or that there are none.
 */
export function liveSummary(
  title: string,
  events: readonly LiveEvent[],
  window: string | null,
  now: number,
): string {
  const span = windowText(window);
  if (events.length === 0) {
    return $localize`:Live summary with no events in the window and area of the map@@live.summary.none:${title}:layer:: no earthquakes in ${span}:window: in the area of the map.`;
  }
  const strongest = byNewest(events).reduce((best, e) =>
    (e.magnitude ?? -Infinity) > (best.magnitude ?? -Infinity) ? e : best,
  );
  const count = eventCount(events.length);
  const what = [magnitudeText(strongest.magnitude), depthText(strongest.depthKm)]
    .filter((t) => t)
    .join(', ');
  const when = whenText(strongest.time, now);
  const where = strongest.place;
  return $localize`:Live summary; what is the strongest event's magnitude and depth, where the publisher's place text@@live.summary.some:${title}:layer:: ${count}:count: in ${span}:window: in the area of the map. The strongest: ${what}:what:, ${where}:where:, at ${when}:when:.`;
}

/** God's Eye's map key for the live summary (ADR-0050), listed with the map's keys while a live layer is on. */
export const LIVE_SUMMARY_KEY: MapKeyBinding = {
  action: 'extra',
  keys: ['l'],
  labels: ['L'],
  does: $localize`:One line of the map's list of keys, what the key does@@live.key.does:Read the live summary`,
  sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@live.key.sentence:L reads the live summary`,
  hint: $localize`:Short hint shown on the focused map after the key (L)@@live.key.hint:live summary`,
};
