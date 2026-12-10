# Web: motion

## What it is

The motion system (UX wave, agent M): tokens, enter and leave classes, skeletons and the rules that keep motion
meaningless and optional. Colour and accessibility: [web-colour-a11y](web-colour-a11y.md).

## How it works

- Motion (styles.scss "Motion", UX wave M): tokens `--lx-motion-press|fast|medium|slow` (90/140/240/420 ms), `--lx-ease-*`;
  `lx-enter-*` / `lx-leave-*` (fade, up, down, left, right, pop; `animate.enter|leave`), `.lx-stagger` + `--lx-i`;
  `.lx-expand.open` (grid rows 0fr→1fr), `details.lx-details`, `.lx-target-flash`, `.lx-skeleton`, `.lx-hover-lift`,
  `.lx-pressable`. Animations inside a closed `<details>` never finish (axe waits on them): draw a collapsible's
  animated content only while open. Controls answer within `--lx-motion-press` (pressed give, state layers, strong focus rings,
  `touch-action: manipulation`); slow work after the next paint. A new value re-creates its element
  (`@for (v of [value()]; track v)`) to fade in, never a count-up. `lx-view-state skeleton=…` + `[action]` slot; legends
  emit `classHover`; `chartMotion()` + quick tooltips (`chartChrome`). View transitions skip query-only changes; map
  `fitBox` flies (`essential: false`). Motion never carries meaning; all off under `prefers-reduced-motion`.
- Dropdowns (UX wave 2, styles.scss "Dropdowns"): `mat-select`, `mat-autocomplete` and `mat-menu` panels unroll from
  their trigger (`lx-drop-in`: a clip reveal from the top edge below the field, from the bottom edge above it, where the
  CDK's `…-panel-above` / `mat-menu-above` classes set `--lx-drop-y` and `--lx-drop-clip`) and fold back on close
  (`lx-drop-out`, select and menu; Material removes an autocomplete at once). Material's keyframe names
  (`_mat-select-exit`, `_mat-menu-enter|exit`) stay in the `animation` lists: Material waits for their `animationend`
  (200 ms fallback). Select and menu options fade in one after another (`sibling-index()`, together where unsupported);
  autocomplete options do not (they change while typing). Material drops its `*-animations-enabled` classes under
  reduced motion.
- Tabs: the ink bar glides (`--mat-tab-header-animation-duration` forced to `--lx-motion-medium`, even with
  `animationDuration="0ms"`); a body shown without Material's slide fades in.
- Disclosures: `.lx-expand` and `details.lx-details` close along the same path they open (ease-in-out, with a fade);
  `.lx-chevron` turns in an open `<details>`'s summary, under `[aria-expanded='true']` or with `.open`, and a summary
  holding one drops the browser triangle.
- Changed in place: `shared/ui/motion.ts` `settle(el)` (Web Animations, skipped under reduced motion) lets a table's rows
  settle after a sort or page change (`lx-geo-value-table`, `lx-feature-table`).
- Shared components: bars' rating marks pop in once the bar has grown, values fade in when they change; the
  distribution strip's marker (triangle and thick tick, one HTML element) glides to a new place; status tags pop and turn
  a new icon in; value flags show their kind (`flagIcon`: series break `timeline`, coverage gap `grid_off`, else
  `info`) and pop in; the copy check turns in; a composition bar fades the other parts back under the pointer or focus.
- UX wave 3: the search palette pops in (`lx-pop`), its preview fades in and an accent bar grows on the active option;
  dataset page tabs slide in from the side travelled, as the place page's do (`--lx-tab-dir`).
- UX wave 4: one `lx-tab-bar`; a touch swipe on the panels opens the next/previous tab (≥ 56 px, ≤ ~27°, ≤ 800 ms,
  not from the screen edge, never on maps, fields, sideways-scrolling boxes, `[data-no-swipe]`, selected text); the
  tab slide runs only under `prefers-reduced-motion: no-preference`. Side-by-side marks slide in from the middle;
  the period player pauses on a hidden browser tab (`suspended` input).
- UX wave 5 (`shared/ui/view-transition/`, README): a pressed `[lxMorph]` link (or its part, `lxMorph="h3"`) morphs
  into the title of the page it opens (`lx-page-header`'s h1 has `lxPageTitle`), Back morphs it back; place → place
  animates and the Overview map morphs (`lxSamePageMorph`); same path (tabs, map moves, filters) and reduced motion:
  none (`transitionKind`); 240 ms, class `lx-morph`; a page slower than 400 ms to draw drops its transition.
- Data icons: `lx-indicator-select` shows the chosen indicator's category icon in its field (`categoryIcon`,
  `.lx-indicator-select-category`; the magnifier while typing) and each dataset group's icon and category name.
- Data icons (UX wave 2 phase 0): `shared/indicators/data-icons.ts` `categoryIcon(categoryId)` (18 catalog categories, a fallback
  for an unknown id), `LIVE_LAYER_ICON`, `changeIcon` (direction only; better/worse stays with colour and words). Used on
  dataset cards and chips, KPI cards, place section nav, compare, correlation themes and cards, God's Eye overlays,
  scenes and points nearby. Icons sit beside words (`aria-hidden`), never alone.
- Place page tabs (ADR-0078): a shown panel fades in from the side travelled (`--lx-tab-dir`, `lx-tab-in`; restarts
  because `hidden` → shown restarts CSS animations); the tab marker springs; rank-plot dots slide in from the left
  and fills grow, staggered; category cards lift, their top line grows on hover.
- Pages (UX wave 2): correlation examples fold both ways (see [web-correlation](web-correlation.md)); Analytics tabs slide
  from the side travelled (`features/analytics/compare/compare-motion.ts`); map fills cross-fade on new values (a copy of the last frame faded
  over 280 ms, `shared/map/map-motion.ts`; none on the first draw, a level/theme change, a camera move or reduced motion);
  rows, cards and legend entries stagger; meters and sparklines draw once; page headers fade and slide in; live layers
  pulse a dot while the feed answers. Relative dates: `formatDaysAgo` in `core/i18n/format.ts`.
