# Web: motion

Read when: you add or change an animation.
Last verified: 2026-12-25, 1c49b69d

## What it is

The motion system: tokens, enter/leave classes, skeletons, view transitions. Motion never carries meaning and is
off under `prefers-reduced-motion`. Colour and accessibility: [web-colour-a11y](web-colour-a11y.md).

## How it works

- `styles.scss` "Motion": tokens `--lx-motion-press|fast|medium|slow` (90/140/240/420 ms), `--lx-ease-*`; classes
  `lx-enter-*` / `lx-leave-*` (with `animate.enter|leave`), `.lx-stagger` + `--lx-i`, `.lx-expand.open`,
  `details.lx-details`, `.lx-skeleton`, `.lx-hover-lift`, `.lx-pressable`, `.lx-chevron`.
- Controls answer within `--lx-motion-press`; slow work after the next paint. A new value re-creates its element to
  fade in (`@for (v of [value()]; track v)`), never a count-up.
- Dropdowns (`styles.scss` "Dropdowns"): Material panels unroll from their trigger (`lx-drop-in`/`lx-drop-out`);
  keep Material's keyframe names in the `animation` lists (it waits for their `animationend`). A select opened again
  while it closes keeps its closing class: two `:has(.mat-select-open)` rules keep it visible and let the click through.
- Tabs slide from the side travelled (`--lx-tab-dir`); touch swipe between tabs in `lx-tab-bar` (never on maps or fields).
- `shared/ui/motion.ts` `settle(el)`: rows settle after a sort or page change.
- View transitions (`shared/ui/view-transition/`, README): `[lxMorph]` links morph into the next page's title;
  none for same-path changes; a page slower than 400 ms drops its transition.
- Map fills cross-fade on new values (`shared/map/map-motion.ts`); none on first draw, level/theme change or camera move.
- Data icons (`shared/indicators/data-icons.ts`: `categoryIcon`, `changeIcon`) sit beside words (`aria-hidden`), never
  alone; better/worse stays with colour and words.
- Topic icons (`shared/indicators/topic-icons.ts`): `indicatorIcon(id, category)` beside an indicator's name, `topicIcon(conceptId)`
  beside a concept. Keyed by singular English words of the id, never whole ids. A new topic is one line there; a word that
  misleads goes in `NO_PICTURE` or `ONLY_IN`. Things on maps: [web-map](web-map.md), ADR-0109.
- `lx-icon.lx-lead-icon`: the quiet icon before one name among many; it hops once (`lx-icon-hop`) when its `.lx-hover-lift` or
  `.lx-icon-host` box is hovered or focused; `lx-head-icon` grows on focus too. Legend markers enter with `lx-enter-pop`; a
  selected map point answers with one ring (`ringSelection`; a tiled point once its position is known, from the click or a drawn tile).
  A group zooms open in 600 ms, at once under reduced motion; the ring of a point a list points at stands still.
- Icons (`styles.scss` "Icons beside words"): thin outlined Material Symbols only (paths copied from
  `@material-symbols/svg-400`, never drawn by hand). Section headings lead with `lx-icon.lx-head-icon` (accent; grows
  a little on its card's hover); the i18n text moves into an inner `<ng-container i18n>` so its message is unchanged.
  Onward icons step their way on hover/focus (`lx-nudge`, `-back`, `-down`, `-up`, `-out`); refresh/shuffle `lx-turn`.
- Waiting: one spin (`lx-spin`, `--lx-spin`): `lx-icon.spin` beside words or the `.lx-spinner` ring; `lx-tab-in` and
  `lx-grow-x` are global keyframes, not copied into components. Delays are multiples of `--lx-stagger-step`.

## Gotchas

- Animations inside a closed `<details>` never finish (axe waits on them): draw a collapsible's animated content only
  while open.
