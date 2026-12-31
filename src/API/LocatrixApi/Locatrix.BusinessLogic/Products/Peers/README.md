# Products/Peers: places like yours

`PeersStep` (ADR-0147, `--only peers`): the values of the traits, measures and checks of a country's written view
`similar-places`, over the places of the finest level every trait has. Writes `peers/<CC>/<level>.json`; the web app finds
the nearest places. No source of its own. Rules: `ai_docs/pipeline/peers.md`.

## Known source defects

- RO lau: places with fewer than 20 candidates in one year have a mean of exam marks only when two or three years have 20
  together (ADR-0103); the source's values under 10 candidates are withheld.
- RO lau: pupils are counted in another way from 2025-2026, so pupils per class are the last school year's, no mean.
