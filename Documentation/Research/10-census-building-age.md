# Research 10-4: Census 2021 buildings by period of construction (2026-12-05)

Research only. Read 2026-12-05 (wave 16, agent R); file contents checked by downloading one table.

- **Publisher:** INS, census portal https://www.recensamantromania.ro, release "Rezultate definitive: Fondul de cladiri de locuit"
  (Dec 2023; files revised Feb 2026): https://www.recensamantromania.ro/rezultate-rpl-2021/rezultate-definitive-fondul-de-cladiri-de-locuit/.
- **What is there:** 14 xlsx tables `https://www.recensamantromania.ro/wp-content/uploads/2026/02/RPL2021_Tabel-7.N.xlsx`.
  Period of construction exists only in **7.8** ("Cladiri rezidentiale dupa perioada construirii si tipul cladirii
  rezidentiale": residence environment and **counties**) and **7.9** (by wall material; residence environment only).
  **Table 7.12** goes to counties, municipalities, towns and communes but has **no** construction period (buildings,
  dwellings, rooms, floor area). So building age per UAT is **not published** in these tables.
- **Checked:** 7.8 HEAD 200, 169,805 bytes, Last-Modified 2026-02-20; shared strings list ten
  periods: before 1919, 1919-1945, 1946-1960, 1961-1970, 1971-1980, 1981-1990, 1991-2000, 2001-2010, 2011-2015,
  2016-2021, plus "Informatie nedisponibila"; types: individual house, duplex, row house and others. 7.12 is 253,259 bytes.
- **Licence:** the portal states none; INS reuse terms apply (01-data-sources.md section 2.1: precise source, no
  distortion, commercial use allowed per Law 179/2022; https://insse.ro/cms/en/content/re-use-ess-statistics).
- **Live / CORS / key:** static files, no key; no CORS needed (build-time).
- **Join:** county code or name for 7.8. UAT: not possible from these tables. Eurostat/INSPIRE census grid (INSPIRE
  Geoportal record CENSUS_INS21ES_A_RO_2021_0000) is a 1 km grid; whether it has building age was not checked.
- **Personal data:** none (aggregates).
- **Recommendation: build at county level only** (share of homes built before 1990 / after 2010 per county) as a cheap
  addition to the existing census builders; **no** for UAT. Owner question: ask INS for a UAT cut (INS reuse request,
  Research 06) or accept county level.
- **Not verified:** the county rows of 7.8 (only headers read); SIRUTA in 7.12.
