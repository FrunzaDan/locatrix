# Research 10-1: ANCOM broadband and mobile coverage per UAT (2026-12-05)

Research only; no code, no pipeline. Read 2026-12-05 (wave 16, agent R).

- **Publisher:** ANCOM (Autoritatea Nationala pentru Administrare si Reglementare in Comunicatii), https://www.ancom.ro.
- **What is there:** ANCOM published locality lists in public consultations on "white zones": Excel sheets "Localitati
  cu acoperire 0,2,30" and "100" (fixed access classes: none, 2-30 Mbps, 30-100 Mbps, 100 Mbps and more), e.g.
  https://www.ancom.ro/uploads/forms_files/Anunt_Consultare_Publica1614084607.pdf (Feb-Mar 2021) and
  .../anunt_de_publicare_consultare_publica17056691521708355175.pdf (2024). Press (Economica, 2021, quoting ANCOM):
  6,967 localities with 100 Mbps or more; 2,056 only 30-100; 2,371 only 2-30; 2,342 no fixed broadband. Later press:
  93% locality-level fibre (1 Gbps) coverage (2024); 1,635 localities without or partly without access.
  Level: locality (name). Years: 2017, 2021, 2024 snapshots, about every three years. Mobile: no per-locality file seen.
- **Format and size:** Excel sheets inside consultation files; not a stable download. Not checked: file sizes.
- **Open data:** data.gov.ro API search "ancom" returns 0 datasets (2026-12-05). `ancom.ro` pages failed certificate
  verification from this tool, so ANCOM's own open-data page was not read (earlier note: `/date-deschise` was 404).
- **Licence:** none stated anywhere seen. No terms read, so none quoted. Commercial use: unknown. Non-commercial use of a
  public-authority publication is likely fine, but record the gap as in O16 (blank licence, gap recorded).
- **Live feed / CORS / key:** not a live feed; no API.
- **Join:** locality names with county; no SIRUTA in the sheets as described. Needs name matching within the county
  (as the census tables do), unplaced rows reported with counts.
- **Personal data:** none (localities only).
- **Recommendation: later.** Value is high ("no broadband" map) but the file is only reachable through consultation PDFs
  and the licence is blank. Owner question: may we write to ANCOM to ask for the file and its terms (briefs say never ask
  publishers, so only if the owner agrees), or accept a consultation sheet as the source with the gap recorded?
- **Not verified:** the 2024 sheet's columns; whether mobile (4G/5G) coverage lists exist per locality.
