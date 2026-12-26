# Edu: schools, exams and teachers

## What it is

The education ministry's school network (SIIIR), exam results reduced to totals (ADR-0020) and teachers per county.

## Sources

- `edu-exam-results` - Ministerul Educatiei via data.gov.ro - CC-BY-4.0; `edu-exam-results-ogl` - same - OGL-ROU-1.0.
- `edu-school-network`, `edu-teachers` - same publisher - CC-BY-4.0.
- `edu-classes` - same publisher, one package per school year since 2015-2016 - CC-BY-4.0.
- `gisco-education` (Eurostat reuse policy, in `Sources/Gisco`), `edu-school-positions` (the ministry, 2017, OGL-ROU-1.0): positions.

## Builds

`ro-school-network`, `ro-school-classes-uat` (`SchoolClassesBuilder`), `ro-baccalaureate`, `ro-national-evaluation`, `ro-teachers-by-grade`; ratios
`ro-education-per-capita`, `ro-pupils-per-teacher-county`. Layers `ro-edu-kindergartens`, `ro-edu-schools`,
`ro-edu-schools-high` (`SchoolSitesOverlayBuilder`, ADR-0107): the network's units at the positions `SchoolPositions` accepts.

## Known source defects

- Exams: totals only; under 10 candidates withheld, plus secondary suppression (`privacy.withheld`).
- Files: XLSX, CSV (UTF-16 with `;`, tab, or comma with split decimal commas) and ODS.
- SIIIR gives the network of the exam's school year (nearest year as fallback). A school in no UAT goes to its county
  by the SIIIR prefix (an observed rule, re-checked each build).
- School network records (ADR-0083): one per counted unit; `Ref` = SIIIR code. Phones and e-mails not read.
- Bac 2015 session 2 gives internal school numbers, linked to SIIIR through session 1 candidate codes and published
  only if one-to-one (not so far: `exam.school_code_map`).
- Class lists: a class of several grades is split over rows as fractions (add, never count). 2025-2026 has 213 exact repeats and
  counts "distinct pupils" (3 % over INS: series break); package names carry wrong years, titles are right. The blank-level rows are
  the file's own total; in 2016-2017 it is 70 classes under its rows. "Simultan" classes are 0 before 2017-2018. Caraș-Severin
  has rows without a municipality until 2017-2018 (read from the locality). `Suplimentar` rows are left out.
- Positions: both files are geocoded addresses. Some lie in another county, some put a whole town on one point; the
  ministry's file spreads the units of one address by small steps of longitude. Eurostat's codes lack the leading zero.
- Teachers: ages sit below the header (2024-25), above it (2025-26) or as one total (2020-21); 2020-21 national total
  differs by 3 from the county sum (reported). County only.

## Disk cache (`ExamReduction`, ADR-0071)

- One entry per exam file and per school network file under `data/raw/_computed` (`ro-baccalaureate-*`,
  `ro-national-evaluation-*`, `ro-school-network-codes-*`), so a new year's file is the only one read.
- Exam entries hold counts and grade sums per school, never a candidate's row or code. Small schools are in them with
  their true counts: the minimum of 10 and secondary suppression are applied after the cache, in every build. The
  folder is git-ignored and stays on this machine, beside the source files; never publish or share it.
- Issues found while reading are stored and reported again. Anything that may change an entry: bump
  `ExamReduction.AnalysisVersion` and pin the new hash in `ExamReductionTests`.

## Adding to it

A new exam: an `ExamSpec` in `ExamResultsBuilder.Specs.cs`; its parser in `ExamFileParser.cs` (hashed into the cache
key, the specs file is not).
