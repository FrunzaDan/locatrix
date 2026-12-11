# ADR-0082: Icons beside words everywhere, in two tables

**Status:** Proposed (owner, 2026-12-11: "add icons in as many places as you can … keep the overall existing style
(narrow lines, minimal) … make more consistent animations"; "employ more subagents if needed").

## Context
- Most section headings, "show more", "clear", "cancel" and "save" controls had no icon; the ~30 headings that did
  were styled one way per component. Motion had three spinners (1 s, 0.9 s, 0.8 s), duplicated keyframes and
  hard-coded delays.
- All icon paths lived in one object in `main` (no tree-shaking of object properties). Adding ~70 icons took the
  initial bundle from 716 kB to 741 kB, past the 720 kB error budget.

## Options
1. One table in `main` and a higher budget. 2. One file per icon imported by name (every template and data file
   changes; icon names read from data need a registry anyway). 3. Two tables: the shell's, `core/`'s and the
   `shared/ui` kit's icons in `main`; every other icon in a lazy chunk that the router loads beside each page.

## Decision
- Option 3. `ICONS` (`core/config/icons.constants.ts`) holds the first-download icons; `MORE_ICONS`
  (`icons-more.constants.ts`) the rest, typed by `MORE_ICON_NAMES` so the compiler keeps the two in step.
  `icon-loader.ts`: `loadMoreIcons()` (once; a failed fetch is retried later), `iconPath()` (reactive), and
  `withIcons()`, which every lazy route wraps around its `import()`, so a page draws its icons with its text.
- Icons stay Material Symbols outlined, weight 400, copied from `@material-symbols/svg-400` (Apache-2.0); never drawn
  or edited by hand; unused ones are removed.
- Section headings lead with `lx-icon.lx-head-icon`; the i18n text moves into an inner `<ng-container i18n>` so no
  message changes. Onward icons step their way on hover (`lx-nudge*`), refresh-like ones turn (`lx-turn`); one
  spinner (`lx-spin`, `--lx-spin`, `.lx-spinner`); `lx-tab-in` and `lx-grow-x` are global keyframes.

## Consequences
- Initial bundle back under the error budget (still over the 695 kB warning, as before).
- An icon used only by a page goes in `MORE_ICONS`; one used by the shell, `core/` or `shared/ui` in `ICONS`. A
  `shared/` component outside `ui/` (map, charts) draws a lazy icon blank until the chunk arrives, which on any
  routed page it already has.
