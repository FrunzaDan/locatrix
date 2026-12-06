import { indicatorKey } from '../../../interfaces/catalog';
import { IndicatorLink, LinkLevel, LinkSide, LinkWithin } from '../../../interfaces/links';
import { AppLink } from '../../../shared/url/app-links';

/**
 * Pure helpers of the Analytics "Links found" tab (ADR-0058): what each control did to a link, the two filters, the
 * sorts and the counts line. Findings about places, never causes; nothing here says better or worse.
 */

/** A partial ρ under this size (absolute) no longer carries the link. */
export const PARTIAL_FLOOR = 0.3;
/** A partial ρ below this share of |ρ| (but above the floor) is "weakened". */
export const WEAKEN_SHARE = 0.5;
/** The share of parent places a sign must hold in. */
export const WITHIN_SHARE = 2 / 3;

/**
 * What one control did to a link, from ρ and the partial ρ under that control:
 * `holds` (same sign, |partial ρ| ≥ 0.3 and at least half of |ρ|), `weakens` (same sign, |partial ρ| ≥ 0.3 but under
 * half of |ρ|), `vanishes` (|partial ρ| under 0.3) or `flips` (the opposite sign, |partial ρ| ≥ 0.3).
 */
export type ControlVerdict = 'holds' | 'weakens' | 'vanishes' | 'flips';

export function controlVerdict(rho: number, partialRho: number): ControlVerdict {
  const size = Math.abs(partialRho);
  if (!Number.isFinite(partialRho) || size < PARTIAL_FLOOR) {
    return 'vanishes';
  }
  if (Math.sign(partialRho) !== Math.sign(rho)) {
    return 'flips';
  }
  return size >= WEAKEN_SHARE * Math.abs(rho) ? 'holds' : 'weakens';
}

/** "Holds under the size and wealth controls": every control keeps |partial ρ| ≥ 0.3 with the sign of ρ (a link with no control does not qualify). */
export function survivesControls(link: IndicatorLink): boolean {
  return (
    link.controls.length > 0 &&
    link.controls.every((c) => {
      const verdict = controlVerdict(link.spearmanRho, c.partialRho);
      return verdict === 'holds' || verdict === 'weakens';
    })
  );
}

/** "Same sign in most parent places": more places with the sign of r than against it, and at least two thirds of them. */
export function holdsWithin(within: LinkWithin | undefined): boolean {
  return (
    !!within &&
    within.groups > 0 &&
    within.sameSign > within.oppositeSign &&
    within.sameSign >= WITHIN_SHARE * within.groups
  );
}

export type LinksSort = 'rho' | 'partial' | 'n';
export const LINKS_SORTS: readonly LinksSort[] = ['rho', 'partial', 'n'];

/** The sort a URL value names; anything else: null (the default, |ρ|). */
export function parseSort(text: string | null | undefined): LinksSort | null {
  return LINKS_SORTS.find((s) => s === text) ?? null;
}

/** The smallest |partial ρ| over the controls (the link's weakest showing); no control: |ρ| is not claimed, 0. */
export function weakestPartial(link: IndicatorLink): number {
  return link.controls.length === 0
    ? 0
    : Math.min(...link.controls.map((c) => Math.abs(c.partialRho)));
}

/** The links in the order asked, strongest first; ties keep the file's order. */
export function sortLinks(links: readonly IndicatorLink[], sort: LinksSort): IndicatorLink[] {
  const key = (l: IndicatorLink): number =>
    sort === 'n' ? l.n : sort === 'partial' ? weakestPartial(l) : Math.abs(l.spearmanRho);
  return links
    .map((link, index) => ({ link, index }))
    .sort((a, b) => key(b.link) - key(a.link) || a.index - b.index)
    .map((e) => e.link);
}

export interface LinksFilter {
  /** Dataset ids of each category chosen; null: every category. */
  readonly categoryOf: (datasetId: string) => string | null;
  readonly categories: readonly string[] | null;
  readonly survive: boolean;
  readonly within: boolean;
}

export function filterLinks(links: readonly IndicatorLink[], filter: LinksFilter): IndicatorLink[] {
  return links.filter((l) => {
    if (filter.categories) {
      const x = filter.categoryOf(l.x.datasetId);
      const y = filter.categoryOf(l.y.datasetId);
      if (!(x && filter.categories.includes(x)) && !(y && filter.categories.includes(y))) {
        return false;
      }
    }
    return (!filter.survive || survivesControls(l)) && (!filter.within || holdsWithin(l.within));
  });
}

/** The levels of the file in the country's own order (coarsest first); levels the order does not know follow. */
export function orderedLevels(
  levels: readonly LinkLevel[],
  countryCode: string,
  order: readonly string[],
): LinkLevel[] {
  const rank = (id: string): number => {
    const at = order.indexOf(id);
    return at < 0 ? order.length : at;
  };
  return levels
    .filter((l) => l.countryCode === countryCode)
    .map((level, index) => ({ level, index }))
    .sort((a, b) => rank(a.level.level) - rank(b.level.level) || a.index - b.index)
    .map((e) => e.level);
}

/**
 * Where a link opens in the correlation tabs: 2D with its X, Y and level, or 3D with the control as Z
 * (`tab=correlation&x&xperiod&y&yperiod&level`, `tab=correlation3d` adds `z&zperiod`).
 */
export function correlationLink(
  link: IndicatorLink,
  level: string,
  control?: LinkSide | null,
): AppLink {
  const queryParams: Record<string, string> = {
    tab: control ? 'correlation3d' : 'correlation',
    x: indicatorKey({ datasetId: link.x.datasetId, indicatorId: link.x.indicatorId }),
    xperiod: link.x.period,
    y: indicatorKey({ datasetId: link.y.datasetId, indicatorId: link.y.indicatorId }),
    yperiod: link.y.period,
    level,
  };
  if (control) {
    queryParams['z'] = indicatorKey({
      datasetId: control.datasetId,
      indicatorId: control.indicatorId,
    });
    queryParams['zperiod'] = control.period;
  }
  return { commands: ['/analytics'], queryParams };
}
