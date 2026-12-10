# view-transition — shared-element page transitions (UX wave 5)

Moving between pages feels continuous: the card or chip a reader pressed morphs into the title of the page it opens,
and back again on Back; one place's Overview map morphs into the next place's. Built on the browser's View
Transitions API through the router's `withViewTransitions` (`app.config.ts`). Nothing changes in browsers without
the API; nothing moves under `prefers-reduced-motion: reduce`.

## Parts

- `view-transition.ts` — pure helpers: `transitionKind(from, to, reduceMotion)` (the rule: `none` for the same path,
  i.e. a tab, a map move or a filter, and under reduced motion; `same-route` for one place to another; `page` else),
  `titleName(path)` (`['places', 'RO_1']` → `lx-title-places-RO_1`, a CSS ident), `samePageName(role)`,
  `nameElement(el, name)` (sets `view-transition-name`, `view-transition-class: lx-morph` and the mirror attribute
  `data-lx-transition`), `followsInPlace(click)`, `finishEntry(el)`, `MAX_WAIT_MS` (400).
- `view-transition.service.ts` — keeps every name unique in the document. `begin` is `onViewTransitionCreated`: it
  skips `none`, drops a transition whose page takes longer than `MAX_WAIT_MS` to draw (`skipTransition`, never
  blocking the navigation), and clears its names when the transition finishes.
- `view-transition.directives.ts`:
  - `[lxMorph]` on a `routerLink`: on a plain click the link (or its part, `lxMorph="h3"`) takes the title name of
    the page it opens; it lets go once the old page is captured (the router's first `ActivationEnd`). After that,
    the first `[lxMorph]` link on the new page that leads back to the page just left takes that page's title name
    until the transition ends (Back morphs the title into the card). Ctrl/⌘/middle clicks and `target` links: nothing.
  - `[lxPageTitle]` — the page's title, always named for the page's path (follows a new `:id` on a reused page).
    `lx-page-header` sets it on its `h1`; the category hero's `h1` has it too.
  - `[lxSamePageMorph]="'place-map'"` — named only while a navigation stays on that kind of page.
- Styles (`styles.scss`, after "Page changes"): `::view-transition-group(*.lx-morph)` moves over
  `--lx-motion-medium` (240 ms) with `--lx-ease-in-out`; a named element with no counterpart (`:only-child`) leaves
  and arrives with its page (`lx-page-out`, `lx-fade-up`); `[lxPageTitle]` is as wide as its text (text morphs into
  text). The reduced-motion block removes every view-transition animation.

## Where it is used

Dashboard category tiles and freshness table → category / dataset page; category page sub-category chips, group
heads and dataset links; dataset list cards (`lxMorph="h2"`); place Overview: parent link, neighbour chips, category
cards (`lxMorph="h3"`), neighbour bars; twins table; places-inside table; My places cards → place title. The
Overview map: `lxSamePageMorph="place-map"`.

## Adding one

Put `lxMorph` on a `routerLink` that leads to a page with an `lx-page-header` (or an `h1` with `lxPageTitle`) and
import `MorphLinkDirective`. Prefer a short inline part (the title text): a block box morphs its whole width.
