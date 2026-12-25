# Language: how the site speaks (English and Romanian)

Read when: you write any text a visitor reads, in English or Romanian.
Last verified: 2026-12-25, 1c49b69d

## Who reads

A resident, a journalist, a local official. No statistics training, no idea what a dataset is. They want to know: what is
this number, is it high, can I trust it, where next.

## Rules (both languages)

1. **Say it as you would to a neighbour, politely.** The common word before the technical one. If a technical term must stay
   (ρ, r, Gini), say in the same place what it tells.
2. **One idea per sentence**, about 20 words. Cut what the screen already shows. The first sentence of a description says
   what the number is; method, exceptions and dates come after.
3. **Verbs, not nouns.** "Datele lipsesc", not "Lipsa datelor este prezentă". Active, present tense.
4. **Never lose a fact.** Numbers, years, formulas, source names, laws, table codes, exceptions and caveats stay. A smoother
   sentence that says something else is an error. When unsure what a text means, read the code or the data; else leave it.
5. **No causes, no judgement.** Things "go together"; no place is "bad". Better / worse only where a direction is cited.
6. **Labels, buttons, headings stay short**: no longer than before by more than about a third. Sentence case, no full stop.
7. Good text stays. Do not change words for the sake of change.

## Romanian

- **Write it in Romanian, do not translate.** Read it aloud: if the English shows through, rewrite the whole sentence.
  "Încotro au mers de acolo este mai jos" → "Mai jos vedeți cum au evoluat de atunci."
- Polite plural (Selectați, Vedeți), without "dumneavoastră" unless needed. ș/ț with comma below, quotes „…”,
  no-break space before % and in units, 1.000 with a dot (not "1 000").
- **de** after numbers from 20 up (120 de valori, 1.520 de valori, but 101 valori, 2–19 valori). A text with a number in it
  uses the plural forms (one / few / other), or puts the number after a colon: "Valori comparate: 1.520".
- Agreement and articles around placeholders must hold for every value: "în județul {name}", not "în {name}ul".
- Diacritics, no English calques (a adresa o problemă, locație, a aplica pentru, suport), no "acesta/aceasta" chains.

## Words

| English | Romanian | Not |
|---|---|---|
| ranked (value) | comparat între locuri; în clasament | clasificat |
| neither side is better | nici mai mult, nici mai puțin nu înseamnă mai bine | nicio parte nu este mai bună |
| top / bottom 10% | primele / ultimele 10 % | zecime, decil |
| highest / lowest fifth | cele mai mari / mai mici 20 % | cincime, chintilă |
| percentile | mai mare decât la X % dintre locuri | rang percentil (only in a method note) |
| coverage gap | date lipsă la sursă | lipsă de acoperire |
| small group | grup mic | eșantion mic |
| build, build report | actualizarea datelor, raportul de actualizare | compilare, build |
| modelled | estimat cu un model | modelat |
| denominator | populația (sau suprafața) la care se împarte | numitor (only in a formula) |
| wealth (of a place) | nivelul economic | avere |
| residual | diferența față de ce era de așteptat | reziduu (only in a method note) |
| control (variable) | factor ținut egal | control |
| click, tap | apăsați | faceți clic |
| point at (hover) | treceți cu cursorul peste | indicați |
| pattern (between figures) | tipar | pattern |
| break in the series | metoda s-a schimbat | întrerupere a seriei (keep in a table) |
| place | localitate, UAT or județ, by context (below) | locație; "loc" where the kind of place is known |
| municipality | localitate in prose; UAT / UAT-uri in counts, comparisons and official names | municipalitate |
| layer; dossier; pin | strat; fișa locului; a fixa | |
| share of | ponderea; cât la sută din | proporția |
| stand-outs; fingerprint; side by side | ieșiri din tipar; profil pe categorii; față în față | amprentă |
| At a glance (facts beside a place's map); In short (its summary sentences) | Date generale; Pe scurt | "Pe scurt" for both |
| registered here; living here (after a number of people) | cu domiciliul aici; care locuiesc aici | a bare "population" where both are shown |
| Compare places (the page); Side by side (a place's tab) | Comparați localități; Față în față | a bare "Compare" / "Comparați" |
| Over time (one figure over the years, Analytics); Split map (Explore) | În timp; Hartă împărțită | a bare "Compare" / "Comparați" |
| trend line; size band; lag | linie de tendință; clasă de mărime; decalaj | |
| flag (on a value); left out | marcaj; lăsat deoparte | steag |
| snapshot (of a register) | copie a registrului; situația din … | instantaneu (only in an official title) |
| timetable | mersul trenurilor (the railway's own); orar (city lines, one stop) | mersul de tren |
| feed (GTFS, live); live | orar publicat, datele sursei; live | flux; în direct |
| map tiles | strat încărcat pe bucăți | dale |
| withheld value; crude rate | valoare ascunsă; rată brută (nu ține cont de vârsta populației) | |
| goes together with (a correlation) | merge împreună cu | ține de, depinde de |
| Clusters (the tab) | Vecini | Grupări |
| tropical days; very hot days | zile tropicale (≥ 30 °C); zile caniculare (≥ 35 °C) | |
| tertiary; upper secondary (education) | studii superioare; liceal sau profesional | terțiar |
| filing firms; profit before tax | firme raportoare; profit brut | |
| registered / deregistered (vehicle) | înmatriculat / radiat | înregistrat |
| lay-by (roads) | refugiu | adăpost |
| saved view; dashboard; Moran's I | vizualizare; tablou de bord; indicele Moran (I) | vedere |

**"Place" (owner, 2026-12-22).** Name what it is: a text about municipalities says "localitate", one about counties "județ". Counts
and comparisons say "UAT-uri" ("mai mare decât la 64 % dintre UAT-uri", "42 de județe"). A text shown for every level uses the
level's own word when the code has it (`levelNoun`), else "localitatea sau județul"; "loc" only where that is too long (a label)
or the level can also be a region or the country.

"God's Eye" and the app's name stay. Names of datasets, indicators and tables stay close to the source's own, so people can
find them there; only their descriptions become plain. English dataset and indicator names do not change, except the county
  councils' budget lines ("County council: Capital expenditure"), which had the names of the municipalities' lines.

**"Compare" (owner, 2026-12-23).** Never alone on a link or button: say which of the four above it opens. Inside a sentence that says
with what ("Compare with the other counties"), it stays a verb.

**A larger place whose name is also a town's** (Sibiu, Iași) carries its level: "În Sibiu (județ)" (`nameWithLevel`,
`core/i18n/text.ts`). **A dataset is named by its title**, never by its id or table code alone. **A count over a caption**: the
caption is a label with a capital ("520 / Valori în 12 categorii"), so it needs no "de".

## Keep technically

Placeholders, ICU forms, ids, keys, units, `attribution` and licence texts, citations, quoted titles. No colon inside a
`$localize` description. One English text has one Romanian text everywhere (specs and `Core/Localisation` that differ stop the
build). No ADR numbers, file paths or "pipeline" in a text visitors read.
