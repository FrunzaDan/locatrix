# Pipeline sources (3): county series, health, exams

## What it is

Source defects and rules for the county series from data.gov.ro (vehicles, hospitals, doctors), health lists and exam results. Part 1: [pipeline-sources](pipeline-sources.md).

## Gotchas

- County series from data.gov.ro (`Datasets/CountySeries` helper: licence check per package, county match, national-total
  check): DRPCIV vehicles (OGL-ROU-1.0, `drpciv-vehicles`; 22 MB CSVs per year, make/model rows only added up), Ministry of
  Health hospitals (.xls; 2020–2022 from INSP's `unitati-cu-paturi` workbook, three year blocks, `YearBlocks`), CNAS doctors per CAS (quarterly .xlsx; the AOPSNAJ house is national only, `geo.not_a_county`).
  Ratios come in pairs: per resident (Eurostat `ro-population-nuts3`, 1 January of the same year) and per inhabitant by
  domicile (INS `ro-population-uat`; a 31 December stock takes 1 January of the next year), so 2026 gets values. Gotchas:
  DRPCIV 2012–2014 CSVs are dated from the resource description (year must match the name); the age workbooks title some
  sheets with a county number or code ("40", "BH"); old MS/yearbook files use OGL-ROU-1.0 (`ms-hospitals-ogl`); yearbook
  signs per INS's legend (`HealthUnitsHistoryBuilder.Signs`: "-" not applicable, "..." not available) are no value, never 0,
  reported per sign; family doctors per 10,000 (`ro-cnas-family-doctors-per-10k`): no direction (no cited norm); CNAS income tables publish a county mean only if every class/specialty is
  consistent (min ≤ mean ≤ max), and a table repeating the previous quarter in every row is dropped.
- Health lists (wave 9, county only): `AnmcsAccreditationBuilder` (`ro-anmcs-hospital-accreditation`; ANMCS packages found by
  organisation search, licence per package: CC BY → `anmcs-accreditation`, uk-ogl 2018 → `-ogl`; two .xlsx layouts, 2018–2022
  "ciclul II" status incl. in process, 2023–2025 categories only; category = Roman numeral checked against its words; a county
  with none = 0) and `CnasContractedProvidersBuilder` (`ro-cnas-contracted-providers`, lists dated 31.03 only, type from the
  resource name, county from the `CAS-XX` code checked against the house name, providers = distinct fiscal codes per house;
  names never read). No UAT level: addresses are free text. Ratios: `ro-anmcs-accredited-share`, `ro-cnas-contracted-providers-per-100k`.
- Exam results (`ExamResultsBuilder`, ADR-0020): per-candidate records → totals only; < 10 candidates withheld plus
  secondary suppression (`privacy.withheld`). Licence per package (CC BY → `edu-exam-results`, uk-ogl →
  `edu-exam-results-ogl`). Files: XLSX/CSV(UTF-16, `;`, tab, comma with split decimal commas)/ODS via `ExamTables.Read`.
  SIIIR → network of the exam's school year (2013–2020 exports too; nearest year as fallback); a school in no UAT →
  county by SIIIR prefix (observed rule, re-checked each build). Bac sessions 1/2 = separate indicators, never added.
  Bac 2015 s2 gives internal school numbers: `ExamSchoolCodeMap` links them to SIIIR via session 1 candidate codes;
  published only if one-to-one (not so far: `exam.school_code_map`).
- Teachers per county (`TeachersByGradeBuilder`): ISO county letters ("B" = Bucharest) via `CnasContractedProvidersBuilder.Houses`;
  the ages sit below the header (2024-25), above it (2025-26) or as one total (2020-21); the national total differs by 3
  from the county sum in 2020-21 (reported). County only: no school or UAT level.
