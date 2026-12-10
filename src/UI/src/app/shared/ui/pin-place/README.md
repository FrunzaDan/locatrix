# pin-place (My places, UX wave 4, idea 9)

`<lx-pin-place [placeId]="id" />`: the Pin / Pinned toggle on a place's page (`aria-pressed`). It uses
`core/stores/my-places.service.ts` and the dashboard's `features/dashboard/my-places/` section.

- Storage: browser `localStorage` only, key `locatrix.myPlaces`, `{ version: 1, places: [{ id, pinnedAt, seen }] }`.
  Nothing is sent anywhere; there is no account. At most 12 pins (`MY_PLACES_LIMIT`); at the cap the button says so
  in words (live region plus visible text) and pins nothing. A blocked storage (private mode) is ignored: pins last
  until the page closes. A `storage` event reloads the list, so two tabs agree. Another version of the JSON is ignored.
- `seen` is the data build day (`catalog.generatedAt`, `yyyy-MM-dd`, `dataStamp()`) the reader last opened the place
  at: pinning stamps it, and every later visit to a pinned place's page moves it forward (never back).
- Dashboard dot: `changedSince()` lists the datasets the changelog (`FreshnessStore.changelog`) added or re-versioned
  on a build day after `seen`, that have values at the place's level (`DatasetInfo.geoLevels`); each links to its page.
  Builds on the same day as the last visit are not seen as new (a day is the finest the changelog dates).
- Order: move up/down buttons (keyboard first; focus is returned to the moved card's button and the move is said in
  a live region). Dragging is not built.
- Colour: the dot is the accent colour, not red or green (it says "new", not better or worse).
