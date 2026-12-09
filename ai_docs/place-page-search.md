# Web: place page, search, position words

## What it is

The place page `/places/:id`, the place files in the web app, global search, place ids from links and the distribution strip. Pipeline side: [place-files](place-files.md).

## How it works

- Place files (ADR-0037, `PlaceStore.place()`, null = none for the level → load as before): the God's Eye dossier reads them via `shared/analytics/place-file-profile.ts` (same `ProfileGroup`s as `placeProfile()`, ties share the better rank in both) and loads a dataset only where the file can't say (map period ≠ the latest, other version);
  Analytics compare (per-year datasets) and Explore's trend read the places' files, not every year. Specs build files with `testing/place-file-builder.ts`.
- Global search (`shell/global-search`, shell top bar, `@defer (on idle)`): places (name, level word, parent), datasets, indicators;
  ranking in `shared/indicators/search.ts` (`fold()`, exact > prefix > word start > contains, coarse level first); entities load on first focus; `/` focuses it at once (the shell takes the key, `searchWanted` loads the deferred box, which focuses itself; never in an input).
- Place page `/places/:id` (`features/place`, roadmap D1): reads the place file (`PlaceStore`, ADR-0037); values by
  category with verdict, rank, percentile, band rank and `lx-sparkline` (inline SVG, summary in words), stand-outs (≥ 90 / ≤ 10
  percentile, ≥ 20 peers), neighbours, places inside, gaps, CSV + JSON; pure helpers `features/place/place-file.ts`; no file → notice + map links.
  Points nearby (`lx-place-nearby`, wave 17): card after Neighbours; a checkbox per GeoJSON point layer (wave 18 C):
  nothing loads until one is ticked, then that layer and the place's box (rail stations 65 kB gzip); its list code is `@defer`red; no card for a level without boundaries.
  Position words (percentile, band rank) come from `shared/analytics/distribution.ts` on the page, Explore and the dossier alike; no strip there (one file has no peers' values).
- Sections (wave 15, P): `features/place/place-sections.ts` (`placeSections`, `ancestorsToLoad`, `placeChecks`) groups values by
  top-level category (ADR-0047 `parent`, catalog order; `h4` per child; empty sections hidden; each ends with its sources);
  `place-page/place-dataset.component` draws one dataset. Parts (`partOf`) are one `lx-composition-bar` per total (every
  catalog part, missing = null; the total keeps its row). Categorical values show their label (earlier values in words);
  rows with `isRanked` false get no rank, comparison, headline or stand-out; sensitivity and money notes once per section.
  An ancestor's file (not the country's) loads only for datasets published at its level and not the page's: rows say
  "<County>’s value", link the county, name the sources, never compared or ranked; a page-level gap stays a gap.
  "Two sources": the `checks.json` findings listing the place, both sides with value, period, sources, "why they
  differ" and a link to `/admin#<id>`.
- Print (wave 11): `@media print` in `place-page.component.scss` and `shell.component.scss`; a `.print-only` colophon
  (date, URL) hidden on screen; image download per category card ([web-views](web-views.md)).
- Place ids from a link (God's Eye and Explore `place`, Analytics `places`) go through `GeographyStore.currentId()`: an entity's
  `formerIds` (ADR-0023) open the place silently and the URL is rewritten to the current id.
- Where a value sits (D3): `shared/analytics/distribution.ts` ranks like the place files (`positionOf`, `percentileWords`, `bandRankWords`);
  `lx-distribution-strip` (ticks in the scale's colours, reference line, selected = triangle, far-out values beyond 3 × IQR
  in compressed ends) ends the map legend (`places` input) and Explore's entity panel (+ band rank from `PlaceStore`).

## Place page usability (UX wave, 2026-12-05)

- Breadcrumbs (`place-breadcrumbs`): country › … › parent › place, from `GeographyStore` parents (no level named);
  narrow screens keep only "‹ parent".
- Tabs (2026-12-09, ADR-0078; replaced the sticky scroll-spy table of contents): `place-tabs.ts` (`placeTabs`,
  `activeTab`, `tabOfFragment`, `tabQuery`), `tab-bar/place-tab-bar.component` (links to `?tab=<id>`, `aria-current`,
  sliding marker, ← → Home End, a select below 720 px), `place-tab-effects.ts` (print hooks, old `#place-category-*`
  links → tab, slide direction and scroll back to the panels' top). Overview (default) · Stands out · each category ·
  Around · Data and sources. Panels `[data-tab-panel]` all in the page, inactive `hidden`, all printed.
- Overview (`overview/`, README there): map (`lx-place-overview-map`), At a glance, headline KPIs, Where it ranks
  (`lx-place-rank-plot`), In numbers, Fingerprint, trend + neighbour bars, Over time tiles, full bars, a card per
  category; picks published values by stated rules, computes none.
  Category tabs open with their key values (rank plot) and chips to each dataset (`#place-ds-<id>`).
- Sources: `lx-source-chip` under each headline KPI, the stand-out list, each dataset table and full bar; indicator
  names link to `/datasets/<id>#indicator-<id>`. The per-section licence lines stay.
- Links onward per row: Explore, God's Eye, Compare (this place and its parent), all from `shared/url/app-links.ts`.
- `checks.json` loads when the Data tab opens, on `beforeprint`, Ctrl/Cmd+P (`print.ts`) and the print media query (a browser
  prints the page as it is when `beforeprint` returns); File > Print before it loads may still miss "Two sources".
- Departures (God's Eye dossier): the button says before the click that it loads the timetable (~0.3 MB) and after it
  when the place has no station (no published station-place index yet).
- UX wave 2 (D): hero chips (level, population band from `peers.band`), category icons on the tabs, a neutral percentile meter (ranked rows), category icons on headline tiles, MPs' party/group chips (`shared/analytics/place-motion.ts`).
  Search options carry a type icon (F); the active option shows an accent bar.
