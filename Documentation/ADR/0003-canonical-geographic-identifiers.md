# ADR-0003: Canonical geographic identifiers

**Status:** Accepted (2026-12-02). Ids prefixed `<cc>-` by contract v4 (ADR-0063).

## Decision
- Country-prefixed public codes: the NUTS code for NUTS levels (`RO121`), `<CC>_<national code>` for LAU (`RO_1017`),
  the ISO code for countries, plus a crosswalk of other codes per entity. Reference data comes from the national
  register (SIRUTA for RO), versioned by edition.
- Matching order: exact code → crosswalk → normalised name within parent → alias table → unmatched (reported).
- A UAT id is built from its SIRUTA code, never copied from SIRUTA's `LAU` column. Ids published before are kept on
  the entity as `formerIds`; the app maps them to the current id in links. Data files never use former ids. A future
  id change (merge, split) must add the old id to `formerIds`.
