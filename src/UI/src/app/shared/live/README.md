# shared/live/ — live layers and their feed adapters (ADR-0050)

A live layer (`catalog.live`, `LiveLayerInfo`) is a feed the reader's browser fetches itself. What depends on the feed
is its adapter (`LiveFeedAdapter`), chosen by `LiveLayerInfo.feed`, not by `kind`. Registry: `LIVE_FEED_ADAPTERS` in
`live-feed-adapters.ts`.

- An unknown feed kind is never fetched or drawn; the panel says so and the `live=` id is dropped.
- `liveUrl` fills `{window}`; `liveRequestUrl` fills `{start}` at each request.
- Old ids go in `formerIds` (`core/ids/former-ids.ts`).

## Adding a feed kind

1. Check the feed's licence and CORS (ADR-0050); the pipeline lists the layer with a new `feed` and its `kind`.
2. `<name>.adapter.ts`: `parse` into `LiveEvent`s; skip and count features without id, position or time.
3. `icon`: what its events are (`npm run icons:add -- <name>` brings a new Material Symbol in).
4. Words with `$localize` and `@@live.<id>` ids; Romanian targets in `src/locale/live.ro.xlf`.
5. Add it to `LIVE_FEED_ADAPTERS`; a spec on a small real sample in `testing/`.
