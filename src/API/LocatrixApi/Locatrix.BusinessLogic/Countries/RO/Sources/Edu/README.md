# Edu: schools, exams and teachers

## What it is

The education ministry's school network (SIIIR), exam results reduced to totals (ADR-0020) and teachers per county.

## Sources

- `edu-exam-results` - Ministerul Educatiei via data.gov.ro - CC-BY-4.0; `edu-exam-results-ogl` - same - OGL-ROU-1.0.
- `edu-school-network`, `edu-teachers` - same publisher - CC-BY-4.0.

## Builds

`ro-school-network`, `ro-baccalaureate`, `ro-national-evaluation`, `ro-teachers-by-grade`; ratios
`ro-education-per-capita`, `ro-pupils-per-teacher-county`.

## Known source defects

- Exams: totals only; under 10 candidates withheld, plus secondary suppression (`privacy.withheld`).
- Files: XLSX, CSV (UTF-16 with `;`, tab, or comma with split decimal commas) and ODS.
- SIIIR gives the network of the exam's school year (nearest year as fallback). A school in no UAT goes to its county
  by the SIIIR prefix (an observed rule, re-checked each build).
- School network records (ADR-0083): one per counted unit, under each indicator that counts it: long name, the PJ an
  AR unit belongs to, status, ownership, locality, street and number; `Ref` = SIIIR code. Phones and e-mails not read.
- Baccalaureate sessions 1 and 2 are separate indicators, never added.
- Bac 2015 session 2 gives internal school numbers, linked to SIIIR through session 1 candidate codes and published
  only if one-to-one (not so far: `exam.school_code_map`).
- Teachers: ages sit below the header (2024-25), above it (2025-26) or as one total (2020-21); 2020-21 national total
  differs by 3 from the county sum (reported). County only.

## Adding to it

A new exam: an `ExamSpec` in `ExamResultsBuilder.Specs.cs`.
