# Your generation here (view `generations`, ADR-0104)

On the place page's demographics tab: how many people born in the same five years are registered here over the years, every age
today beside an earlier year, and the children born lately by the year they reach the school age. `generations.ts` holds
every calculation, `generation-texts.ts` every sentence; the content file is `Countries/<CC>/Content/views/generations.json`.

## Content file

- Figures of group `age`: `from`, `to` (none for the open last group), one indicator each. Group `births`: `number` = the
  age children start school at.
- Texts: `registered` (whom the source counts), `births` (which births), `school` (when school starts, with its source).

## Rules

- Ages are completed years on 1 January: aged `a` in year `y` = born in `y − 1 − a`. Aged 25–29 in 2026 = born 1996–2000.
- A generation is one five-year group and is followed only at the latest year and every fifth year before it, when a group
  holds exactly its birth years. The open group (85+) mixes generations: the line stops before it.
- The sentence starts at ages 10–14, else at the first year. Either count below 20: numbers only, no comparison.
- **A place that was split.** The table gives a parent commune's old counts for its old area (Malnaș: 4,687 people in 2004,
  1,139 in 2005). A one-year fall of ≥ 7% and ≥ 100 people, to fewer than in any year before, cuts the years before it, and
  the page says so (225 places, most between 2003 and 2006). Moșna and Grajduri (Iași) fall by 8 to 12% after thousands of
  new registrations: not lower than before, so not cut. A new commune's series starts in its first year.
- A one-year rise of ≥ 20% and ≥ 100 people is told (Bogdana, Vaslui: 1,510 → 2,503 in 2025), never explained. INS itself
  notes on POP107D that Ripiceni and Scânteia grow by people born in the Republic of Moldova.
- The generation picked is in the address only (`born=1996-2000`), as a five-year group; nothing is stored.
- `childrenAndOlder` (0–14 and 65+, first and last year) is for the printable sheet too.

## What the sources count (read on 2026-12-22)

- INS POP107D: Romanian citizens with their domicile (identity papers) in the place on 1 January, wherever they live.
- INS POP201D, live births: by the domicile **or usual residence** of the mother (or legal representative), registered at a
  civil registry office in Romania (until 2011: domicile only). Late registrations are added until April three years later:
  2023 is revised, earlier years final. So births and the 0–4 group do not have to agree.
- School start: 6 years by 31 August; 1 September to 31 December with a recommendation; one year's delay on request
  (edu.ro, "Înscrierea în învățământul primar 2026–2027", methodology approved by order 4.019/2024).
