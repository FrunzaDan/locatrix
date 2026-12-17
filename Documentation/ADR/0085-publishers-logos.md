# ADR-0085: Publishers' logos beside their sources

**Status:** Proposed (owner, 2026-12-11: "try as much as you can to also fetch (eventually store) the logo from all
the sources, if you can find one. it might be png jpeg svg ico etc"; "if there are white on white cases, cast a dark
shadow, or contour, how it looks better").

## Context
- The About page and each dataset page name 96 sources by text only; a publisher's mark is the fastest way to tell
  INS from ANAF or one city's transport company from another.
- Sources rarely link their publisher's image: a data portal's page shows the portal's, data.gov.ro gives 173 of 182
  organisations one placeholder, and many headers draw a white logo for a dark bar that vanishes on a light page.

## Decision
- A `logos` step (Products/Logos, phase Content) finds, for each source, an icon (about square, small) and a logo,
  from the source file's `logo` hint (`from` a page, an `image`, or `none` with the reason) or the source's URL, and
  publishes them content-addressed as `logos/<hash>.<ext>`. `SourceInfo` gains optional `icon`, `logo`, `logoLight`
  (additive, ADR-0070; the hint itself is never published).
- Only images: PNG, JPEG, GIF, WebP, ICO and SVG without scripts, external references or event handlers; at most
  1 MiB. Placeholders, CMS defaults and partner strips (EU funds) are refused or ranked last; every refusal is a note
  on the source's `logo.*` issue in the build report.
- White on white: a logo light on transparency (a quarter of a PNG's outline, or 60 % of an SVG's named fills) is
  kept and flagged `logoLight`; the web app draws it with a 1 px dark contour (four CSS drop-shadows) in the light
  theme and plain in the dark one. Compared on
  2026-12-11 with a soft contour, a shadow and a dark plate: the crisp contour kept thin white type readable without
  changing the mark. A light icon is refused (at 16 px a contour is the whole icon).
- No person's picture: a source run by a person gets `none`.
- Web: `lx-source-logo` shows the logo (or the icon) beside the publisher's name, decorative (`alt=""`), lazy, in a fixed 24 px tall box so rows do not shift as logos load.

## Consequences
- 90 of 96 sources have an icon or a logo (2026-12-11); the logos of 25 carry `logoLight`; 98 files, 3.8 MB in the bundle.
- Logos are the publishers' trademarks and emblems, shown only to identify the publisher beside its credit, never
  altered or recoloured (the contour is drawn around it). Owner item: state emblems (the government's seal, Law
  102/1992) appear inside some ministries' logos; their use beside the ministry's own name is assumed acceptable.
- A site that changes its logo is noticed only when its source's URL or hint changes, or with `--force --refresh`.

## Amendments
- **2026-12-17, leftovers: a dark plate instead of the contour.** The 1 px contour smeared thin white type at the
  24 px the app draws logos (SITUR's "Direcția Generală Turism" was unreadable). All 16 `logoLight` files were drawn
  both ways in headless Chromium at 24 px: the plate read better for every one (ANM, CNAIR, MF, SITUR and the
  Focșani and Timișoara companies most). A light logo now sits on a `#191919` plate (2 px × 4 px padding, 4 px
  corners) in the light theme, plain in the dark one; the logo keeps its 24 px, the padding is kept in both themes.
  The mark is still neither altered nor recoloured: the plate is what the publishers drew it for (a dark header).
- **2026-12-17, leftovers: icons in every credit line.** `lx-source-attribution` (the credit line under data on place
  pages, Explore, God's Eye, every Analytics tab, embeds) draws each source's 16 px icon before its credit, decorative;
  a source with a logo but no icon draws nothing there (a logo at 16 px is unreadable).
