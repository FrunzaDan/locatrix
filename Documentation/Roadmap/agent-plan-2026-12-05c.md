# Agent plan, 2026-12-05 (UX wave: motion, sources, links, collapsible sidebar)

Owner's ask (2026-12-05): "focus this session on frontend, ui/ux … add animations, improve animations, give the option
for the left menu bar to be made small (pop in and out to the left), improve hyperlinking, add sources on every
data, index, etc. add opacity default to 20%, not 40%. make buttons more responsive (leave scene has lag) … also come up
with own ideas … use more agents. plan and start implementing". Status: **running** (owner's go, 2026-12-05). Wave 17
(`agent-plan-2026-12-05b.md`, data) stays prepared and separate; this wave touches only `src/UI` and docs.
Protocol: `ai_docs/agent-waves.md`. Questions below are taken at the recommendation, each **assumed**.

## What we have today

- Pages: Dashboard, Explore, God's Eye, Datasets, dataset pages, place pages, Analytics, About, Data operations.
- Motion tokens and enter classes in `styles.scss` ("Motion"), view transitions between pages, `chartMotion()`.
- Sources: `lx-source-attribution` (licence lines) on 16 templates; none on KPI cards, bar lists, the entity panel,
  value tables, sparklines. Links built by hand per component; About lists no individual source.
- Sidebar: fixed 240 px on wide screens, slides in below 960 px.
- God's Eye: fill opacity 40 % by default (slider 20–100 %); "Leave scene" is slow to answer.
- Gate (audit fix wave): web 128 files (1012 tests), e2e 203 + 2 skipped; bundle initial 643.10 kB (warning 680 kB).

## Owner questions (recommendation first; all **assumed**)

1. Collapsed sidebar: **an icon rail (~64 px) with names as tooltips**, remembered per browser, key `[` and a button
   at the bottom of the sidebar; on narrow screens unchanged (slides in over the page).
2. Source on every value: **a short line "Source: <name> · Dataset" (`lx-source-chip`) under each KPI, chart, table,
   list and panel**, the source name leading to its entry in a new "Sources" list on About.
3. Opacity: **default 20 %, slider 10–100 %** (so 20 % is not the bottom of the slider).
4. Own ideas taken (each agent's list below): route progress bar, keyboard shortcuts sheet, recent places in search,
   back to top, skeleton loading, breadcrumbs, "Open in…" menus, sticky section navigation with scroll spy, legend
   hover highlighting on maps, dataset filter chips.

## ADR

- ADR-0056 Sources and links on every value; a collapsible sidebar (written 2026-12-05, Proposed).

## Agents (ports 4511–4516; briefs in the session scratchpad `wave-ux/briefs/`)

| Agent | Model | Work | Owns | Port |
|---|---|---|---|---|
| N | Sonnet | Shell: collapsible rail sidebar, route progress, fragment scrolling, shortcuts sheet, recent items in search, back to top | `components/shell/*`, `components/global-search/*`, `constants/nav-items.constants.ts`, `app.config.ts`, new `components/route-progress/`, `components/shortcuts-sheet/`, `services/nav-state.service.ts`, `services/fragment-scroll.service.ts`, `utils/recent-items.ts`; area `nav` | 4511 |
| M | Opus | Motion system and shared components: button responsiveness, skeletons, panel/expand motion, the chip's look | `src/styles.scss`, shared components (`view-state`, `page-header`, `kpi-card`, `bar-list`, `sparkline`, `charts/*`, `map-legend`, `bivariate-legend`, `distribution-strip`, `composition-bar`, `value-flag`, `status-tag`, `copy-link`, `image-export`, `indicator-description`, `indicator-select`, `period-player`, `value-view-control`, `source-chip` (look only), `source-attribution`, `new-tab-link`, `icon`, `link-notice`, `data-disclaimer`); areas `motion`, `sources` | 4512 |
| G | Opus | God's Eye: leave-scene lag, buttons answering at once, opacity 20 %, panel and dossier motion, sources and links in the dossier and legend, legend hover highlight | `components/gods-eye/*`, `gods-eye-scenes/*`, `gods-eye-live/*`, `overlay-feature-card/*`, `overlay-time/*`, `place-dossier/*`, `choropleth-map/*`, `utils/map-*`; area `mapUx` | 4513 |
| E | Sonnet | Explore and Analytics: sources on every value, place names linked, "Open in…" for the indicator, motion | `components/explore/*`, `analytics/*`, `compare-panel/*`, `correlation-panel/*`, `entity-panel/*`, `geo-value-table/*`, `feature-table/*`; area `exploreUx` | 4514 |
| D | Sonnet | Dashboard, Datasets, dataset page, About, Data operations: sources on KPIs and bars, About "Sources" list with anchors, indicator anchors, breadcrumbs, filter chips | `components/dashboard/*`, `dataset-list/*`, `dataset-detail/*`, `data-checks-tile/*`, `admin/*`, `about/*`; area `datasetsUx` | 4515 |
| P | Sonnet | Place page: breadcrumbs, sticky section navigation with scroll spy, sources per section, links onward | `components/place-page/*`, `place-representation/*`, `two-source-checks/*`; area `placeUx` | 4516 |

Not owned this wave: `gods-eye-timetable`, `timetable-*` (wave 17 C), `embed-map`, `nearby-*` (wave 17 Q).

Phase 0 (main session, done before the clones): `utils/app-links.ts` (+ spec), `components/source-chip/` (+ spec; API
fixed: `sources`, `datasetId`, `indicatorId`), translation areas `sources` (2 units), `nav`, `motion`, `mapUx`,
`exploreUx`, `datasetsUx`, `placeUx` in `angular.json`, ADR-0056, this plan.

Contracts between agents: pages place `<lx-source-chip>` themselves (shared components inject no services). About's
sources carry `id="source-<id>"` (D); dataset pages carry `id="indicator-<id>"` per indicator (D); the app-wide
fragment scroll waits for those ids to render (N). Nobody changes `app-links.ts` or the chip's inputs; a need goes to
the report.

M's optional additions (announced mid-wave, not in the other clones): `lx-view-state` `skeleton` + `[action]` slot; `lx-kpi-card` content slot + `link` (AppLink); `lx-source-chip` `compact`; `lx-map-legend` output `classHover`; global classes `lx-leave-*`, `lx-target-flash`, `lx-skeleton`, `lx-hover-lift`, `lx-expand`. Page agents list bindings to them under "Outside my files"; the main session adds them at the merge.

Merge order: M (styles and shared components), N (shell, app config), then G, E, D, P. After the last: `./build-test.sh`.

## Progress

(one entry per merge)
- **M merged** (2026-12-05): taken 42, new 4, conflicts 0. Agent's checks: web 134 files / 1039 tests, lint and format
  clean, i18n 1421/1421 (chip ids extracted once a page uses it), e2e 46/46 (pages, dark-mode, a11y-axe,
  a11y-keyboard, period-player, copy-link, image-export); initial bundle 650.48 kB. Image export first feedback
  1070 ms → ~30 ms (628 ms cold). Not done: search inside the indicator picker (needs an autocomplete), keyboard on the
  bivariate legend. Gotcha: concurrent `ng build` in clones crashed lmdb; `CI=1` turns the disk cache off.
- **E merged** (2026-12-05, before N: no shared files): taken 21, new 6 (`components/open-in/`, `utils/other-period.ts`),
  conflicts 0. Agent's checks: web 132 files / 1028 tests, lint clean, `ng build --localize=en` ok; its e2e was still
  queued on the lock (log `E-e2e.log` in the session scratchpad); the gate's e2e covers it. Not done: Enter on a row
  opens the place, row↔map hover, `feature-table`, links in Compare's chips. Chips not yet `compact` in the axis
  fieldsets (optional).
- **D merged** (2026-12-05): taken 25, new 3, 1 conflict (`source-chip.component.html`, D's prettier-only change; M's
  kept). Main session then used M's APIs as D listed: KPI cards take `[link]` (Explore) with a `compact` chip inside
  (the sibling Explore link and its label removed), bar items carry `link: placeLink(id)` (the extra "Places" rows
  removed), "Clear filters" in the empty state's `[action]` slot, skeletons on dashboard (cards), dataset page and
  About (lines), Data operations (table), dataset list (cards). After M, E, D: web 137 files / 1053 tests, lint and
  format clean. D's Romanian e2e (about, checks, indicator-description) never ran in its clone (lmdb crash): the gate runs them.
- **E follow-up** (after its report): its first e2e failed 3 of 45 (explore:60, change-map:70, a11y-axe Explore: the
  place-page arrow inside the name cell broke exact name matching and target size). E moved it to its own narrow
  column (`[placeLinks]`, unit `exploreUx.table.linkColumn`); the four files copied into the real tree; table and
  Explore specs 56/56. E's e2e rerun (`E-e2e2.log`) was queued; the gate verifies it.
- **G merged** (2026-12-05): taken 23, new 3, conflicts 0. Leave scene measured: 3 ms (map idle, 0 draws) before and
  after, 11–14 → 8–9 ms while a scene loads on a real GPU (software WebGL: 140–210 ms behind tile uploads); open scene
  47–56 → 5–8 ms; dossier close longest task 344 → 135 ms. Fixed: an early "Leave" was overwritten by the scene's
  own link. Map sets feature-state only on data/scale/theme change. Opacity 20 % (10–100 %, live while dragging, URL
  on release). Agent: web 1038 tests, e2e 90 passed / 2 skipped, bundle 645.64 kB. Main session bound `classHover`
  (map legend in God's Eye and the choropleth map, both bivariate legends). After M, E, D, G: web 138 files / 1069 tests.
  Open: layer select's next frame 43–236 ms on GPU (likely Material's panel close), legend highlight untested in e2e.
- **N merged** (2026-12-05): taken 10, new 15, 1 conflict (`source-chip.component.html`, prettier-only again; M's
  kept). N found the cause of the clones' lmdb crash: phase 0's empty `*.ro.xlf` files (no `<unit>`) crash the
  localized `ng build`. `motion` stayed empty (M put no text there), so it is removed from `angular.json` and deleted;
  `placeUx` gets P's units. Agent: web 1045 tests, i18n 1434/1434, e2e 37 passed (shell-nav, global-search, a11y-axe,
  a11y-keyboard, pages); bundle ~665 kB with N alone (sidebar tooltips are CSS `data-tip`: `MatTooltip` there pushed
  the initial bundle to 741 kB); `shell.component.scss` ~8.8 kB (warning 6 kB, error 10 kB). After M, E, D, G, N: web
  143 files / 1092 tests, 3 timing-sensitive specs failed under load (search speed, two page specs) and passed alone
  (104/104). Open: the content follows the sidebar by transitioning `grid-template-columns` (reflow per frame; not
  measured on God's Eye).
- **E e2e** (rerun after the table fix): 25/25 (explore, change-map, a11y-axe, a11y-keyboard); the arrow's name is now "Place page" (`exploreUx.table.placePageName`), copied in; table and Explore specs pass.
- **P merged** (2026-12-05): taken 13, new 9, conflicts 0. Agent: web 1026 tests, e2e place-page, place-sections,
  place-print, representation, checks 16/16 (`--workers=1`: county/UAT pages with ~1,000 rows hit the 60 s timeout
  under parallel load; axe ~19 s on them); bundle 643.23 kB alone. Row links are 28 px targets with a `title`
  (MatTooltip on ~3,000 links was too heavy). Main session: headline KPI chips moved into the card (`compact`),
  skeletons `cards` on the two loading states. Open: up to 4 tab stops per row (a "more" menu would cut it);
  `checks.json` on `beforeprint` is async (a very fast print may still miss it).
- **Gate 1** (all six merged): crash in `ng build` (lmdb "environment is already closed") also in the real tree:
  reproducible with 41 translation files, not with the same units in one file (36 files); fixed by
  `cli.cache.enabled: false` (`build-and-run.md` gotcha). Initial bundle 701.41 kB → 670.03 kB after removing N's
  `MAT_RIPPLE_GLOBAL_OPTIONS` provider (31 kB of `@angular/material/core` pulled into main). Two stale units removed.
  Gate 2: .NET 1466/1466, web 144 files / 1096 tests, i18n 1485/1485; e2e 220 passed, 2 skipped, 3 failed under
  parallel load (two `gods-eye-response` "leave after 300/1500 ms" at 2.1–2.4 s vs a 2 s bar, `representation`
  keyboard timeout); all 14 pass alone (`--workers=1`; leave 6–30 ms to visible).
- **Owner, manual test: "the leave scenes do indeed not work".** Reproduced in a GPU Chrome on the dev server with
  the basemap: the banner went in ~175 ms (its leave animation) and `scene=` dropped, but the map kept the scene's
  layers, overlays and camera, so Leave looked like it did nothing. Fixed (main session): Leave returns to the map
  before the first scene (`beforeScene`, `flyToView`); ADR-0043 amendment; unit 88/88, e2e scenes + gods-eye +
  gods-eye-response 32 passed, 1 skipped.
