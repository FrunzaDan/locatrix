import { LiveFeedAdapter } from './live-feed-adapter';
import { EMSC_EARTHQUAKES } from './emsc-earthquakes.adapter';
import { USGS_EARTHQUAKES } from './usgs-earthquakes.adapter';

/**
 * The live feed kinds this build can read, by `LiveLayerInfo.feed` (ADR-0050, ADR-0062, ADR-0063), not by the drawing
 * kind (`points`): two feeds drawn as points need two adapters. A plain const map rather than
 * a multi-provider InjectionToken: adapters are pure objects with nothing to inject and the set is fixed at build time,
 * so pure code and tests read it without TestBed. Add a feed kind here, one line per adapter.
 */
export const LIVE_FEED_ADAPTERS: ReadonlyMap<string, LiveFeedAdapter> = new Map(
  [USGS_EARTHQUAKES, EMSC_EARTHQUAKES].map((adapter) => [adapter.feed, adapter]),
);

/**
 * The adapter of a layer's feed kind, or null for a feed kind this build does not know (or none, in a catalog older
 * than ADR-0063): such a layer is never fetched or drawn.
 */
export function liveFeedAdapter(feed: string | undefined): LiveFeedAdapter | null {
  return (feed && LIVE_FEED_ADAPTERS.get(feed)) || null;
}
