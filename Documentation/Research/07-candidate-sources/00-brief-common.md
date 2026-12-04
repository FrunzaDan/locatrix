# Research brief (common) — Locatrix candidate sources, 2026-12-04

Locatrix is a static location-intelligence site on Romanian public data. A .NET pipeline downloads cited sources at
build time and publishes values per place (country, 8 development regions, 42 counties, 3,181 UATs/municipalities,
ids by SIRUTA) and overlays (points/areas), each with its licence and attribution. No backend yet; live data is not
shown today. Read first: `/Users/danfrunza/Projects/Git/locatrix/Documentation/Research/07-candidate-sources-owner-2026-12-04.md`
(the owner's list, the link check and the first pass), and `Documentation/Research/01-data-sources.md` (sources already
used) in the same repo. The repo is READ-ONLY for you.

## Rules
- Web research only (WebSearch / WebFetch / curl). Never submit forms, never create accounts, never email or contact a
  publisher, never use an API key. Polite: a few requests per site. Small sample downloads (≤ 20 MB) into your own
  folder `(session scratchpad, not kept)/<area>/` are fine to read headers/columns; delete
  anything over 20 MB.
- Verify, don't assume: for every claim give the URL you saw it on and the date (2026-12-04). Quote licence/terms text
  verbatim (short quote) with its URL. If you could not verify something, say "not verified" — never guess.
- Romanian data is fragmented and sites move: for each source say whether the link works, where it redirects, whether
  the data is downloadable (format, size, years, geographic level, ids: SIRUTA? CUI? coordinates?), how often it is
  updated, and whether a primary publisher (ministry/agency) publishes the same data (prefer primary).
- Classify each source in the note's groups: A values per place, B points/areas, C live feed summarised per place/year,
  D live only, E not data.

## Output
Write ONE markdown file `(session scratchpad, not kept)/<area>.md` (≤ ~200 lines): a table
per source (link status, publisher, data, format/access, level and ids, years, update cadence, licence with quote+URL,
group, verdict: "use", "maybe", "no" with one reason), then "Recommendations" (top 3 for Locatrix, with the first
concrete step) and "Not verified". Your final message: the file path and a 10-line summary.
