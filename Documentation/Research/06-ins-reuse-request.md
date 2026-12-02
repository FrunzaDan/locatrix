# Confirming INS reuse terms for TEMPO-Online data (risk R-03)

Status: **request sent 2026-12-02, awaiting INS reply** (no registration number recorded here yet). Terms checked 2026-12-02.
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
