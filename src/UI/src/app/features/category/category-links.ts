import { indicatorKey } from '../../interfaces/catalog';
import { IndicatorLink, LinkSide, LinksArtifact } from '../../interfaces/links';
import { AppLink } from '../../shared/url/app-links';

/**
 * "Links found" on a category's page (UX wave 3, ADR-0079): the strongest links of the build's `links.json` (ADR-0058)
 * between an indicator of this category and one of another category. Associations across places, never causes; never
 * ranked or coloured. A pair the guardrails forbid (justice × civic or identity, `isForbiddenPair`) is never shown,
 * even if a file held one.
 */

/** At most this many links on the page. */
export const CATEGORY_LINKS = 6;
/** At most this many links with the same other category, so one neighbour does not fill the list. */
export const LINKS_PER_OTHER = 2;

/** One link as the page shows it: this category's side first. */
export interface CategoryLink {
  readonly link: IndicatorLink;
  readonly level: string;
  /** The side in this category (or its sub-categories). */
  readonly own: LinkSide;
  /** The side in another category. */
  readonly other: LinkSide;
  readonly otherCategory: string;
}

export interface CategoryLinksInput {
  readonly countryCode: string;
  /** The category of a dataset; null for a dataset the catalog does not list (its links are skipped). */
  readonly categoryOf: (datasetId: string) => string | null;
  /** The category and its sub-categories. */
  readonly scope: readonly string[];
  /** True when the two sides may never be shown together (`isForbiddenPair` on their indicators). */
  readonly forbidden: (a: LinkSide, b: LinkSide) => boolean;
  readonly max?: number;
  readonly perOther?: number;
}

/**
 * The strongest links between this category and another, over every level of the country: |ρ| first, then more
 * places, then the file's order; at most {@link LINKS_PER_OTHER} per other category and {@link CATEGORY_LINKS} in all.
 * Two indicators linked at several periods (two elections) show once per level, at their strongest: the list names no
 * periods.
 * A link inside the scope (a category and its own sub-category) is not "another category" and is left out.
 */
export function categoryLinks(
  artifact: LinksArtifact | undefined,
  input: CategoryLinksInput,
): CategoryLink[] {
  if (!artifact) {
    return [];
  }
  const scope = new Set(input.scope);
  const candidates: CategoryLink[] = [];
  for (const level of artifact.levels) {
    if (level.countryCode !== input.countryCode) {
      continue;
    }
    for (const link of level.links) {
      const x = input.categoryOf(link.x.datasetId);
      const y = input.categoryOf(link.y.datasetId);
      if (!x || !y || scope.has(x) === scope.has(y) || input.forbidden(link.x, link.y)) {
        continue;
      }
      const ownIsX = scope.has(x);
      candidates.push({
        link,
        level: level.level,
        own: ownIsX ? link.x : link.y,
        other: ownIsX ? link.y : link.x,
        otherCategory: ownIsX ? y : x,
      });
    }
  }
  const sorted = candidates
    .map((c, index) => ({ c, index }))
    .sort(
      (a, b) =>
        Math.abs(b.c.link.spearmanRho) - Math.abs(a.c.link.spearmanRho) ||
        b.c.link.n - a.c.link.n ||
        a.index - b.index,
    )
    .map((e) => e.c);
  const max = input.max ?? CATEGORY_LINKS;
  const perOther = input.perOther ?? LINKS_PER_OTHER;
  const picked: CategoryLink[] = [];
  const counts = new Map<string, number>();
  const pairs = new Set<string>();
  for (const c of sorted) {
    if (picked.length >= max) {
      break;
    }
    const count = counts.get(c.otherCategory) ?? 0;
    const pair = [c.level, indicatorKey(c.own), indicatorKey(c.other)].join('|');
    if (count < perOther && !pairs.has(pair)) {
      pairs.add(pair);
      counts.set(c.otherCategory, count + 1);
      picked.push(c);
    }
  }
  return picked;
}

/**
 * Where a link opens: Analytics → Correlation 2D with this category's side as X, the other as Y, both periods and the
 * level (`tab=correlation&x&xperiod&y&yperiod&level`, the URL the Links tab opens).
 */
export function correlationLink(link: CategoryLink): AppLink {
  return {
    commands: ['/analytics'],
    queryParams: {
      tab: 'correlation',
      x: indicatorKey({ datasetId: link.own.datasetId, indicatorId: link.own.indicatorId }),
      xperiod: link.own.period,
      y: indicatorKey({ datasetId: link.other.datasetId, indicatorId: link.other.indicatorId }),
      yperiod: link.other.period,
      level: link.level,
    },
  };
}

/** The Analytics "Links found" tab filtered on the category and its sub-categories (`tab=links&lcat=a,b`). */
export function allLinksLink(scope: readonly string[]): AppLink {
  return { commands: ['/analytics'], queryParams: { tab: 'links', lcat: scope.join(',') } };
}
