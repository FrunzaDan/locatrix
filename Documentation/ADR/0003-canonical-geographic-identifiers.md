# ADR-0003: Canonical geographic identifiers

**Status:** Accepted (2026-12-02)

## Context
Sources identify places differently: Eurostat uses NUTS codes, TEMPO embeds SIRUTA codes in labels, ANOFM
uses county names (with defects), HDX uses OCHA p-codes. The platform must expand to other countries.

## Options
1. SIRUTA everywhere. Romania-only. Rejected.
2. Internal surrogate integers. Opaque, needs a lookup on every exchange. Rejected.
3. **Country-prefixed public codes**: NUTS code for NUTS levels (`RO121`), `<CC>_<national code>` for LAU
   (`RO_1017`, the same format SIRUTA's LAU column and Eurostat use), ISO code for countries, plus a crosswalk
   of other codes per entity.

## Decision
Option 3. Geography reference data (entities, hierarchy, crosswalk) comes from the national register
(SIRUTA for RO) and is versioned by edition. Matching order: exact code → crosswalk → normalized name
within parent → alias table → unmatched (reported).

## Consequences
+ Works for any EU country (NUTS/LAU exist EU-wide). Human-readable ids.
+ Eurostat data joins without mapping.
− NUTS revisions change codes (rare for RO). Entities need edition validity in Milestone 2.
− Locality level (below LAU) needs a separate convention (`RO_L_<siruta>`), deferred.

## Amendment (2026-12-03, ADR-0023)
A UAT's id is built from its SIRUTA code, not copied from SIRUTA's `LAU` column (malformed for three UATs in
2026-S1). Ids a place was published under before stay on the entity as `formerIds`, so links naming them still open it.
