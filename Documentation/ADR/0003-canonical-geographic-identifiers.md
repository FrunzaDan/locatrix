# ADR-0003: Canonical geographic identifiers

**Status:** Accepted (2026-12-02)

## Context
Sources identify places differently: Eurostat by NUTS code, TEMPO by SIRUTA codes in labels, ANOFM by county names
(with defects), HDX by OCHA p-codes. The platform must extend to other countries. SIRUTA everywhere (Romania-only)
and surrogate integers (opaque) were rejected.

## Decision
Country-prefixed public codes: the NUTS code for NUTS levels (`RO121`), `<CC>_<national code>` for LAU (`RO_1017`,
the format of SIRUTA's LAU column and Eurostat), the ISO code for countries, plus a crosswalk of other codes per
entity. Reference data comes from the national register (SIRUTA for RO), versioned by edition. Matching order:
exact code → crosswalk → normalised name within parent → alias table → unmatched (reported).

## Consequences
+ Works for any EU country; human-readable ids; Eurostat data joins without mapping.
− NUTS revisions change codes; entities need edition validity in Milestone 2. Localities below LAU need their own
  convention (deferred). Ids later prefixed `<cc>-` by contract v4 (ADR-0063).

## Amendments
- 2026-12-03 (ADR-0023): a UAT id is built from its SIRUTA code, not copied from the `LAU` column (malformed for
  three UATs in 2026-S1); earlier ids stay on the entity as `formerIds`.
