# view-transition — shared-element page transitions

The card or chip a reader pressed morphs into the title of the page it opens, and back on Back; one place's Overview
map morphs into the next place's. Built on the View Transitions API via the router's `withViewTransitions`
(`app.config.ts`). Nothing changes without the API; nothing moves under `prefers-reduced-motion: reduce`.

## Rules

- `transitionKind(from, to, reduceMotion)`: `none` for the same path (a tab, a map move, a filter) and under reduced
  motion; `same-route` for one place to another; `page` otherwise.
- `ViewTransitionService` keeps every `view-transition-name` unique in the document. A transition whose page takes
  longer than `MAX_WAIT_MS` (400) to draw is skipped (`skipTransition`), never blocking navigation.
- `[lxMorph]` on a `routerLink`: on a plain click the link (or its part, `lxMorph="h3"`) takes the title name of the
  page it opens and lets go once the old page is captured (first `ActivationEnd`). On the new page, the first
  `[lxMorph]` link back to the page just left takes that page's title name, so Back morphs too. Ctrl/⌘/middle
  clicks and `target` links: nothing.
- `[lxPageTitle]`: the page title, named for the page's path (`lx-page-header` sets it on its `h1`).
- `[lxSamePageMorph]="'place-map'"`: named only while a navigation stays on that kind of page.
- Styles in `styles.scss` ("Page changes"); the reduced-motion block removes every view-transition animation.

## Adding one

Put `lxMorph` on a `routerLink` that leads to a page with an `lx-page-header` (or an `h1` with `lxPageTitle`) and
import `MorphLinkDirective`. Prefer a short inline part (the title text): a block box morphs its whole width.
