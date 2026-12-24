# ADR 0122: A value's flag leads to what it means

- Status: accepted (owner asked for it, 2026-12-23); choices marked assumed
- Builds on: ADR-0009 (source status flags), ADR-0027 (coverage gaps), ADR-0103 (small groups), ADR-0106 (breaks)

## Context

"provisional" or "small group, not ranked" stood beside a value with its code in the hover text, which a phone and a keyboard
cannot reach. The dataset's page listed the flags, but with no more than the label and a count, and nothing led there.

## Decision

1. **The flag is a link** to its entry in the list of flags on its dataset's page: `/datasets/<id>#flag-<code>`, which opens the
   Details tab. A page, not a popover: it can be shared, and Back returns to the value (ADR-0099) (assumed).
2. **The flag carries where it is explained** (`ValueFlag.explained`, set by `valueFlag()` from the dataset), so all pages that
   show one get the link. Two flags joined into one lead to the list (`#dataset-flags`) when one dataset has both, and stay plain
   words when they come from two.
3. **Each entry says what the flag means for reading the value** (`flagMeaning()`), from what the catalog marks the code as,
   never from the code. It says how the site treats the value and never guesses what the source meant by its word. The
   details of a value say the same sentence.
4. A flag the catalog does not list has no explanation, so it is no link.

## Consequences

- `lx-value-flag` never goes inside another link or a button. Over a stretched link (the number tiles) it sits above it.
- The link is 24 px high (WCAG 2.5.8): 4 px of real room above and below the pill, which keeps its size. A line with a flag is
  that much taller; an area drawn over the neighbouring lines instead would cover their links.
- A new kind of flag in the catalog needs its sentence in `flag-meaning.ts`.
