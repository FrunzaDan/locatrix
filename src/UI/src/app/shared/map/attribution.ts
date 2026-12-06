import { DatasetInfo, Licence, OverlayInfo, SourceInfo } from '../../interfaces/catalog';

/**
 * Map attribution (MapLibre renders it as HTML) for data under its own licence (ADR-0018): each source's attribution
 * linked to its page, then the licence linked to its text. ODbL asks for "© OpenStreetMap contributors" linking the
 * copyright page wherever the data is shown.
 */
export function licensedAttribution(licence: Licence, sources: readonly SourceInfo[]): string {
  return [
    ...sources.map((s) => newTabLink(s.url, s.attribution)),
    newTabLink(licence.url, licence.name),
  ].join(' · ');
}

/** The sources of an artifact under its own licence that impose it (same licence id), else all of them. */
export function licensingSources(licence: Licence, sources: readonly SourceInfo[]): SourceInfo[] {
  const own = sources.filter((s) => s.licence.id === licence.id);
  return own.length > 0 ? own : [...sources];
}

/** What a link that opens a new tab says to screen readers (WCAG 3.2.5); `lx-new-tab-link` uses it too. */
export const NEW_TAB_NOTE = $localize`:Screen-reader text after a link that opens a new tab@@datasets.attribution.newTab:(opens in a new tab)`;

/**
 * A link that opens a new tab, as HTML (for MapLibre's attribution, which keeps only plain HTML: no SVG, no
 * style). Like `a[lxNewTab]`: the `lx-new-tab-icon` class (`styles.scss`) draws the open_in_new icon for sighted
 * users and screen readers hear `NEW_TAB_NOTE`.
 */
export function newTabLink(url: string, text: string): string {
  return (
    `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(text)}` +
    `<span class="lx-new-tab-icon" aria-hidden="true"></span>` +
    `<span class="lx-visually-hidden"> ${NEW_TAB_NOTE}</span></a>`
  );
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * The map attribution of a base layer (boundaries) plus that of each shown dataset or overlay with its own licence;
 * empty parts and repeats are left out. `sourcesOf` resolves source ids from the catalog.
 */
export function mapAttribution(
  base: string,
  shown: readonly (DatasetInfo | OverlayInfo | null | undefined)[],
  sourcesOf: (ids: readonly string[]) => readonly SourceInfo[],
): string {
  const parts = [
    base,
    ...shown.map((a) =>
      a?.licence
        ? licensedAttribution(a.licence, licensingSources(a.licence, sourcesOf(a.sourceIds)))
        : '',
    ),
  ];
  return [...new Set(parts.filter((p) => p.length > 0))].join(' · ');
}
