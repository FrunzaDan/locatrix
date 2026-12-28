# Evidence ladder: how sure is a pattern? (ADR-0091)

Read when: you change how sure a pattern is said to be.
Last verified: 2026-12-28, 2b2a11c8 and the uncommitted work

## What it is

A pattern between two indicators across places gets the same computed checks everywhere (the 2D tab under "Reading
this chart", the Relations tab) and a grade from fixed rules: a chip and one line saying which rule fired. It never
says what the pattern means about people or what causes it.

## How it works

- `shared/analytics/evidence.ts`: the types and `weighEvidence(input, options?)`. Parts: `evidence-rules.ts` (every
  threshold with the measurement behind it, the control verdict, `GRADE_RULES`), `evidence-checks.ts`,
  `evidence-stats.ts` (ranks on typed arrays), `evidence-relations.ts` (`evidenceContext`: the inputs from a level's
  `relations/<CC>/<level>.context.json`, and for the earlier check one file per side, `earlierFilesOf`; [relations](../pipeline/relations.md)). Each check: pass, warn, fail, info or n/a, with named values.
- Checks: strength (ρ, 95 % Fisher interval), chance (only after a scan: p × pairs tested ≥ 1 warns), linear (|r − ρ|
  ≥ 0.2), one place (exact ρ without the 20 most influential candidates; shift ≥ 0.1 warns, losing the sign or the
  interval fails), each control (partial ρ on ranks; the links' verdict from |ρ| 0.3, half of |ρ| below; "almost vanishes" only under 0.3 and under half of ρ, ADR-0128; "gets
  stronger" when |partial| ≥ |ρ| + 0.1), within parents (ρ inside each parent with ≥ 8 places, k of m; η² of each
  side's ranks between parents), shared population (both per inhabitant: 200 shuffles of one numerator, populations
  kept, fixed seed; seen ρ inside the central 90 % fails), definition (same family or shared input fails, same dataset warns),
  register (places with domicile ÷ census ≥ 1.5, 17 of 3,181 municipalities; shift ≥ 0.1 warns), earlier period
  (flipped fails, |ρ| moved ≥ 0.3 warns), coverage (< 50 % of the level, or the missing places half as big, warns),
  zeros (one value on > 50 % warns).
- A computed axis passes its indicators (`madeOf`): against one of them it is true by definition; divided by a population it takes the
  shared-population check.
- Grade, first rule that applies: too few (< 10 places or no variation) → definition (by definition, or inside the
  shared-population null) → same dataset → fragile (interval includes 0, chance) → explained (a control flips or vanishes it) →
  fragile (one place, flips within most parents, other sign earlier) → partly (a control weakens it, some parents,
  one place or register moves it ≥ 0.1, half its strength from the shared population, mostly one value, no control
  tested, or the earlier values exist but did not load) → robust.
- Sensitive pairs: no place id in any value (the one-place row says "the place that moves it most").
- `lx-evidence-ladder` (`shared/ui/evidence-ladder/`): grade chip + rule line, one row per check made (icon, label,
  status in words, what it measured), the checks not made folded under "Not tested (k)"; `compact`: the chip only,
  focusable, with every check in its title and a visually hidden text. Neutral tones only (a grade is not better or
  worse). Texts: area `evidence` (`evidence-texts.ts`).
- 2D tab (`CorrelationReading.evidence`): values as published (r as plotted on log axes), the level's relations context
  file, never the whole one (none published: controls, shared population, register and earlier are n/a, parents from the
  geography, and a line says so; not loaded, or an earlier file missing or of another build: a line says the checks
  could not be made); not for two sources of one thing, a categorical axis or the 3D tab.

## Gotchas

- Speed at 3,181 places: about 6 ms without the shuffles, about 45 ms with 200;
  a scan passes `{ skip: ['denominator'] }`.
- The thresholds of the control verdict repeat `links.ts` (shared/ may not import a feature);
  `correlation-evidence.spec.ts` keeps them equal.
- Which controls apply is decided once, by `isMeasuredByControl`, for the 2D tab and the Relations tab: two rules gave
  one pair two grades.
- `within` uses Spearman inside each parent, not Pearson as the paradox chip does.
