# Web: place page, search, position words

## What it is

The place page `/places/:id`, the place files in the web app, global search, place ids from links and the distribution strip. Pipeline side: [place-files](place-files.md).

## How it works

- Place files (ADR-0037, `PlaceStore.place()`, null = none for the level → load as before): the God's Eye dossier reads them via `utils/place-file-profile.ts` (same `ProfileGroup`s as `placeProfile()`, ties share the better rank in both) and loads a dataset only where the file can't say (map period ≠ the latest, other version);
  Analytics compare (per-year datasets) and Explore's trend read the places' files, not every year. Specs build files with `testing/place-file-builder.ts`.
- Global search (`components/global-search`, shell top bar, `@defer (on idle)`): places (name, level word, parent), datasets, indicators;
  ranking in `utils/search.ts` (`fold()`, exact > prefix > word start > contains, coarse level first); entities load on first focus; `/` focuses it.
- Place page `/places/:id` (`components/place-page`, roadmap D1): reads the place file (`PlaceStore`, ADR-0037); values by
  category with verdict, rank, percentile, band rank and `lx-sparkline` (inline SVG, summary in words), stand-outs (≥ 90 / ≤ 10
  percentile, ≥ 20 peers), neighbours, places inside, gaps, CSV + JSON; pure helpers `utils/place-file.ts`; no file → notice + map links.
  Position words (percentile, band rank) come from `utils/distribution.ts` on the page, Explore and the dossier alike; no strip there (one file has no peers' values).
- Print (wave 11): `@media print` in `place-page.component.scss` and `shell.component.scss`; a `.print-only` colophon
  (date, URL) hidden on screen; image download per category card ([web-views](web-views.md)).
- Place ids from a link (God's Eye and Explore `place`, Analytics `places`) go through `GeographyStore.currentId()`: an entity's
  `formerIds` (ADR-0023) open the place silently and the URL is rewritten to the current id.
- Where a value sits (D3): `utils/distribution.ts` ranks like the place files (`positionOf`, `percentileWords`, `bandRankWords`);
  `lx-distribution-strip` (ticks in the scale's colours, reference line, selected = triangle, far-out values beyond 3 × IQR
  in compressed ends) ends the map legend (`places` input) and Explore's entity panel (+ band rank from `PlaceStore`).
