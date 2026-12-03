# Confirming INS reuse terms for TEMPO-Online data (risk R-03)

Status: **closed on the owner's decision, 2026-12-03** (INS data is public data and may be used; INS's reply is no longer
waited for before building INS series; file it here if it arrives). Request sent 2026-12-02. Terms checked 2026-12-02.
**Owner's decision, 2026-12-02:** TEMPO figures are public statistics and may be reused, commercial use included, with
the source quoted precisely and the data not altered. The owner's evidence is listed under Sources. The app
now marks TEMPO "allowed" (step 4 below, done early). INS's written reply is still expected; file it as in step 4.

## Why it matters
Every municipality population value, the county and national sums built from it, and every
"per 1,000 inhabitants" ratio come from INS TEMPO-Online (matrix `POP107D`). The product requirements allow only
sources whose licence permits commercial reuse in production views. Until 2026-12-02 the app labelled TEMPO
"Commercial terms unconfirmed"; it is now "allowed" on the owner's decision (see Status).

## What INS says today (verified 2026-12-02)
From https://insse.ro/cms/en/content/re-use-ess-statistics:
- "NSI Romania **can allow** the re-use of information produced by itself under the general conditions
  stipulated by the Law no.109/2007" if the purpose is "creating new information products and services, other
  than the existing ones".
- The source must be quoted precisely: "NIS Romania, www.insse.ro" plus the link to Tempo-online, with the
  title of the survey and the year of the data. "Any distorsion from the original meaning of data is not allowed."
- "Any request for re-use of information will be addressed to NSI Romania, Data Dissemination Department
  (email: **datestat@insse.ro**)".

The legal framework has changed since that page was written. Law 179/2022 on open data and the reuse of public
sector information (Monitorul Oficial no. 577, 14 June 2022) transposes Directive (EU) 2019/1024. Its art. 2
defines reuse as use "în scop comercial sau necomercial" (for commercial or non-commercial purposes). Requests
filed before it came into force are still handled under Law 109/2007. Its annex lists social statistics
(labour force, unemployment, income, housing…) among the high-value dataset categories. Whether a newer law has
replaced Law 179/2022 was not verified.

## Steps
1. Fill in the placeholders in the email below: who is asking, the legal entity, the product URL if public.
2. ✅ (sent 2026-12-02) Send it from a business address to **datestat@insse.ro**, in Romanian. Copy **registraturaINS@insse.ro**
   (the INS registry) so it gets a registration number.
3. Keep the registration number and the date. If there is no answer within 30 days, send a reminder that
   quotes them.
4. When INS replies, store the reply (PDF) with the company's legal documents, not in this repo, and send
   Locatrix the attribution wording and any conditions. Then:
   - ✅ (2026-12-02, owner's decision, ahead of the reply) `CommercialUse.Allowed` on `SourceRegistry.InsTempo`,
     attribution "Source: INS (www.insse.ro), TEMPO-Online" next to the dataset title (matrix) and period. On the
     reply, change the wording or terms if INS asks for something else;
   - close R-03 in Documentation/Roadmap/roadmap.md and update this note (R-03 is mitigated until then).
5. If INS refuses or sets conditions we cannot meet, TEMPO datasets must be hidden from production views
   before a commercial launch. Eurostat `demo_r_pjanaggr3` still covers county population.

## OGL-ROU-1.0 review (2026-12-02)
Text read in full: `https://data.gov.ro/base/images/logoinst/OGL-ROU-1.0.pdf` (4 pages, SGG, 2014), and the summary on
`https://data.gov.ro/pages/licence`. Compared with how Locatrix uses TEMPO (this note, `SourceRegistry.InsTempo`).

**1. OGL-ROU-1.0 is probably not the licence that governs TEMPO.** Its section D excludes information "care nu au fost
publicate de autor cu menționarea acestei licențe" (not published by the author with a mention of this licence). INS
itself lists TEMPO-Online on data.gov.ro as `baza-de-date-statistice-tempo` (created 2023-04-26, changed 2025-05-12,
licence **CC BY 4.0**, one resource: the TEMPO-Online link), and its R package as `pachetul-tempo` (CC BY 4.0). Of INS's
50 packages there, 47 are CC BY 4.0 and 3 are OGL-ROU-1.0 (`siruta` 2014, `cpsa`, `caen-clase-rev2`); Locatrix uses
none of the 3. data.gov.ro has recommended CC BY 4.0 since July 2020; Law 179/2022 art. 11(4) names CC BY 4.0 or CC0 as
the recommended licences; datasets published under OGL-ROU-1.0 before stay under it. Whether INS means the catalogue
licence to cover every TEMPO matrix is *to confirm*: question 6 of the email asks it.

| Term | OGL-ROU-1.0 | CC BY 4.0 (INS's TEMPO entry) | INS reuse page | Locatrix today |
|---|---|---|---|---|
| Commercial use | Allowed ("în scop comercial sau necomercial") | Allowed | "can allow" (Law 109/2007) | Allowed (owner, 2026-12-02) |
| Attribution | Text given by the licensor + where it was published; else "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0" (C1) | Credit, licence notice or link, indicate changes (3(a)(1)) | "NIS Romania, www.insse.ro", TEMPO link, survey title, year | "Source: INS (www.insse.ro), TEMPO-Online" + matrix + period + link; **no licence named** |
| Changes | May adapt; must not distort or mislead (C2) | May adapt; must say so | "Any distorsion … is not allowed" | Values unaltered; ratios show their formula (ADR-0012) |
| Endorsement | Must not suggest official status or a privileged relation with a public body (C2) | No endorsement implied (2(a)(6)) | — | Not stated anywhere |
| Personal data | Must not create or re-identify personal data (C2, D) | — | — | Aggregates only |
| Disclaimer | "ca atare", no liability for accuracy or completeness (E) | As-is (5) | — | Not stated |
| Breach | Licence ends automatically (E) | Ends; reinstated if fixed within 30 days (6) | — | — |

**2. Wording to change when INS replies** (step 4 above):
- If INS confirms CC BY 4.0 (or "free reuse with attribution"): `SourceRegistry.InsTempo` licence becomes CC BY 4.0
  (name "Creative Commons Attribution 4.0 — INS via data.gov.ro", URL the CC BY 4.0 deed, `CommercialUse.Allowed`);
  attribution "Source: INS (www.insse.ro), TEMPO-Online, <matrix> <title>, <year>; CC BY 4.0"; derived values say
  "computed by Locatrix from INS data"; 01 summary row "Licence" → CC BY 4.0; close R-03.
- If INS gives its own wording: use it verbatim and keep the rest; if it cites OGL-ROU-1.0, use its text, and the fallback
  sentence above only where no text is given.
- In every case add one line where sources are listed (Datasets page, CSV/JSON headers): "Locatrix is not affiliated with
  or endorsed by the data publishers. Data are provided as is by their publishers; values computed by Locatrix are
  marked." This covers OGL C2/E and CC BY 2(a)(6)/5 for all data.gov.ro sources.
- Check that CSV/JSON downloads carry the attribution and licence (a download is sharing under CC BY 3(a)).

**3. Found on the way: ANOFM is partly OGL-ROU-1.0.** 17 of ANOFM's 90 "șomaj" packages are `uk-ogl` (OGL-ROU-1.0):
every month from January 2019 to May 2020 (there is no August 2019 package), plus the undated `somajul-inregistrat`. `SourceRegistry.Anofm` labels all of
them CC BY 4.0. Commercial use is allowed under both, and "Source: ANOFM, via data.gov.ro" meets C1 when the package gives
no attribution text (*to confirm* per package), but the licence label is wrong for those months. Proposed:
"CC BY 4.0; January 2019 – May 2020 under OGL-ROU-1.0".
**Done 2026-12-02** (re-checked on data.gov.ro: same 17 packages; `somajul-inregistrat` is August–December 2018 and its
August file is published as 2018-08): the builder reads each package's licence and the dataset lists two sources,
`anofm` (CC BY 4.0) and `anofm-ogl` (OGL-ROU-1.0, link https://data.gov.ro/pages/licence, attribution with the C1
sentence); the dataset notes name the OGL months (2018-08, 2019-01 – 2019-04, 2019-06 – 2019-07, 2019-09 – 2020-05).

## Draft email (Romanian)
Subject: Solicitare de reutilizare a datelor TEMPO-Online în scop comercial

> Stimată doamnă / Stimate domn,
>
> Vă scriu în numele [DENUMIRE SOCIETATE], [CUI], în legătură cu reutilizarea datelor statistice publicate de
> INS în baza de date TEMPO-Online, în condițiile Legii nr. 179/2022 privind datele deschise și reutilizarea
> informațiilor din sectorul public.
>
> Dezvoltăm Locatrix, o platformă de analiză teritorială (hărți și indicatori pe județe și unități
> administrativ-teritoriale), care va fi oferită și ca serviciu comercial (abonament). Folosim în prezent
> matricea **POP107D** (populația după domiciliu la 1 ianuarie, pe UAT) și intenționăm să folosim și alte
> matrice TEMPO cu date pe județe și UAT.
>
> Vă rugăm să ne confirmați în scris:
> 1. dacă datele din TEMPO-Online pot fi reutilizate într-un produs comercial, inclusiv afișarea pe hărți,
>    descărcarea în format CSV/JSON de către utilizatori și redistribuirea prin interfețe de programare (API);
> 2. dacă putem publica indicatori derivați calculați de noi pe baza acestor date (de exemplu totaluri
>    județene obținute prin însumarea valorilor UAT și indicatori „la 1.000 de locuitori” calculați împreună cu
>    date din alte surse), marcați clar ca fiind calculați de noi;
> 3. formularea exactă a mențiunii sursei pe care trebuie să o afișăm;
> 4. dacă este necesară o licență sau un contract, ce condiții se aplică și dacă se percepe vreun tarif;
> 5. dacă accesul automat la datele TEMPO-Online (descărcarea programatică a matricelor, câteva sute de cereri
>    pe lună, cu cache local) este permis sau dacă preferați o altă modalitate de preluare;
> 6. dacă datele statistice privind populația pe județe și UAT sunt disponibile sub o licență deschisă
>    standard (de exemplu CC BY 4.0) sau sunt considerate seturi de date cu valoare ridicată.
>
> Afișăm în prezent mențiunea „Sursa: INS, TEMPO-Online” cu legătură către http://statistici.insse.ro/tempoins/,
> împreună cu codul matricei și anul datelor, iar valorile sunt preluate fără modificări.
>
> Vă mulțumim,
> [NUME, FUNCȚIE]
> [DENUMIRE SOCIETATE], [ADRESĂ]
> [TELEFON]

## Same email, in English (for reference)
> We develop Locatrix, a location-intelligence platform (maps and indicators by county and municipality) that
> will also be offered as a commercial subscription service. We use TEMPO-Online matrix POP107D (population by
> domicile on 1 January, per UAT) and plan to use other county/UAT matrices. Please confirm in writing:
> (1) whether TEMPO-Online data may be reused in a commercial product, including maps, CSV/JSON downloads and an
> API; (2) whether we may publish derived indicators (county sums of UAT values, "per 1,000 inhabitants" ratios
> combined with other sources), clearly marked as computed by us; (3) the exact attribution wording;
> (4) whether a licence or contract is needed, its conditions and any fee; (5) whether automated access to
> TEMPO-Online (a few hundred requests a month, cached) is allowed, or which access method you prefer;
> (6) whether population statistics by county and UAT are available under a standard open licence (e.g.
> CC BY 4.0) or count as high-value datasets.

## Sources
- Owner's evidence, 2026-12-02: a Google AI summary (search "ins utilizare date libere") stating that INS public data
  (TEMPO-Online included) may be used and reused free of charge, commercial use included, with exact source citation
  (INS, title of the statistical survey, reference year) and without distorting its meaning; under Law 179/2022 and
  INS's dissemination policy. It cites the Government's General Secretariat (SGG), data.gov.ro and insse.ro. The
  pages behind it were not read here; an AI summary is not a primary source, so INS's written reply stays the record.
- https://insse.ro/cms/en/content/re-use-ess-statistics (read 2026-12-02)
- Law 179/2022, text as published by ONRC: https://www.onrc.ro/documente/legislatie/LEGE%20nr.%20179%20din%209%20iunie%202022.docx (read 2026-12-02)
- Commission Implementing Regulation (EU) 2023/138 (high-value datasets): https://eur-lex.europa.eu/eli/reg_impl/2023/138/oj (annex not read)
- OGL-ROU-1.0 full text: https://data.gov.ro/base/images/logoinst/OGL-ROU-1.0.pdf; summary and Law 179/2022 art. 11: https://data.gov.ro/pages/licence (read 2026-12-02)
- INS packages on data.gov.ro: https://data.gov.ro/api/3/action/package_show?id=baza-de-date-statistice-tempo and `package_search?fq=organization:institutul-national-de-statistica` (verified 2026-12-02)
- CC BY 4.0 legal code: https://creativecommons.org/licenses/by/4.0/legalcode.en (sections 2, 3, 5, 6)
- ANOFM licences: https://data.gov.ro/api/3/action/package_search?fq=organization:agentia-nationala-pentru-ocuparea-fortei-de-munca (verified 2026-12-02)
