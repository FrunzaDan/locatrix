# Web: Compare page

Read when: you change `/compare`.
Last verified: 2026-12-28, 2b2a11c8 and the uncommitted work

## What it is

`/compare?places=<id>,<id>,<id>`: up to three places of one level side by side, every published value by category,
read from the place files ([place-files](../pipeline/place-files.md)). Not Analytics → Over time (one indicator over the years). Names: [language](language.md).

## Key files / paths

- `src/UI/src/app/features/compare/` (README there): `compare-places.ts` (address), `compare-rows.ts` (tables),
  `lx-place-picker` (`shared/geography/place-picker/`), the page. Messages: `src/locale/comparePage.ro.xlf`.
- `maps/` (`lx-compare-maps`): the compared places side by side on the map.
- `start/`: ready pairs (`lx-compare-start`) and the way to one place's similar places (`lx-compare-similar`) while no place is chosen.
- Nav item `/compare` (`core/config/nav-items.constants.ts`, shortcut `g c`); link helper `comparePlacesLink()`
  (`shared/url/app-links.ts`); the place page's side-by-side tab links in with both places.

## How it works

- The address holds the places; unknown ids, repeats, the country, another level than the first place's and a fourth
  place are left out (a notice for each but repeats) and the address is rewritten.
- One rxResource loads every chosen place's file through `PlaceStore` (it keeps the last 30 used); a failed file shows on its
  card and its column says "No value".
- No place chosen: pairs of the reader's pinned places of one level (the first pinned with each other one, three at most); without
  such a pair, the two highest of up to three featured indicators, each with its figure, period and source. Never a figure whose
  high side is the worse one, nor a tie for second. Reads those datasets' latest period only.
- The header has "Copy link" once a place is chosen. Find sends up to three ticked results here.
- Rows: per top-level category (catalog order, a child category under its parent) and dataset (catalog order), every
  indicator at least one place has, each place's `latest` value, period, flag and rank.
- Best rank only when comparable (same latest period, ranked, no coverage gap, a better side, not all tied); else the
  row says why. Counts per category are of those rows only. Values are never subtracted.

## The maps

- One map per place, each framed on its place, all with one indicator, period, level, legend and highlight. The colour scale is made
  from every place of the level drawn, as in Explore. Shown from two places on, when their level has boundaries.
- Address: `map` (indicator key), `mlevel`, `mperiod`; what cannot be shown gets a link notice. Default level: the one just below the
  places, else their own, else the first with values (`compareMapLevel`).
- Choosing places of another level clears `mlevel` and `mperiod`, and `map` when its dataset has no values there.
- "Move together" (on by default, not in the address): every map is linked to the first with `cameraPartner` and
  `cameraLink="relative"`: the same shift and zoom, each around its own place. "Reset view" unlinks them, flies each home, links again.
- Under the legend, `lx-open-in` opens the figure on Explore (its level and period) and on God's Eye.
- `@defer (on viewport)`: MapLibre and the boundaries load only when the section scrolls into view. Cooperative gestures; one column on
  a phone.
- No overlays (hospitals, stations): building those layers is God's Eye's own code, which another page may not import.

## Gotchas

- A UAT file holds ~960 indicators: only open categories render their tables (first open by default; a filter
  opens all, and what is closed under it does not change the unfiltered page).
- `layout-overflow.spec.ts` opens the page with the first three UATs.
