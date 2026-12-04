# Research: education-health (checked 2026-12-04)

Method: CKAN API (`https://data.gov.ro/api/3/action/package_show?id=...`), curl of the pages, the school XLSX and the
teachers XLSX downloaded to `(session scratchpad, not kept)/education-health/` (3.0 MB and 83 KB).

## Sources

| Source | Link status | Publisher | Data | Format / access | Level, ids | Years, cadence | Licence | Group | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| plusedu.ro | 200, no redirect (https://www.plusedu.ro/) | One person (Tiberiu Mușat, student/researcher), not the ministry | School/lycee pages (`/i/<slug>`), map (`/harta`), EN tests, admission calculator | Next.js site; no download link found on the home page (not verified for sub-pages) | Per school; no ids visible in the HTML I read | 2026 footer; update cadence not stated | Home page, verbatim: "Toate datele de pe acest site au fost sintetizate folosind datele oficiale publicate de Ministerul Educației Naționale pe data.gov.ro, bacalaureat.edu.ro, admitere.edu.ro și evaluare.edu.ro. Dacă decideți să folosiți sau republicați statistici preluate de pe acest site, vă rugăm să menționați sursa cu link." (https://www.plusedu.ro/). No formal licence. | E (derived view) | no: a re-presentation of the ministry files Locatrix already reads; use the primary files |
| `retea-scolara-2025-2026` (data.gov.ro) | Package OK via API. XLSX at `https://data.gov.ro/dataset/69392a50-5750-4a54-90c1-d461de44da6d/resource/280d52b6-4c5e-489d-9b48-3dd8961f56e0/download/101_claudia.teodorescu_2025-10-08-14_26_03.055.xlsx` | Ministerul Educației (org `ministerul-educatiei`) | One row per school unit, 18,022 rows ("Generat la data: 08/10/2025 14:26") | XLSX, 3,022,486 bytes, one sheet | SIRUTA yes (unit and its legal-entity parent), SIIIR code yes (no duplicates), SIRUES, CUI for 7,067 PJ rows only; **no coordinates** | School year 2025-2026 (snapshot 2025-10-08; package modified 2026-02-26); yearly packages `retea-scolara-<year>` | API field `license_id`: "CC-BY-4.0", title "Creative Commons Attribution 4.0" (https://data.gov.ro/api/3/action/package_show?id=retea-scolara-2025-2026) | A (and B only after geocoding) | use for presence/closure check and counts; not a coordinate source |
| `cadre_didactice_24-25` (data.gov.ro) | OK (API) | Ministerul Educației | Number of teachers per teaching grade and age (18-90), by county; 220 rows | XLSX 82,570 bytes, one sheet | County code only (AB, B, ...), no SIRUTA, no school | 2024-2025; package modified 2026-11-18 | "CC-BY-4.0" (https://data.gov.ro/api/3/action/package_show?id=cadre_didactice_24-25) | A (county) | maybe: county teachers per grade/age; not per UAT or school |
| bacalaureat.edu.ro / admitere.edu.ro / evaluare.edu.ro | All 200; each home page is a meta-refresh to `http://static.<site>.edu.ro/2026/` (http only) | Ministerul Educației (SEI) | Result lookup pages per candidate, subjects, tests, "Calculator"; links to `bacalaureat/index.html`, `evaluarenationala/index.html` etc. | HTML pages; no bulk download link seen on the Bac 2026 page (links are subject papers) | n/a | yearly | not stated on the pages I read (not verified) | D/E | no: the downloadable per-candidate results are already on data.gov.ro (`rezultate_bacalaureat_*`, `rezultate_evaluare_*`, in use, see 01-data-sources.md); per-school figures are derived from them |
| ms.ro "Unități sanitare" (https://ms.ro/ro/unitati-sanitare/) | 200, no redirect | Ministerul Sănătății | Interactive map and list ("Hartă interactivă cu unitațiile sanitare din România", county selector). The list page links ~300 unit pages (`/ro/unitati-sanitare/<slug>/`), grouped by county | HTML only (400 KB); no download button, no CSV seen. Unit page: name, address (e.g. "ȘOS. VIILOR, NR. 90, SECTOR 5, BUCUREȘTI"), type ("Institut Național"), mission text, a Google Maps link `maps.google.com/?q=44.40651878417325,26.09048117285728` (**coordinates in the link**), map credit "OpenStreetMap" | Per unit; no SIRUTA, no CUI seen; county by grouping | No date shown; cadence unknown | No licence text found on the pages I read (footer only "drepturile rezervate" fragment, context not verified); robots.txt disallows only `/search/` | B (points, if scraped) | maybe: the only official point list, but it is a scrape of ~300 pages with no stated licence, and beds/status are not on the page; ask for permission would be needed (not allowed for me) |
| `spitale-unitati-paturi` | OK (API) | ms | Hospitals (units) and beds per county at 31.XII.2024 | XLS 48,128 bytes (`.../spitale-uniti-paturi-la-31.xii.2024.xls`); modified 2025-09-30 | County names, abbreviated | 2024 (older years are other packages) | "CC-BY-4.0" (API, https://data.gov.ro/api/3/action/package_show?id=spitale-unitati-paturi) | A (county) | use: already built (01-data-sources.md §3.7) |
| `paturi-in-spitale` | OK (API) | ms | Beds in hospitals of Ministry of Health, Romanian Academy ("Elias") and local administration, at 31.XII.2024 | XLS 149,504 bytes; modified 2025-09-15 | County level by title; columns not opened (not verified) | 2024 | "CC-BY-4.0" | A (county) | maybe: per-specialty beds by county; already listed as read in §3.7 |
| `paturi-clinice-in-spitale` | OK (API) | ms | Clinical beds by specialty at 31.XII.2024 | XLS 897,024 bytes; modified 2025-09-15 | Not opened (not verified) | 2024 | "CC-BY-4.0" | A | maybe: specialty-level; low value per place |
| `paturi-de-spital-pentru-copii` | OK (API) | ms | Children's hospital beds at 31.XII.2024 | XLSX 25,516 bytes; modified 2025-09-15 | Not opened (not verified) | 2024 | "CC-BY-4.0" | A | maybe: children's beds, small |

## Columns of `retea-scolara-2025-2026` (row 2, 26 columns)
An | Judet PJ | Localitate PJ | Cod SIRUTA PJ | Mediu loc. PJ | Cod SIIIR PJ | Denumire PJ | Localitate unitate | Cod SIRUTA unitate |
Mediu loc. unitate | Cod SIRUES | Cod SIIIR unitate | Denumire scurta unitate | Denumire lunga unitate | Tip unitate | Statut unitate |
Cod fiscal | Mod functionare | Forma finantare | Forma proprietate | Strada | Numar | Cod postal | Telefon | Fax | Email.

Measured on the file: 18,022 rows; SIRUTA of the unit present on every row, 7,278 distinct SIRUTA; no coordinates; street and
number present on every row. `Statut unitate` is `PJ` (7,067, legal entity) or `AR` (10,955, attached structure), **not** an
open/closed flag. `Tip unitate`: Unitate de învățământ 17,433, Clubul copiilor 166, Club sportiv școlar 127, Centru județean de
resurse 54, Casa corpului didactic 42, Inspectorat 42, Palatul copiilor 42, and others (so kindergartens, schools and
non-teaching offices are mixed; filter on `Tip unitate`). `Mod functionare`: Un schimb 8,201, Program normal 5,542, Program
prelungit 2,260, Două schimburi 2,014. `Forma proprietate`: public 16,890, private 1,132. County: 2-letter code in `Judet PJ`
(the unit's own county only through its SIRUTA).

## Can Locatrix replace or check OSM's school and hospital points?
- **Schools, check yes, replace not yet.** The file is the ministry's list of units that exist in the school year, so a school
  that is absent from the 2025-2026 file but present in OSM is a candidate "closed or merged" (the Cisnădioara case); there is
  no explicit closed field, the state is "listed this year or not". Without coordinates, matching to an OSM point needs name +
  SIRUTA (+ street): doable per UAT (count per UAT is free, point-level match is fuzzy), or geocoding street+number (not done, not
  verified). Quick test to run: count OSM schools+kindergartens per SIRUTA against count of `Tip unitate = Unitate de învățământ` per
  `Cod SIRUTA unitate`. Note a merged school appears as an `AR` row under another `PJ`.
- **Hospitals, check partly.** No official downloadable point list. ms.ro offers ~300 unit pages with coordinates but no stated
  licence, no beds, no open/closed field. The county tables (spitale-unitati-paturi etc.) give counts only, so they check the
  number of OSM hospitals per county, not the points.

## Recommendations
1. **School open/closed check from `retea-scolara`**: per-UAT count of education units (SIRUTA, already read) compared with OSM
   schools/kindergartens; flag UATs where OSM has more than the ministry (stale points). First step: join the existing school
   network reader's per-SIRUTA counts with the OSM school counts and list the 50 largest gaps; show as a build-report finding, not
   as a public number.
2. **Add `cadre_didactice_24-25` as a county dataset** (teachers by grade and age; CC BY 4.0, 220 rows). First step: extend the
   XLSX reader with this sheet (county code to county SIRUTA), then derive pupils-per-teacher only if enrolment per county comes
   from a cited source (do not invent a ratio).
3. **Do not scrape ms.ro for now**; keep OSM hospitals and use `spitale-unitati-paturi`, `paturi-in-spitale` counts as a county check.
   First step: compare OSM hospital counts per county with the ministry county counts and write the gap to the build report.
   (Re-evaluate if the owner can ask ms.ro for a licence or a file; I may not contact publishers.)

## Not verified
- Whether plusedu.ro sub-pages offer any downloadable file or a stated licence beyond the quoted credit request.
- Columns of `paturi-in-spitale`, `paturi-clinice-in-spitale`, `paturi-de-spital-pentru-copii` (not opened; sizes and titles only).
- Licence/terms text of ms.ro and of the *.edu.ro result sites; whether ms.ro's list is complete (about 300 unit links on one page,
  versus 329 hospitals counted in the 2024 table; counts not reconciled); whether unit pages carry beds, CUI or status.
- Whether any bulk per-school Bac/EN/admission file exists on the static.*.edu.ro sites (only the 2026 Bac index was read).
- Match rate of ministry street addresses to OSM points; geocoding terms.
