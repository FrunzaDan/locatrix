# view-transition — shared-element page transitions

The card or chip a reader pressed morphs into the title of the page it opens, and back on Back. Built on the View
Transitions API via the router's `withViewTransitions` (`app.config.ts`). Nothing moves under
`prefers-reduced-motion: reduce`.

## Adding one

Put `lxMorph` on a `routerLink` that leads to a page with an `lx-page-header` (or an `h1` with `lxPageTitle`) and
import `MorphLinkDirective`.
