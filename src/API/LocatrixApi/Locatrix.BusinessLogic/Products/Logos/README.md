# Products/Logos: the publishers' icons and logos

The `logos` step (ADR-0085, phase Content): for every catalog source, its publisher's small square icon and logo,
published as `logos/<sha256[..16]>.<ext>` and named in `catalog.json` (`SourceInfo.Icon`, `Logo`, `LogoLight`). The
one product that downloads: the publishers' own pages, all under the raw folder `logos`. It never touches a value.

- Where: the source file's `logo` hint (`from`: the publisher's page; `image`: the image itself; `none`: why not),
  else the source's URL. `LogoPage` reads the page's icons (`rel=icon`, apple-touch, tiles), structured data
  (`og:logo`, JSON-LD `logo`) and logo-like `<img>` (lazy sources first), then `/apple-touch-icon.png` and
  `/favicon.ico`. On a CKAN page also the organisation's image (below).
- Kept: the first candidate in rank order (at most 6 per kind) that `LogoImage` reads (PNG, JPEG, GIF, WebP, ICO,
  safe SVG; 16 px to 1 MiB) and that is about square for an icon (1.34) or not a banner for a logo (8). An icon
  light on transparency is refused; a logo with a light outline is kept with `LogoLight` and drawn with a dark contour
  on light pages (`LogoLightness`: a PNG's edge pixels, an SVG's named fills; interlaced PNGs at 8 and 16 bits only).
- Unchanged sources keep their files (fingerprint: code, each source's id, URL and hint); a failed search keeps the
  previous icon and logo; files no source names are deleted.

Build report: `logo.found` (info, what was kept and from where), `logo.none` (info: nothing usable, or a `none` hint),
`logo.unavailable` (warning: a page or image did not answer; the fingerprint is recorded all the same; `--refresh` tries again).

## Known defects of the sources (2026-12-11)

- data.gov.ro: 173 of 182 organisations link the same placeholder (`base/images/logoinst/logo.jpg`); an image linked
  by two or more organisations is refused. ONRC's own image is linked from the portal while its site is down.
- CMS defaults: WordPress answers `/favicon.ico` with its "W" (not guessed on WordPress pages); an icon whose bytes
  come from two or more hosts (Joomla's, a theme's) is dropped as stock.
- Partner strips: EU, PNRR, Interreg and fund logos sit beside the publisher's own; images whose name or text says so
  rank after the site's own mark (ANOFM, edu.ro).
- roaep.ro shows a reCAPTCHA (hint: prezenta.roaep.ro); www.anpm.ro does not resolve from here (warning); Călărași
  (alitrans.ro), Târgoviște (spmt.ro) and Dej (transurbdej.ro, WordPress) show no icon or logo.
- `gtfs-exporter-stations`: a person's project; no logo by choice (no one's photo).

Adding: nothing for a new source (its URL is read); a `logo` hint when the page is not the publisher's.
