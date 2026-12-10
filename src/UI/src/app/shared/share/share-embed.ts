import { pageUrl } from '../url/embed';

/** What the embedded trend chart (`/embed/chart`) reads from its address. */
export interface ChartEmbedParams {
  readonly place: string;
  readonly dataset: string;
  readonly indicator: string;
}

/** Size of the framed chart in the copyable snippet. */
export const CHART_EMBED_SIZE = { width: '100%', height: '380' } as const;

/** The query string (without `?`) of `/embed/chart`: place, dataset, indicator, in that order. */
export function chartEmbedQuery(params: ChartEmbedParams): string {
  const query = new URLSearchParams();
  query.set('place', params.place);
  query.set('dataset', params.dataset);
  query.set('indicator', params.indicator);
  return query.toString();
}

/** The absolute address of the embedded chart: the document's base (with the language folder), never a fixed host. */
export function chartEmbedUrl(base: string, params: ChartEmbedParams): string {
  return pageUrl(base, 'embed/chart', chartEmbedQuery(params));
}

function attribute(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** The `<iframe>` snippet that frames the chart. `title` is the frame's accessible name; it is escaped. */
export function chartEmbedSnippet(base: string, params: ChartEmbedParams, title: string): string {
  return [
    `<iframe src="${attribute(chartEmbedUrl(base, params))}"`,
    `  title="${attribute(title)}"`,
    `  width="${CHART_EMBED_SIZE.width}" height="${CHART_EMBED_SIZE.height}"`,
    '  style="border:0" loading="lazy"></iframe>',
  ].join('\n');
}

/** The three parameters of `/embed/chart` when all are there; null when one is missing or blank. */
export function readChartParams(raw: {
  readonly place?: string;
  readonly dataset?: string;
  readonly indicator?: string;
}): ChartEmbedParams | null {
  const place = raw.place?.trim();
  const dataset = raw.dataset?.trim();
  const indicator = raw.indicator?.trim();
  return place && dataset && indicator ? { place, dataset, indicator } : null;
}
