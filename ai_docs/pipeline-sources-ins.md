# Pipeline sources (2): TEMPO, area, budgets, population

## What it is

Index of the defects of INS TEMPO matrices, UAT area and land fund, MDLPA local budgets and the population series. The
text lives in the module READMEs. Part 1: [pipeline-sources](pipeline-sources.md).

## Key files / paths

| Topic | Where |
|---|---|
| TEMPO locality and county matrices, justice rates, series breaks, pivot hangs | [Ins/Tempo](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ins/Tempo/README.md), defects in [DEFECTS.md](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ins/Tempo/DEFECTS.md) |
| Population by UAT (POP107D) and by age | same |
| `ro-uat-area` (ANCPI polygons, Laea3035) and the frozen land fund | [Ancpi](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ancpi/README.md) |
| MDLPA local budgets: layouts, units, renames, derived council values | [Mdlpa/LocalBudgets](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mdlpa/LocalBudgets/README.md) |

## Gotchas / conventions

- A population ratio divides by `ro-population-uat` (domicile) or Eurostat's resident series; see
  [Ckan](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Ckan/README.md) for the pairs.
- Spec files for TEMPO: [spec-kinds](spec-kinds.md) (`tempo-locality`, `tempo-county`).
- Before 1996 TEMPO county matrices give "Mun. Bucuresti -incl. SAI" (RO32), so nuts3 coverage is 40; ART103B ends 2017,
  ART103D continues it (separate indicators in `ro-performing-institutions-uat`).
- SCL109B (graduates, levels × forms) is read twice with `tempo-county` `fixed`: `ro-graduates-county` (forms = Total),
  `ro-graduates-form-county` (levels = Total); 1994 forms do not add up (Tempo README).
