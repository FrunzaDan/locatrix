# The climate of your childhood (view `childhood`, ADR-0104)

At the top of the place page's environment tab: the average yearly number of hot days in the years when the reader was 5 to 15,
beside the last 11 years, over a bar for every year; frost days in one line. `childhood.ts` holds the calculations,
`childhood-texts.ts` the sentences with numbers. No request of its own: it reads the place's file.

## Content file (`Countries/<CC>/Content/views/childhood.json`)

- First figure: `from`, `to` = the ages. Both periods have as many years as these ages.
- `op: "before-break"`: the figure's recent years stop before its series breaks (the catalog's `seriesBreak` flag).
- `number` on another figure: it comes first where the first figure's recent average is below it (never on the first
  figure: there `number` decides whether the place has the view at all).
- Texts of a figure: `perYear` ("hot days a year"), `what`, `leads` (why it comes first). Of the view: `break`, `grid`. The
  values must have a decimal: Romanian then needs no "de" ("24,3 zile", but "24 de zile").

## Rules

- An average is shown only when every year of the period has a value; else the missing years are named.
- Birth years offered: the childhood years lie in the data and end before the recent years start (1956 to 1999; to 1996 where
  frost days come first). For 1997 to 1999 frost days say that the periods would overlap.
- The birth year is in the address only (`childhood=1985`); without one, someone who turns 40 in the last year.
- Frost days come first below 5 hot days a year in 2015 to 2025: 197 of 3,181 localities, no county.

## Is the comparison fair across 2023? (checked on 2026-12-22)

ANM's grid changes in 2023 (another grid; the minimum read from 18 to 06 UTC instead of 18 to 18). Compared with the daily files of
45 ANM stations (odp.meteoromania.ro) and the value of the locality each stands in; 38 have enough years on both sides:

- **Hot days: fair.** Station minus grid: 0.5 to 1.9 days a year in 2012 to 2022, 1.3 to 1.7 in 2023 to 2025. On an 11-year average
  the change is under 1 day at eight in ten stations.
- **Frost days: not fair.** Station minus grid: −2.4 to 0.5 days before, 10.8 to 12.6 after, more at every one of the 38. An average up
  to 2025 would be about 2 to 6 days too low, so frost days stop in 2022.
- The mean of the daily minimum has the same break (about 0.7 °C too high from 2023); the mean of the maximum does not.
- The station files of 2015 hold January and February twice: drop repeated days before counting.
