# Edu: schools, exams and teachers

## What it is

The education ministry's school network (SIIIR), exam results and teachers. `SchoolNetworkBuilder` and
`SchoolDirectory` read the network; `ExamResultsBuilder` (with `ExamFileParser`, `ExamTables`, `ExamAggregation`)
reduces per-candidate records to totals (ADR-0020); `TeachersByGradeBuilder` reads teachers per county.

## Sources

- `edu-exam-results` - Ministerul Educatiei via data.gov.ro - CC-BY-4.0; `edu-exam-results-ogl` - same - OGL-ROU-1.0.
- `edu-school-network`, `edu-teachers` - same publisher - CC-BY-4.0.

## Builds

`ro-school-network`, `ro-baccalaureate`, `ro-national-evaluation`, `ro-teachers-by-grade`. Ratios in `Products/Ratios`
(`ro-education-per-capita`, `ro-pupils-per-teacher-county`).

## Known source defects

- Exams: only totals; fewer than 10 candidates are withheld plus secondary suppression (`privacy.withheld`).
- Files: XLSX, CSV (UTF-16 with `;`, tab, or comma with split decimal commas) and ODS, read by `ExamTables.Read`.
- SIIIR gives the network of the exam's school year (2013-2020 exports too; the nearest year as fallback). A school in
  no UAT goes to its county by the SIIIR prefix (an observed rule, re-checked each build).
- Baccalaureate sessions 1 and 2 are separate indicators, never added.
- Bac 2015 session 2 gives internal school numbers; `ExamSchoolCodeMap` links them to SIIIR through session 1
  candidate codes and is published only if one-to-one (not so far: `exam.school_code_map`).
- Teachers: ISO county letters via `CnasContractedProvidersBuilder.Houses`; the ages sit below the header (2024-25),
  above it (2025-26) or as one total (2020-21); the national total differs by 3 from the county sum in 2020-21
  (reported). County only: no school or UAT level.

## Adding to it

A new exam: an `ExamSpec` in `ExamResultsBuilder.Specs.cs`; packages are found by `ExamResultsBuilder.Discovery.cs`.
