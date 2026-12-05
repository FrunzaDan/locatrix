# ADR-0047: Category hierarchy, new categories and aliases

**Status:** Proposed (2026-12-04, wave 15 (`Documentation/Roadmap/history.md`); the new categories were accepted by the
owner on 2026-12-04, roadmap O16). Amends ADR-0029 (category names come from the catalog). Research 07 ADR 7
(`app-design.md` §1).

## Context
- Eleven flat categories hold 155 datasets; `economy` holds 17 local-budget datasets, `environment` holds hazards and
  weather, `administration` holds land, `tourism` holds heritage. Waves 14–15 add public money, climate projections,
  land, elections, census identity and justice.
- Explore's indicator select, the dataset list and the dashboard tiles list categories flat. With ~16 categories and
  ~180 datasets, a second level is needed.
- Links carry `?category=<id>`; moving datasets changes what an old link shows.

## Options
1. **Optional `parent` on a category, and `aliases`** (old ids that now open this category). Tags stay free text.
2. Flat categories with tags as filter chips. Tags are free text and not translated per category.
3. Keep the eleven. Public money and civic data would hide inside `economy` and `demographics`.

## Decision
Option 1:
- **`CategoryInfo.Parent`** (optional; one level only: a parent has no parent) and **`CategoryInfo.Aliases`**
  (optional; ids no longer used whose links open this category). Names stay country content
  (`RomaniaCatalogContent.Categories`) and are translated as today.
- **New ids** (in `Domain.Catalog.Categories`): `public-money`, `climate`, `hazards`, `land`, `heritage`, `society`,
  `civic`, `safety`. A category with no dataset and no overlay is not published.
- **Moves** (wave 15, agent G): local budgets and PNRR chargers → `public-money`; weather stations and RO-ADAPT →
  `climate`; floods, earthquakes, fire detections → `hazards`; UAT area, land fund, cadastre, APIA → `land`;
  monuments, museums, places of worship, library readers, museum visitors → `heritage`; pensions, census identity →
  `society`; elections → `civic`; IGSU interventions, road accidents, crime and justice → `safety`.
  `administration`, once empty, is dropped and becomes an alias of `land`. Which existing categories become parents
  is decided by agent G from the counts (for example `environment` over `climate` and `hazards`), within one level.
- **Web:** `?category=<alias>` opens the new category (silently, as old place ids do, ADR-0023); the dataset list
  filters a parent with its children; Explore's indicator select and the dashboard group by top-level category; the
  place page groups sections by top-level category (ADR-0048 place-page sections).

## Consequences
- Old links keep working; the dashboard keeps one tile per top-level category.
- A dataset's `category` is still one id; a parent's tile counts its children's datasets.
- The spec schema's category enum and the loader's known list follow the constants (one list).
