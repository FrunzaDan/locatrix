# Peers: places like yours, build side (ADR-0147)

Read when: you change the `peers` step or the view `similar-places`.
Last verified: 2026-12-31, 6e21b3c9 (working tree)

## What it is

Pipeline step `peers` (Links phase): per country with the written view `similar-places`, the values of its traits,
measures and checks over one list of places, in `peers/<CC>/<level>.json` (RO: `lau`). The browser finds the 20 nearest
places, so a reader can leave a trait out. Ask and point: no score, no verdict.

## Key files / paths

- `Products/Peers/`: `PeersStep`, `PeersView` (reads the view, refusals), `PeerPeriods` (latest period, means).
  Contract `Locatrix.Domain/Build/Peers.cs`. View: `Countries/<CC>/Content/views/similar-places.json`.
- `Locatrix.Tests/Fixtures/analytics/peers-fixture.json`: 12 places, positions, nearest 3; the web test has a copy.

## How it works

- Figures, one ref each: group `trait` (`op: "log"`: the browser compares the logarithm, not the rank), `measure`
  (`number`: mean of that many last years, 2–10), `check` (`number`: the limit from which the page warns). The artifact
  has no `op` and no limit: the web reads them from the view. A figure that does not fit: `peers.invalid`.
- Level: the finest one (most places) every published trait dataset has.
- Period: the latest with values for at least half of the places. Coverage gaps and small groups (ADR-0103) are left out
  of the values; small groups still count towards the half. A mean whose figure names a second ref, the number of people
  (exam marks: candidates present), takes small years in when its years have 20 people together.
- Mean: calendar years up to that period, only from the last break on (its year included), two years at least; a place
  needs a value in every one (years differ in level). Jobs: two years, since Vâlcea's split changed in 2023. Pupils per class: a break in
  2025-2026, so the last year alone. Otherwise the measure is left out (`peers.missing`).
- Refused (`peers.refused`): sensitive, modelled, categorical (`TwinBasisRules`), a measure that is a trait, a log trait
  with over 5 values of 0 or less. Not published or unreadable: `peers.missing`. All warnings; the file has the rest.
- Fewer than 2 traits or 21 places: a file with empty lists and `peers.level-skipped`. An unreadable view is an error
  and the file published before stays.
- A dependent of the view's datasets only. Written only when content changes.
