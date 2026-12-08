# shared/live/ — live layers and their feed adapters (ADR-0050, ADR-0062)

A live layer (`catalog.live`, `LiveLayerInfo`) is a feed the reader's browser fetches itself. What is the same for
every feed stays outside this folder: the URL from the catalog template and window (`shared/live/live-feed.ts`), polling,
pauses and states (`shared/live/live-layer.service.ts`, `shared/live/live-state.ts`), the box, newest-first order, new arrivals,
fading by age, the chip, the credit (the layer's `sourceIds`) and the generic words (`shared/live/live-summary.ts`).

What depends on the feed is its **adapter**, chosen by the feed kind `LiveLayerInfo.feed` (ADR-0063; `kind` is only how
it is drawn, `points`, so two point feeds have two adapters):

| File                          | What                                                                                                                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `live-feed-adapter.ts`        | The `LiveFeedAdapter` interface: `parse`, `size` (ring and pulse), `name`, `what` (tooltip), `columns`/`cells` (table), `rowsLabel`, `count`, `summary` (key L), `nearbyLead`/`nearbyDetail`/`nearbyNone` ("Around here now"), `mapKey` (panel). |
| `live-feed-adapters.ts`       | The registry: `LIVE_FEED_ADAPTERS` (feed kind → adapter) and `liveFeedAdapter(feed)`.                                                                                                                                                            |
| `usgs-earthquakes.adapter.ts` | USGS summary GeoJSON (feed `usgs-geojson`, drawn as `points`); every earthquake word.                                                                                                                                                            |
| `emsc-earthquakes.adapter.ts` | EMSC FDSN GeoJSON (feed `emsc-fdsn-geojson`): ISO times, positive `depth`, region as the place, `unid` for the event page; the USGS words.                                                                                                       |

The registry is a plain const map, not a multi-provider `InjectionToken`: adapters are pure objects with nothing to
inject and the set is fixed at build time, so pure code and tests read it without TestBed.

**A feed kind with no adapter** (or none, in a catalog before ADR-0063) is never fetched or drawn (never as earthquakes): the panel shows its title with
`unknownKindText` ("… is not shown: this version of Locatrix cannot read its feed (kind "x")"), the `live=` id is
dropped, and `LiveLayerService` warns once per layer in the console.

**URL tokens.** `liveUrl` fills in `{window}`; a `{start}` stays in the URL, which is the feed's key while its window
is shown, and `liveRequestUrl` fills it in at each request with the window's start (UTC, to the minute; only windows of
a known length). EMSC takes `starttime` this way (ADR-0050 amendment, 2026-12-08).

**Ids.** A live layer's id has its country's prefix (`ro-usgs-earthquakes`, ADR-0063; renamed in wave 20 M2). A
renamed layer lists its old ids in `formerIds`, and the route guard rewrites a link's `live=` list with them
(`core/ids/former-ids.ts`), so `?live=usgs-earthquakes` still opens it.

Imports: only `interfaces/`, `core/i18n/` (format, locale) and this folder (shared/ zone, ADR-0062).

## Adding a feed kind

1. Check the feed's licence and CORS (ADR-0050); the pipeline lists the layer with a new `feed` (and its drawing `kind`).
2. Write `<name>.adapter.ts`: `parse` into `LiveEvent`s (id, position, time, place text, https link; the feed's numbers
   in `values` under your own names), skipping and counting features without id, position or time.
3. Words with `$localize` and `@@live.<id>` ids; add the Romanian targets to `src/locale/live.ro.xlf`.
4. Add it to `LIVE_FEED_ADAPTERS` (keyed by its `feed`); a spec on a small real sample in `testing/`.
