# "What is here" (view `what-is-here`, ADR-0104)

A list of what the national sources count in a locality, under the map card of the Overview: family doctors, pharmacies,
pharmacy points, children in kindergarten, pupils, water, sewer and gas networks, trains. Only at the catalog's finest level.

On a phone (600 px or less when the page opens) it comes before the map, and stays there when the phone is turned: moved, it
would be made anew and lose the keyboard focus. The place page shows nothing of its tabs until the catalog, the country's
content and the place's file are all here, so the list does not push the map down later.

- `here-items.ts` → `hereItems(view, file, datasets)`: the list as plain data (label, value text, period, who counts,
  words, source ids). The card and the printable sheet use it. No request of its own: it reads the place's file.
- Content (`Countries/<CC>/Content/views/what-is-here.json`), texts of a figure: `by` (who counts), `note` (what is
  counted, for a value above 0), `zero`, `none`. Text of the view: `note`. Each is a full sentence, except `by`.
- A figure whose `group` is another figure's id is no row. Its first indicator is named under that row, after its text
  `also`, when the row is 0 or missing: INS lists gas supplied in places missing from its table of gas networks.
- A figure's `layers` (overlay ids) give its row the link "Show on the map": God's Eye on the place with those layers on.
- One indicator with whole numbers is written bare ("4"); any other value has its unit; several are joined with "·".

Three states, never yes or no:

- `value`: above 0, with its year.
- `zero`: the source's 0, and the last figure above 0 with its year. INS leaves zeros out of its tables; the pipeline
  writes a 0 only for a listed locality whose county total equals the sum of the others.
- `none`: "not listed". The place is not in the source's table, or its last value is more than `MAX_YEARS_BEHIND` (1)
  years behind the dataset's newest: that value is then named with its year. A coverage gap (ADR-0027) counts as missing.
