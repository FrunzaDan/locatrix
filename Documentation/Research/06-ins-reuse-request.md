# INS reuse terms for TEMPO-Online data (risk R-03, closed)

**Closed on the owner's decision, 2026-12-03:** INS data is public data and may be used, commercial use included,
with the source quoted precisely and the data not altered. `SourceRegistry.InsTempo` is `CommercialUse.Allowed`,
attribution "Source: INS (www.insse.ro), TEMPO-Online" with the matrix and period. A reuse request was emailed to
datestat@insse.ro on 2026-12-02; if INS replies, store the reply outside the repo and adjust the wording only if INS
asks. (Compacted 2026-12-05; the full note with the request text is in git history.)

## What the sources say (read 2026-12-02)
- INS (https://insse.ro/cms/en/content/re-use-ess-statistics): "NSI Romania can allow the re-use of information
  produced by itself under the general conditions stipulated by the Law no.109/2007"; quote "NIS Romania,
  www.insse.ro" with the Tempo-online link, survey title and year; "Any distorsion from the original meaning of data is
  not allowed".
- Law 179/2022 (open data, transposes Directive (EU) 2019/1024) art. 2: reuse "în scop comercial sau necomercial";
  art. 11(4) recommends CC BY 4.0 or CC0. Text: https://www.onrc.ro/documente/legislatie/LEGE%20nr.%20179%20din%209%20iunie%202022.docx
- data.gov.ro: INS lists TEMPO-Online as `baza-de-date-statistice-tempo` under **CC BY 4.0** (47 of INS's 50 packages are
  CC BY 4.0; 3 are OGL-ROU-1.0, none used by Locatrix).
- OGL-ROU-1.0 (https://data.gov.ro/base/images/logoinst/OGL-ROU-1.0.pdf): commercial use allowed; credit as the licensor
  gives it, else "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0" (C1); no distortion, no
  implied endorsement, no re-identification (C2); "ca atare" (E). Its section D excludes information not published
  with a mention of it, so it is probably not TEMPO's licence.

## Consequences kept in the code
- ANOFM is partly OGL-ROU-1.0: 17 of its 90 "șomaj" packages (2018-08, 2019-01 – 2019-04, 2019-06 – 2019-07,
  2019-09 – 2020-05). The builder reads each package's licence; the dataset lists `anofm` (CC BY 4.0) and `anofm-ogl`
  (OGL-ROU-1.0, with the C1 sentence). Done 2026-12-02.
- Values are published unaltered; derived values show their formula (ADR-0012).
- After the phone call (2026-12-08) the public-institution sources with a blank licence keep "licence not stated" and
  commercial use "unconfirmed", and their credit adds "public information, reusable with credit (Law 179/2022)": `aep-prezenta`, `mdlpa-local-budgets-site`, `gtfs-tpbi`.
  CESTRIN and SITUR join the next wave on the same terms.

## Confirmed by INS by phone (2026-12-08)
An INS statistician phoned the owner about the reuse request. She said TEMPO-Online is free to use as long as the
original data is not altered. Speaking as an expert in national statistics, she said the other Romanian public-institution
data Locatrix uses is also public data, free to use with the source given and the original data not altered. This was
a phone call, so there is no written text. It agrees with INS's reuse page and Law 179/2022 quoted above. If INS sends
a written reply, store it outside the repo.

## Sources
- INS statistician, phone call to the owner, 2026-12-08 (above): the main evidence for the decision.
- The owner's earlier evidence (2026-12-02): an AI search summary that INS public data may be reused free of charge,
  commercial use included, with exact citation. It is not a primary source, and the phone call has replaced it.
- INS packages: https://data.gov.ro/api/3/action/package_show?id=baza-de-date-statistice-tempo (verified 2026-12-02).
- ANOFM licences: https://data.gov.ro/api/3/action/package_search?fq=organization:agentia-nationala-pentru-ocuparea-fortei-de-munca.
- CC BY 4.0: https://creativecommons.org/licenses/by/4.0/legalcode.en.
