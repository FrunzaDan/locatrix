# ADR-0047: Category hierarchy, new categories and aliases

**Status:** Proposed (2026-12-04, wave 15; new categories accepted by the owner 2026-12-04, roadmap O16). Amends
ADR-0029. Research 07 ADR 7 (note removed 2026-12-11; in git history).

## Context
- Eleven flat categories held 155 datasets; `economy` held local budgets, `environment` hazards and weather. With ~16
  categories and ~180 datasets a second level is needed. Links carry `?category=<id>`, so moves must not break them.
- Rejected: tags as filter chips (free text, not translated); keeping the eleven.

## Decision
- **`CategoryInfo.Parent`** (optional, one level only) and **`CategoryInfo.Aliases`** (old ids whose links open this
  category). Names stay country content (`RomaniaCatalogContent.Categories`).
- **New ids:** `public-money`, `climate`, `hazards`, `land`, `heritage`, `society`, `civic`, `safety`. A category with
  no dataset and no overlay is not published. `administration`, once empty, became an alias of `land`.
- **Web:** `?category=<alias>` opens the new category silently (as old place ids, ADR-0023); the dataset list filters
  a parent with its children; Explore, the dashboard and the place page group by top-level category.

## Consequences
- Old links keep working; the dashboard keeps one tile per top-level category, counting children's datasets.
- A dataset's `category` is still one id; the spec schema's enum and the loader follow one constants list.
