# Web: the "Similar places" tab of a place (ADR-0147)

Read when: you change the tab `similar` of a municipality's page or its way in from Compare.
Last verified: 2026-12-31, 6e21b3c9 and the uncommitted work

## What it is

The 20 places most like one by five traits, and where the place stands among them on nine measures ("higher than 14 of 20"). No score,
no better or worse, no colour that judges. Build side: [peers](../pipeline/peers.md). Under it: places that started alike
([twins](../pipeline/twins.md)).

## Key files

- `shared/analytics/peers.ts` (positions, nearest, standing), `shared/analytics/peers-level.ts`, `features/place/similar/` (`similar.ts`: words and strips),
  `features/compare/start/compare-similar.component.ts` (way in), words in the view `similar-places`.
- `e2e/place-similar.spec.ts`; `peers.spec.ts` reads the same fixture as the .NET test.

## How it works

- Only at the level `injectPeersLevel()` gives: the finest one every published trait has, the build's own rule. The file loads when the tab opens.
- Position on a trait: percentile rank, or with `op: "log"` 50 + 28.87 × the logarithm's standard score (plain ranks put București beside a
  town of 8,600). Euclidean distance, ties by id.
- `?tab=similar&alike=<trait,trait>`: the traits kept, two at least; none named: all five.
- "Few places are like this one" when the 20th is farther than 35 × √(traits / 5): 93 places with all five.
- A check (`registered-away`) speaks from the view's `number` up. Fewer than 10 of the 20 with a value: said, not compared.

## Gotchas

- The file has neither `op` nor the check's limit: both come from the view, so data and view must be of the same build.
- `twinsTab()` sends old links to the twins section here, on a county to Around, which has no similar places.
- Leaving one trait out changes about half of the 20; the note says so.
