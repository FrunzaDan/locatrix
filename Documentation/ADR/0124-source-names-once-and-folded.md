# ADR 0124: A block names its sources once, and many sources fold into their count

- Status: accepted (owner asked for it, 2026-12-23); choices marked assumed
- Builds on: ADR-0018 and ADR-0025 (licences and credits), ADR-0048 (full bars)

## Context

Every value shows where it comes from. But a category's head printed 16 source names in a row, the short line's "+3" could not be
opened, and some blocks named the same sources two or three times: the source line, the licence credit and one credit per bar.

## Decision

1. **`lx-source-chip` names one or two sources; three or more are a button, "Sources (16)"**, that opens the names in place
   (two is assumed). The short line keeps its first name, and its "+3" is the same kind of button.
2. **The licence credit is never folded** (`lx-source-attribution`): the licences ask for it to be shown.
3. **Where the credit stands, no source line repeats it.** The credit itself then opens the source on About (`linked`). So it is on a
   map feature's card, a vehicle's card, "Points nearby", a place's card in God's Eye and Compare over time.
4. **Full bars carry no credit of their own.** Their dataset's block or their page has it, once for all its bars.
5. **Paper cannot be opened**: print has every name.

## Consequences

- A test or script that looks for `a.source` opens `button.more` first.
- The names stay open while the sources are the same and fold when they change.
- A county's value on a locality's row keeps its own credit: it is another place's value.
