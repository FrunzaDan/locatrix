# Research 11: candidate sources still open (2026-12-05, updated 2026-12-11)

Research 07 (the owner's list of 2026-12-04 and fourteen area notes) and Research 10 (ANCOM, ANRE, Urban Atlas, census
building age, city GTFS) are built or ranked; the notes are in git history. Every built source keeps its licence
evidence in its `*.source.json` and module README, and the catalog lists what is built. This note keeps only the
candidates **not** built and why. Live sources: [12-keyless-live-sources.md](12-keyless-live-sources.md); webcams:
[09-webcams.md](09-webcams.md); crime and integrity: [08-integrity-per-uat.md](08-integrity-per-uat.md).

Gotcha: data.gov.ro ignores suffix range requests (`curl -r -65536` sent a whole 1 GB file). Do not rely on them.

Newer findings (2026-12-26) on ANRE prosumers, ANCPI sales, census commuting, ANRSC licences and minimum income: [16-next-sources.md](16-next-sources.md).

## 1. Candidates not built

| Candidate (publisher, where) | Licence seen | Why not built | Next step |
|---|---|---|---|
| TEMPO JUS105C prisons, SAN103B crèches (2013 only), AGR108B/109B/201B/202B (1990–2003), TJW0922 and POP309C (national) | INS terms | Sparse, one year, stale or no geography | None |
| ANRSC operator licences (`evidenta-licente-anrsc`, 132 XLS, 2018+) | CC BY 4.0 | Files not opened; operator and area are free text | Column check |
| ANPM landfills and waste transfers (`deseuri_transferate`, `depozitare-deseuri`); IPPC installations (`lista-instalatiilor-ippc`, 2016–2021, no coordinates) | IPPC: OGL-ROU-1.0 | Files not opened | Column check |
| IGI temporary protection and asylum per county (`set-de-date-protectie-temporara-si-cereri-de-azil-ucraina`, 60 sets) | CC BY 4.0 | Years stop in 2022 | Wait for newer files |
| ANCPI property sales, mortgages and registered area per county (`dinamica-vanzarilor-de-imobile-*`, `dinamica-ipotecilor-*`, `dinamica-suprafetelor-inregistrate-*`), monthly 2016–2024-02 | CC BY 4.0 (OGL-ROU-1.0 before 2019) | County only; stopped 2024 | Maybe |
| MDLPA seismic-risk building payments (`cladiri-risc-seismic-2025-xslx`); PUG/RLU payments | CC BY 4.0 | Columns not read | Column check |
| Ministry of Health unit pages (https://ms.ro/ro/unitati-sanitare/, ~300 pages with address and coordinates) | None stated | HTML only, no download, no beds or open/closed field | None (counts are built from `spitale-unitati-paturi`) |
| Ministry school points (plusedu.ro and the ministry network) | plusedu.ro asks for credit with a link | The network file has no coordinates, so OSM still draws school points (closed schools such as Cisnădioara remain) | Geocode or flag by count per UAT |
| ANPIS minimum inclusion income (`raport-privind-ajutorul-social-venitul-minim-garantat`, 22 monthly files 2024, county) | OGL-ROU-1.0 | Not read; the built VMG series ends in 2023 | Extend `anpis-vmg` |
| Buildings: Microsoft Global ML Building Footprints (107 files, ~1.02 GB, release 2026-02) | "licensed by Microsoft under the CDLA Permissive 2.0" | Heavy; ML estimate | Raster/large-file ADR (C6) |
| EUBUCCO (TU Berlin/ETH/PIK, v0.1 2022) | ODbL (Zenodo record) | Romania mostly OSM/Microsoft-derived | No |
| Google Open Buildings | CC BY 4.0 or ODbL | Does not cover Europe | No |
| GHSL grids (EC JRC) | CC BY 4.0 ([05-gods-eye.md](05-gods-eye.md) §4) | Raster zonal stats | Maybe |
| Copernicus Urban Atlas (FUAs over 50,000 people; 2006–2021 editions) | "full, open and free" (Reg. 1159/2013) per search; pages answered 503; download may need an account | Cities only; licence text not read | Owner: account allowed? |
| ANCOM fixed-broadband classes per locality (0, 2–30, 30–100, 100+ Mbps), only as sheets inside consultation files (e.g. https://www.ancom.ro/uploads/forms_files/Anunt_Consultare_Publica1614084607.pdf, 2021; a 2024 one) | None stated; data.gov.ro has 0 ANCOM sets; `/date-deschise` 404 | Not a stable download; locality names, no SIRUTA | Owner decision |
| ANRE prosumers per county (monthly; press: 385,791 on 2026-08-31, Ilfov 21,647); only file found https://anre.ro/wp-content/uploads/2023/08/Anexa-situatie-prosumatori-30.06.2023.pdf | Not read (certificate errors) | No current file; no per-UAT connection or price data | Manual read of ANRE's monitoring page |
| Transelectrica (grid, generation) | Not found | National only; no download (ENTSO-E not checked) | No |
| MF arrears (2013), UAT revenue 1999–2014 (1999–2005 built), SMIS 2014–2016, procurement before 2022, EU absorption 2021–2027 (programme level), e-licitatie.ro and MySMIS portals | OGL-ROU-1.0 / CC BY 4.0 | Stale, per company, not per place, or portals without downloads | Maybe |
| mfinante.gov.ro budget execution per UAT | Not read | Refuses automated requests | A check in a browser by the owner |
| AFIR/APIA payments (plati.afir.info, 3.1 M rows, locality names) | None seen | Names beneficiaries (persons) | No |
| Elections: party results beyond the mayor's party | AEP: see the `aep-*` source records | Sensitive (ADR-0048); owner decision | Owner |
| Census 2021 education, disability, commuting (county only); "Lista localităților izolate și dispersate" (not opened) | INS terms | County only or not opened | Maybe |
| MPs' bills, votes, attendance (cdep.ro roll-call XML) | cdep legal notice (see `cdep-deputies`) | XML names members without a member id | Maybe |
| OpenFlightMaps LR (aerodromes, airspace) | "the right to use the database for any use, including commercial exploitation, free of charge", with credit and an error-report duty | File format not seen; unusual duty | Maybe |
| TeleGeography submarine cables | Screenshots CC BY-SA 4.0; "Access to the underlying databases remains restricted to paying subscribers" | No open data | No |
| Port and Danube freight (INS PDFs, Danube Commission reports) | Not read | Per port, not per place | Maybe |
| Vitalitatea Culturală a Orașelor (46 cities, 2010–2016); BNR libraries CASIDRo/ISIL (names a director); LMI per-county PDFs (no coordinates); INP movable heritage (objects); Wiki Loves Monuments 2012 | OGL-ROU-1.0 / CC BY 4.0 | Old, composite, personal names or not places | No |
