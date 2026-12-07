# Pipeline sources (5): public money

## What it is

Index of the money datasets (category `public-money`, ADR-0046): each indicator says which amount it is (`moneyBasis`:
allocated, contracted, paid, executed), and places are matched by name through `UatNameMatcher`. The text lives in the
module READMEs. Part 1: [pipeline-sources](pipeline-sources.md).

## Key files / paths

| Topic | Where |
|---|---|
| EU projects (MIPE), POIM county view | [Mipe](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mipe/README.md) |
| Saligny, PNDL, PNRR programmes and chargers | [Mdlpa](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mdlpa/README.md) |
| SEAP procurement contracts | [Seap](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Seap/README.md) |
| Local budgets 1999–2024 (CKAN packages; 2015–2023 from the dpfbl.mdrap.ro page, licence not stated) | [Mdlpa/LocalBudgets](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mdlpa/LocalBudgets/README.md) |
| Name matching (ADR-0046) | [Geography](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Geography/README.md) |

## Gotchas / conventions

- Allocations and payments are never added together.
