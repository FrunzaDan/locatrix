import { isIconName } from '../../core/config/icons.constants';
import { LIVE_FEED_ADAPTERS, liveFeedAdapter } from './live-feed-adapters';
import { EMSC_EARTHQUAKES } from './emsc-earthquakes.adapter';
import { USGS_EARTHQUAKES } from './usgs-earthquakes.adapter';

describe('live feed adapters', () => {
  it('reads the catalog feed kind of the USGS layer with the earthquake adapter', () => {
    expect(liveFeedAdapter('usgs-geojson')).toBe(USGS_EARTHQUAKES);
  });

  it('reads the EMSC layer with its own adapter (owner, 2026-12-08)', () => {
    expect(liveFeedAdapter('emsc-fdsn-geojson')).toBe(EMSC_EARTHQUAKES);
  });

  it('keys on the feed kind, not on the drawing kind (ADR-0063)', () => {
    expect(liveFeedAdapter('points')).toBeNull();
  });

  it('knows no adapter for an unknown or absent feed kind, so it is never read as earthquakes', () => {
    expect(liveFeedAdapter('gtfs-rt')).toBeNull();
    expect(liveFeedAdapter('')).toBeNull();
    expect(liveFeedAdapter(undefined)).toBeNull();
  });

  it('keys every adapter by its own feed kind, once', () => {
    for (const [feed, adapter] of LIVE_FEED_ADAPTERS) {
      expect(adapter.feed).toBe(feed);
      expect(isIconName(adapter.icon)).toBe(true);
    }
    expect(LIVE_FEED_ADAPTERS.size).toBe(2);
  });
});
