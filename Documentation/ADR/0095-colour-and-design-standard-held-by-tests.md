# ADR-0095: One colour standard and one design scale, held by tests

**Status:** Accepted (owner, 2026-12-21). Builds on ADR-0015 (better or worse) and ADR-0040 (dark mode).

## Context
The colours drifted several times: a pink and blue grid for two-indicator maps, blue and orange ramps for counts, grey
and accent bars for values, although the notes named the scale. Written rules alone did not hold; most changes are made
by AI agents that see a few files at a time.

## Decision
- **A colour that stands for a value** is on one scale: dark red → red → orange → yellow → green → dark green. With a
  better side: red worse, green better. Without one: yellow low, green high, never red. Counts and sizes: `SEQUENTIAL`
  (yellow → dark green). The app has no other ramp.
- **Other hues only tell things apart**: places compared, transport modes, parties, map layers, one line alone. The
  violet marks sensitive indicators (ADR-0048). Grey is only "no data".
- **One design scale** (`:root` in `styles.scss`): text sizes `--lx-fs-*`, corners `--lx-radius*`, shadows
  `--lx-shadow-*`, weights 400 to 700; heading sizes follow the rank.
- **A legend never covers the map**: it has its own column, or a row under a narrow map. God's Eye alone floats it.
- **Tests hold it**, in every `ng test` (`src/UI/src/app/core/theme/`):
  - `colour-standard.spec.ts`: every colour of `palette.ts` is sorted into values, names or greys; value colours stay
    between red and green, in order; no colour code outside `palette.ts` and `styles.scss`; the naming colours are used
    only by the files listed there, each with what it names.
  - `design-scale.spec.ts`: no raw text size, corner, weight or shadow; no `h2` size of its own.
- `lx-verdict-*` classes always win over a component's own colour.

## Consequences
- A new hue, or a naming colour in a new file, fails the build until it is added to a list on purpose. Widening a list
  is the owner's decision and amends this ADR.
- The tests read source text: a colour computed at run time is not seen. Look at the page as well.

## Amendment (2026-12-26): spaces and window widths
Text sizes and corners held, but spaces had grown to 169 different padding and gap rules and layouts changed at more than 20 window
widths. Paddings, margins and gaps now take 0, 1, 2, 4, 6, 8, 12, 16, 20, 24, 32 or 48 px, and layouts change at 600, 760, 960 and
1200 px. `design-scale.spec.ts` checks both and lists the exceptions: lengths that line something up with an icon or a field, and the
top bar on very narrow phones. The brand gradient is left to the logo: on a number or a title it looked like a value's colour.
