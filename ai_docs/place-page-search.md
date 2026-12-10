# Web: place page, search, position words

## What it is

The place page `/places/:id`, the place files in the web app, global search, place ids from links and the distribution strip. Pipeline side: [place-files](place-files.md).

## How it works

- Place files (ADR-0037, `PlaceStore.place()`, null = none for the level → load as before): the God's Eye dossier reads them via `shared/analytics/place-file-profile.ts` (same `ProfileGroup`s as `placeProfile()`, ties share the better rank in both) and loads a dataset only where the file can't say (map period ≠ the latest, other version);
  Analytics compare (per-year datasets) and Explore's trend read the places' files, not every year. Specs build files with `testing/place-file-builder.ts`.
- Global search is a command palette (UX wave 3, ADR-0079; `shell/global-search/README.md`): a top-bar button
  (`#lx-search-trigger`, `@defer (on idle)`); `/` or Ctrl+K / ⌘K on `window` open a CDK dialog (God's Eye's box keeps
  them on its page). Groups ordered by best match: On this page (`PageTabsService`, place and dataset tabs), places,
  indicators (→ `#indicator-<id>`, Shift+Enter → Explore), datasets, categories, pages; Recent (ids only, 8). Ranking
  `shared/indicators/search.ts` (`fold()`). Wide screens preview the active result (a place's population after 250 ms).
- Place link previews (`shared/place-preview/`, README): `[lxPlacePreview]="id"` on place links shows a hover/focus
  card after 350 ms (name, level, parent, locator, then population, top/bottom tenth counts, a percentile strip from
  the place file via `PlaceStore`); pointer devices only.
- Category pages `/categories/<id>` (`features/category/README.md`): Overview card headings and each category tab's
  "All of <category> across the country" link there; the card foot still opens the tab.
- Place page `/places/:id` (`features/place`, roadmap D1): reads the place file (`PlaceStore`, ADR-0037); values by
  category with verdict, rank, percentile, band rank and `lx-sparkline` (`shared/charts/sparkline/`, inline SVG, summary in words, breaks and gaps marked), stand-outs (≥ 90 / ≤ 10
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
  `activeTab`, `tabOfFragment`, `tabQuery`), the shared `lx-tab-bar` (`shared/ui/tab-bar/`, UX wave 4: links to
  `?tab=<id>`, `aria-current`, ← → Home End; ≤ 600 px a compact strip with previous/next arrows, 44 px touch targets;
  swipe between tabs on touch, `swipeBetweenTabs`), `place-tab-effects.ts` (print, old `#place-category-*` links,
  slide direction). Overview · Stands out · each category · Around · Data and sources; a panel is built when first opened or printed (`builtTabs`).
- Overview (`overview/`, README there): map (`lx-place-overview-map`), At a glance, headline KPIs, Where it ranks
  (`lx-place-rank-plot`), In numbers, Fingerprint, trend + neighbour bars, Over time tiles, full bars, a card per
  category; picks published values by stated rules; the only computed figure is What changed's % change (Explore's
  formula, said so). UX wave 6 (ADR-0080): Among all places (`distribution/`, a beeswarm of every place on the map's
  value, the place ringed, its parent's places orange, the rest grey; three places above and below as links) and What
  changed (`changes/`, ≤ 8 largest moves between consecutive periods of the cards' key values, pairs across a break,
  flag or gap left out and counted). Loads one year for the map; the trend chart on viewport. Time under the map (UX wave 4): the period player
  steps the map and neighbour bars. Around tab: small maps of the places inside (`inside-maps/`, a heavy level after
  "Show maps"); a Pin button in the header (My places, dashboard).
- Side by side (UX wave 4, `features/place/versus/README.md`): `?vs=<id>` adds a tab after the Overview ("vs <name>")
  with both places' key values, ranks on one track and words (higher / ranks better, same period only; nothing
  computed); "Compare" next to neighbours and twins; another level refused with a note and a picker; × drops `vs`.
- Sources: `lx-source-chip` under each headline KPI, the stand-out list, each dataset table and full bar; indicator
  names link to `/datasets/<id>#indicator-<id>`. The per-section licence lines stay.
- Links onward per row: Explore, God's Eye, Compare (this place and its parent), all from `shared/url/app-links.ts`.
- `checks.json` loads when the Data tab opens, on `beforeprint`, Ctrl/Cmd+P (`print.ts`) and the print media query (a browser
  prints the page as it is when `beforeprint` returns); File > Print before it loads may still miss "Two sources".
- UX wave 2 (D): hero chips (level, population band from `peers.band`), category icons on the tabs, a neutral percentile meter (ranked rows), category icons on headline tiles, MPs' party/group chips (`shared/analytics/place-motion.ts`).
  Search options carry a type icon (F); the active option shows an accent bar.
