# Research 10-2: ANRE electricity and gas connections, suppliers, prices (2026-12-05)

Research only. Read 2026-12-05 (wave 16, agent R).

- **Publisher:** ANRE (Autoritatea Nationala de Reglementare in domeniul Energiei), https://anre.ro.
- **What is there (seen only through others):** monthly prosumer statistics by county (press quoting ANRE: 385,791
  prosumers and 4,281.86 MW on 2026-08-31; Ilfov 21,647, Timis 18,262, Bihor 17,637; end 2024: Ilfov 13,405, 183 MW).
  Network operators file yearly "Anexa situatie prosumatori" appendices: Retele Electrice archive 2021-2025
  (https://www.reteleelectrice.ro/en/?p=18662; format, level not stated on the page). One ANRE PDF for 2023-06-30 is
  already noted in discovery.md. Press also warns that licence lists count by registered office, not by site.
- **Not found:** connections (number of consumption points) per UAT, suppliers per county, prices per UAT. Electricity
  consumption per UAT: none found (discovery.md). Gas: nothing found per county or UAT.
- **Open data:** data.gov.ro "ANRE" search returns only Arhivele Nationale (ANR) records, so no ANRE dataset there.
  ANRE's site was reachable by curl (HTTP 200) but the fetch tool failed on its certificate, so its pages were not read.
- **Licence:** not read, none quoted; commercial terms unknown. Prices (tariffs) are regulated public decisions, but a
  licence for the tables was not seen.
- **Live feed / CORS / key:** none.
- **Join:** county name or code (prosumers); distribution zone for some tables (not a Locatrix level). Per UAT: no.
- **Personal data:** prosumers are people, but only counts and MW per county are published; never per address.
- **Recommendation: later (county level only).** Prosumers per county, per 1,000 inhabitants, is a clean indicator if a
  monthly or yearly ANRE file with a stated licence is found. Owner question: allow a manual read of the ANRE
  "monitoring" page in a browser to find the file and its terms.
- **Not verified:** the official file name and URL after 2023; any gas data.
