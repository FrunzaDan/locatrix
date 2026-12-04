import { exploreQuery, ExploreView } from './explore-url-state';
import { ValueViewParams } from './value-view-url';

/** What a link between Explore and the embedded map carries: Explore's view and the value view's parameters. */
export type EmbedParams = ExploreView & { readonly [K in keyof ValueViewParams]: string | null };

/** The query string (without `?`) of the parameters that are set, in a fixed order. */
export function embedQueryString(
  params: Partial<Record<keyof EmbedParams, string | null>>,
): string {
  const query = new URLSearchParams();
  const full = {
    ...exploreQuery({
      dataset: params.dataset ?? null,
      indicator: params.indicator ?? null,
      level: params.level ?? null,
      period: params.period ?? null,
      place: params.place ?? null,
    }),
    values: params.values ?? null,
    from: params.from ?? null,
    pop: params.pop ?? null,
  };
  for (const [key, value] of Object.entries(full)) {
    if (value) {
      query.set(key, value);
    }
  }
  return query.toString();
}

/**
 * An absolute URL of a page of the app: `base` is the document's base URI (`document.baseURI`, with the language
 * folder), `path` is relative to it (`explore`, `embed/map`).
 */
export function pageUrl(base: string, path: string, query = ''): string {
  const url = new URL(path, base);
  url.search = query;
  return url.href;
}

/** Size of the framed map in the copyable snippet. */
export const EMBED_SIZE = { width: '100%', height: '520' } as const;

/**
 * The `<iframe>` snippet that frames the embedded map: the current origin and base href, never a fixed host. `title`
 * is the frame's accessible name (a frame needs one); it is escaped for the attribute.
 */
export function embedSnippet(base: string, query: string, title: string): string {
  const attr = (text: string) =>
    text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return [
    `<iframe src="${attr(pageUrl(base, 'embed/map', query))}"`,
    `  title="${attr(title)}"`,
    `  width="${EMBED_SIZE.width}" height="${EMBED_SIZE.height}"`,
    '  style="border:0" loading="lazy"></iframe>',
  ].join('\n');
}
