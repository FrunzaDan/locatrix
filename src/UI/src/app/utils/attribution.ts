import { DatasetInfo, Licence, OverlayInfo, SourceInfo } from '../interfaces/catalog';

/**
 * Map attribution (MapLibre renders it as HTML) for data under its own licence (ADR-0018): each source's attribution
 * linked to its page, then the licence linked to its text. ODbL asks for "© OpenStreetMap contributors" linking the
 * copyright page wherever the data is shown.
 */
export function licensedAttribution(licence: Licence, sources: readonly SourceInfo[]): string {
  return [...sources.map((s) => link(s.url, s.attribution)), link(licence.url, licence.name)].join(
    ' · ',
  );
}

/** The sources of an artifact under its own licence that impose it (same licence id), else all of them. */
export function licensingSources(licence: Licence, sources: readonly SourceInfo[]): SourceInfo[] {
  const own = sources.filter((s) => s.licence.id === licence.id);
  return own.length > 0 ? own : [...sources];
}

function link(url: string, text: string): string {
  return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`;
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
