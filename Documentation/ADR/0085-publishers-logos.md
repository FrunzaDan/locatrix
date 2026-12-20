# ADR-0085: Publishers' logos beside their sources

**Status:** Accepted (owner, 2026-12-17); proposed (owner, 2026-12-11; dark plate and credit-line icons 2026-12-17).

## Decision
- A `logos` step (Products/Logos, phase Content) finds, for each source, an icon (about square, small) and a logo,
  from the source file's `logo` hint (`from` a page, an `image`, or `none` with the reason) or the source's URL, and
  publishes them content-addressed as `logos/<hash>.<ext>`. `SourceInfo` gains optional `icon`, `logo`, `logoLight`;
  the hint is never published.
- Only images: PNG, JPEG, GIF, WebP, ICO and SVG without scripts, external references or event handlers; at most
  1 MiB. Placeholders, CMS defaults and partner strips (EU funds) are refused or ranked last; every refusal is a note
  on the source's `logo.*` issue in the build report. No person's picture: a source run by a person gets `none`.
- A logo light on transparency is flagged `logoLight` and drawn on a `#191919` plate in the light theme, plain in the
  dark one. A light icon is refused.
- Logos are shown only to identify the publisher beside its credit, never altered or recoloured.
- Web: `lx-source-logo` beside the publisher's name (decorative, lazy, fixed 24 px tall box);
  `lx-source-attribution` draws each source's 16 px icon before its credit (a logo is never shrunk to 16 px).
- A site that changes its logo is noticed only when its source's URL or hint changes, or with `--force --refresh`.
