# shared/live/ — live layers and their feed adapters (ADR-0050, ADR-0062, ADR-0063)

A live layer (`catalog.live`, `LiveLayerInfo`) is a feed the reader's browser fetches itself. The parts every feed
shares: URL (`live-feed.ts`), polling and states (`live-layer.service.ts`, `live-state.ts`), order, fading, chip,
credit and generic words (`live-summary.ts`). What depends on the feed is its **adapter** (`LiveFeedAdapter` in
`live-feed-adapter.ts`), chosen by the feed kind `LiveLayerInfo.feed`, not by `kind` (`kind` is only the drawing, so
two point feeds have two adapters). Registry: `LIVE_FEED_ADAPTERS` in `live-feed-adapters.ts`, a plain const map (not
an `InjectionToken`), so pure code and tests read it without TestBed.

- Adapters: `usgs-earthquakes.adapter.ts` (`usgs-geojson`), `emsc-earthquakes.adapter.ts` (`emsc-fdsn-geojson`: ISO
  times, positive `depth`, region as the place, `unid` for the event page).
- **Unknown feed kind** (or none): never fetched or drawn. The panel shows `unknownKindText`, the `live=` id is
  dropped, and `LiveLayerService` warns once per layer.
- **URL tokens**: `liveUrl` fills `{window}`. `{start}` stays in the URL (the feed's key) and `liveRequestUrl` fills it
  at each request with the window's start (UTC, to the minute; windows of known length only). EMSC uses it for
  `starttime`.
- **Ids** carry the country prefix (`ro-usgs-earthquakes`). Old ids go in `formerIds`; the route guard rewrites
  `live=` (`core/ids/former-ids.ts`).
- Imports: only `interfaces/`, `core/i18n/` and this folder.

## Adding a feed kind

1. Check the feed's licence and CORS (ADR-0050); the pipeline lists the layer with a new `feed` and its `kind`.
2. `<name>.adapter.ts`: `parse` into `LiveEvent`s (id, position, time, place text, https link; numbers in `values`);
   skip and count features without id, position or time.
3. Words with `$localize` and `@@live.<id>` ids; Romanian targets in `src/locale/live.ro.xlf`.
4. Add it to `LIVE_FEED_ADAPTERS`; a spec on a small real sample in `testing/`.
