# Products/Logos: the publishers' icons and logos

The `logos` step (ADR-0085): for every catalog source, its publisher's icon and logo, published as
`logos/<sha256[..16]>.<ext>` and named in `catalog.json`. The one product that downloads: the publishers' own pages,
under the raw folder `logos`. The source file's `logo` hint (`from`, `image`, `none`) overrides the source's URL.

Build report: `logo.found`, `logo.none`, `logo.unavailable` (warning; `--refresh` tries again).

## Known defects of the sources

- data.gov.ro: most organisations link the same placeholder (`base/images/logoinst/logo.jpg`); an image linked by two
  or more organisations is refused.
- CMS defaults: WordPress answers `/favicon.ico` with its "W"; an icon whose bytes come from two or more hosts is
  dropped as stock.
- Partner strips: EU, PNRR, Interreg and fund logos sit beside the publisher's own (ANOFM, edu.ro).
- roaep.ro shows a reCAPTCHA (hint: prezenta.roaep.ro); www.anpm.ro does not resolve from here (warning); Călărași
  (alitrans.ro), Târgoviște (spmt.ro) and Dej (transurbdej.ro) show no icon or logo.
- `gtfs-exporter-stations`: a person's project; no logo by choice.
