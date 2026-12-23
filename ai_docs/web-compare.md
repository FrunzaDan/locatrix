# Web: Compare page

## What it is

`/compare?places=<id>,<id>,<id>`: up to three places of one level side by side, every published value by category,
read from the place files ([place-files](place-files.md)). Not Analytics → Compare (one indicator over time).

## Key files / paths

- `src/UI/src/app/features/compare/` (README there): `compare-places.ts` (address), `compare-rows.ts` (tables),
  `lx-place-picker` (`shared/geography/place-picker/`), the page. Messages: `src/locale/comparePage.ro.xlf`.
- Nav item `/compare` (`core/config/nav-items.constants.ts`, shortcut `g c`); link helper `comparePlacesLink()`
  (`shared/url/app-links.ts`); the place page's side-by-side tab links in with both places.

## How it works

- The address holds the places; unknown ids, repeats, the country, another level than the first place's and a fourth
  place are left out (a notice for each but repeats) and the address is rewritten.
- One rxResource loads every chosen place's file through `PlaceStore` (cached per place); a failed file shows on its
  card and its column says "No value".
- Rows: per top-level category (catalog order, a child category under its parent) and dataset (catalog order), every
  indicator at least one place has, each place's `latest` value, period, flag and rank.
- Best rank only when comparable (same latest period, ranked, no coverage gap, a better side, not all tied); else the
  row says why. Counts per category are of those rows only. Values are never subtracted.

## Gotchas

- A UAT file holds ~960 indicators: only open categories render their tables (first open by default; a filter
  opens all, and what is closed under it does not change the unfiltered page).
- `layout-overflow.spec.ts` opens the page with the first three UATs.
