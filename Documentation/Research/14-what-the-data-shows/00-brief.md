# Research brief (shared by every research agent)

You are one of several agents studying the real published data of Locatrix, a public-data location-intelligence site
for Romania (repo: /Users/danfrunza/Projects/Git/locatrix — READ ONLY for you; never edit, never run git, build.sh,
run.sh, the pipeline or tests). Your job: understand the nature of the data in your area and find correlations,
findings, explanations and "spicy" (surprising, uncomfortable, politically interesting) patterns — with evidence.

## What you have (scratch extract, built from `src/UI/public/data` on 2026-12-17)

Folder `/private/tmp/claude-501/s/948579416433/scratchpad/extract/` (read `lx.py` docstring first):
- `indicators.json`: 2,156 indicators with dataset, name, unit, category, sensitivity (civic|identity|justice|null),
  aggregation (`sum` = a count/total, `none` = a rate/share/mean), and per level the latest period with ≥ 30 places
  (nuts2 ≥ 8), n, list of periods.
- `matrix_<level>.tsv.gz`: place × indicator, latest such period (nuts3 = 42 counties incl. Bucharest RO321;
  lau = 3,181 municipalities/towns/communes (UATs); nuts2 = 8 regions).
- `long_<level>.tsv.gz`: every period (key, geo, period, value). lau is 157 MB gzipped: ALWAYS pass a key list to
  `lx.series`.
- `places.tsv` (id, level, name, parent), `existing_examples.tsv` (the 155 example views already on the site:
  do not repropose these pairs), `links_found.tsv` (pairs the build's link finder already lists, with partial ρ for
  size = population density and wealth = GDP per inhabitant (counties) / own revenue per inhabitant (UATs)).
- `lx.py`: stdlib helpers (pearson, spearman, partial_rho with controls, within-parent r, OLS residuals,
  `forbidden`). No numpy/pandas are installed; do not pip install anything. Python 3 stdlib or Node (`node`) only.
  Write scripts in `/private/tmp/claude-501/s/948579416433/scratchpad/research/<your-name>/`. For big pair scans,
  precompute ranks once per indicator and keep loops tight (or use Node). The machine has 8 GB RAM shared with
  other agents: load the lau matrix once per process, never more than one heavy script at a time.
- Original files if needed: `src/UI/public/data/catalog.json` (descriptions, sources, units),
  `datasets/<id>/observations.json`, module READMEs under `src/API/LocatrixApi/Locatrix.BusinessLogic/` (known
  defects per source), `ai_docs/` notes (index.md first).

## Hard rules (owner's; break none)

- Never pair justice-sensitivity indicators with civic or identity ones (`lx.forbidden`). Don't even compute them.
- Places, not people (ecological data). Never name a private person; nobody's age. MPs are the only named people.
- No invented numbers: every number you report must come from your own computation on this data, with n and period.
- Uncomfortable truths are welcome but stay ask-and-point in anything meant for the site: example texts ask a
  question and say what to look at, never state the result, never contain a coefficient.
- Treat seat-of-firm data as seat ≠ activity. Population by domicile includes emigrants. Turnout > 100 % exists in
  330 UAT rows (AEP's data). Flags: e estimate, b series break, p provisional.

## How to judge a correlation (do all of these before calling something a finding)

n; Pearson r AND Spearman ρ (big gap = outliers or non-linearity); partial ρ controlling size and wealth (does it
survive?); within-county sign agreement at lau (Simpson's paradox?); is it driven by Bucharest/Ilfov or one place
(drop the most influential and recompute); is it "true by definition" (shared numerator/denominator, same concept
from two sources); does it hold in an earlier period too (stability); is there a better explanatory variable
(age structure, urbanisation, distance, ethnicity of the region, mountain/plain) — test the explanation, don't just
guess it. Be wary of multiple testing: with thousands of pairs, |ρ| ≈ 0.3 at n = 42 appears by chance.

## Deliverable: `/private/tmp/claude-501/s/948579416433/scratchpad/research/<your-name>.md`

1. **Nature of the data** in your area: what the indicators really measure, coverage, distributions (skew, zeros,
   heavy tails, mostly-one-value), units/denominators, series breaks, suspicious values or source defects (give geo
   ids and values), redundant indicators (same thing measured twice).
2. **Findings** (10–25, best first). Each: one-line headline; indicator keys + periods + level; n, r, ρ,
   partial ρ (size, wealth), within-county agreement where lau, influential places (names OK, they are places),
   stability over time; the tested explanation(s) and what they did to ρ; a spice rating 0–3; your confidence.
3. **Proposed site examples** (8–20): JSON objects in the exact format of
   `src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Content/correlations.json` (id, theme from
   {hard-questions, economy, housing-environment, health, public-money, civic, people, two-sources, education,
   safety-justice}, title/question/lookFor en+ro, x/y (+ optional z for a 3D view) with ref + period, level,
   caveats en+ro). n ≥ 20 UATs or 30 counties at the given periods (verify!). Pointed titles are fine ("Does money
   follow the mayor's party?"), no stated result, no coefficient. Romanian: "loc" for place, "localitate" for town,
   "județ" for county, correct diacritics (ș ț ă â î).
4. **What a general "what does the data show" mechanism needed** to get the true story in your area: the checks,
   transformations (log, per capita, change over time, lag), controls and warnings that changed your conclusions,
   with the concrete case for each. This feeds the design of a new analysis feature.
5. **Data problems** worth reporting (source defects, outliers that are errors), with geo ids and values.

Keep the report under ~600 lines. End your final message with a 10-line summary of your best findings.
