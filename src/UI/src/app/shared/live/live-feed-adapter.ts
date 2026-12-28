import { IconName } from '../../core/config/icons.constants';
import { LiveEvent, LiveFeedRead } from './live-feed';

/**
 * What God's Eye needs from one kind of live feed (ADR-0050, ADR-0062): how to read its answer into events, how big
 * an event's ring and pulse are, and every word about its events (tooltip, table, count, summary, "Around here now",
 * the map key). Keyed by `LiveLayerInfo.feed` (ADR-0063); the polling, the window, the box, the fading by age and the credit (the
 * layer's `sourceIds`) are the same for every kind and stay outside. An adapter is a plain object of pure functions.
 */
export interface LiveFeedAdapter {
  /** The `LiveLayerInfo.feed` it reads (`usgs-geojson`). */
  readonly feed: string;
  /**
   * Reads the feed's answer: its events (a feature without an id, a position or a time is skipped and counted), or null
   * when the answer is not this feed's shape at all (the layer then says it failed). `json` is null for an answer without
   * a body.
   */
  parse(json: unknown): LiveFeedRead | null;
  /** What its events are, in their rings on the map and beside their words (`npm run icons:add -- <name>` for a new one). */
  readonly icon: IconName;
  /** The event value that sizes its ring on the map and its pulse when new, linear over `domain` (a drawing scale). */
  readonly size: { readonly value: string; readonly domain: readonly [number, number] };
  /** An event's name when the feed gives no place text ("M 4.1"). */
  name(event: LiveEvent): string;
  /** What an event is in a few words ("M 4.1, 12 km deep"), from its values (the map's tooltip passes its properties). */
  what(values: Readonly<Record<string, unknown>>): string;
  /** The table's column headings, in the order of `cells`. */
  readonly columns: readonly string[];
  /** One event's table cells; `now` is the time ages are counted from. */
  cells(event: LiveEvent, now: number): string[];
  /** Plural noun of the table's rows ("Filter earthquakes by name"). */
  readonly rowsLabel: string;
  /** "3 earthquakes" in the plural form of the language. */
  count(n: number): string;
  /** The "Live summary" sentence of a layer: its events in the window and area, or that there are none. */
  summary(title: string, events: readonly LiveEvent[], window: string | null, now: number): string;
  /** "Around here now": the bold start of an event's line ("M 4.1") and what follows it ("12 km deep"). */
  nearbyLead(event: LiveEvent): string;
  nearbyDetail(event: LiveEvent): string;
  /** "No earthquakes within 100 km in the last 24 hours." */
  nearbyNone(km: number, window: string | null): string;
  /** The panel's key of the layer's points on the map (what size and fading mean). */
  readonly mapKey: string;
}
