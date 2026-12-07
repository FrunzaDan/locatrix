# Pipeline sources (3): county series, health, exams

## What it is

Index of the defects of county series from data.gov.ro (vehicles, hospitals, doctors), health lists and exam results. The
text lives in the module READMEs. Part 1: [pipeline-sources](pipeline-sources.md).

## Key files / paths

| Topic | Where |
|---|---|
| County-series helper: licence per package, county match, national total, ratio pairs | [Sources/Ckan](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Ckan/README.md) |
| Vehicles (DRPCIV) | [Drpciv](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Drpciv/README.md) |
| Hospitals, health units (MS, INSP; yearbook signs) | [Ms](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ms/README.md) |
| Doctors per CAS, contracted providers, income tables | [Cnas](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Cnas/README.md) |
| Minimum guaranteed income (ANPIS VMG: delimiters, encodings, columns by month, wrong and repeated files) | [Anpis](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anpis/README.md) |
| Hospital accreditation | [Anmcs](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anmcs/README.md) |
| Exam results (withholding), school network, teachers | [Edu](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Edu/README.md) |
