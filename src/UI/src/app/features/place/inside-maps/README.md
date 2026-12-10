# Place page: small maps of the places inside

The Around tab's "Where values are high or low among the <places> of <place>" (UX wave 4, ADR-0079): one small map per
key value, each place inside coloured by its value, so a reader sees where inside a place values are high or low.
Messages: area `placeInside` (`src/locale/placeInside.ro.xlf`).

## Parts

- `place-inside-maps.component.*` (`lx-place-inside-maps`): inputs `place`, `groups` (the page's `children()`, one per
  level of the places inside) and `highlights` (the Overview's picks). Level buttons when the place has children at
  several levels (a country's regions, counties); the first level is shown. A light level (GeoJSON) loads when the
  section nears the viewport (`whenVisible`, so a hidden Around tab loads nothing); a level the catalog publishes as
  tiles (`boundaryTiles`, never a level id) is a heavy file and loads only after "Show maps" (owner question 8), with
  its size on the button when the server's `Content-Length` of a HEAD request says it. Only the children's features are
  kept (`childFeatures`, by id).
- `inside-map-card.component.*` (`lx-place-inside-map`): one map as the category page's key map is: observations of
  the indicator's latest period at the level (a modelled one is never picked), `publishedValues`, `indicatorScale` with
  the country's value as the reference (Explore's scale, so a colour means the same; red only for worse with a cited
  direction; sensitive and categorical values are never picked, so none is judged), coverage gaps grey. Title to
  Explore with the level, period and place picked; dataset page; source chip; under the map the place's own value and
  period as the page shows them. Clicking a place, or Enter on the list's one tab stop, opens its page (`lx-small-map`).
- `inside-map-legend.*`: the one-line legend (a copy of the category page's, kept here: a page never imports a page).
- `inside-maps.ts`: `insideValues` (each category's best Overview pick before any second pick, one per dataset, one
  population, only datasets published at the level, at most 6), `childFeatures`, `insideLevels`, `megabytes`.

Colours and checks as everywhere: palette tokens only, grey for no data, no rank or judgement for sensitive values.
