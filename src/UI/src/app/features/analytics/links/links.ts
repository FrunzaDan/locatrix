import { formatPeriod } from '../../../core/i18n/format';
import { indicatorKey } from '../../../interfaces/catalog';
import {
  IndicatorLink,
  LinkChange,
  LinkLevel,
  LinkSide,
  LinkWithin,
} from '../../../interfaces/links';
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
 * `holds` (same sign, |partial ρ| ≥ 0.3 and at least half of |ρ|), `weakens` (same sign, only one of the two),
 * `vanishes` (neither, or the opposite sign under 0.3) or `flips` (the opposite sign, |partial ρ| ≥ 0.3). So 0.31 → 0.29
 * weakens: "almost vanishes" needs a real drop.
 */
export type ControlVerdict = 'holds' | 'weakens' | 'vanishes' | 'flips';

export function controlVerdict(rho: number, partialRho: number): ControlVerdict {
  if (!Number.isFinite(partialRho)) {
    return 'vanishes';
  }
  const aboveFloor = Math.abs(partialRho) >= PARTIAL_FLOOR;
  if (Math.sign(partialRho) !== Math.sign(rho)) {
    return aboveFloor ? 'flips' : 'vanishes';
  }
  const aboveHalf = Math.abs(partialRho) >= WEAKEN_SHARE * Math.abs(rho);
  return aboveFloor && aboveHalf ? 'holds' : aboveFloor || aboveHalf ? 'weakens' : 'vanishes';
}

/** "Holds under the size, wealth and age controls": every control tested keeps |partial ρ| ≥ 0.3 with the sign of ρ (a link with no control does not qualify). */
export function survivesControls(link: IndicatorLink): boolean {
  return (
    link.controls.length > 0 &&
    link.controls.every(
      (c) =>
        Math.abs(c.partialRho) >= PARTIAL_FLOOR &&
        Math.sign(c.partialRho) === Math.sign(link.spearmanRho),
    )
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

/** |ρ of the changes| under this size: the link does not show in changes (ADR-0088). */
export const CHANGE_FLOOR = 0.2;

/**
 * What the change test (ADR-0088) says of a link, from ρ and the ρ of the two changes: `together` (same sign,
 * |ρ of changes| ≥ 0.2), `none` (|ρ of changes| under 0.2) or `opposite` (the other sign, |ρ of changes| ≥ 0.2).
 */
export type ChangeVerdict = 'together' | 'none' | 'opposite';

export function changeVerdict(rho: number, changeRho: number): ChangeVerdict {
  if (!Number.isFinite(changeRho) || Math.abs(changeRho) < CHANGE_FLOOR) {
    return 'none';
  }
  return Math.sign(changeRho) === Math.sign(rho) ? 'together' : 'opposite';
}

/** "Moves together in changes": the link has a change test and it shows the link's sign (a link without one does not qualify). */
export function movesTogether(link: IndicatorLink): boolean {
  return !!link.change && changeVerdict(link.spearmanRho, link.change.spearmanRho) === 'together';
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
  /** Only links that move together in changes (ADR-0088); absent: no such filter. */
  readonly change?: boolean;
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
    return (
      (!filter.survive || survivesControls(l)) &&
      (!filter.within || holdsWithin(l.within)) &&
      (!filter.change || movesTogether(l))
    );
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

/**
 * Where a link's change test opens: Correlation 2D with each axis the % change from the change's earlier period to the
 * link's (`xfrom`, `yfrom`, ADR-0030), so the tab shows the same places and the same ρ as the chip.
 */
export function changeLink(link: IndicatorLink, change: LinkChange, level: string): AppLink {
  const base = correlationLink(link, level);
  return {
    commands: base.commands,
    queryParams: { ...base.queryParams, xfrom: change.fromX, yfrom: change.fromY },
  };
}

/** The fixed caveat above the list and in the download. */
export function linksCaveat(): string {
  return $localize`:Caveat above the links list and in its download@@links.panel.caveat:These are associations across places, not causes, and they say nothing about individuals. A link between places can differ inside each larger area; the chips show what is left of it with size, wealth and age held equal, and in how many larger areas it goes the same way.`;
}

/** Which years each pair is compared at, above the list and in the download (ADR-0101). */
export function linksYears(): string {
  return $localize`:Under the caveat of the links list and in its download, which years are compared@@links.panel.yearsRule:Each pair is compared at the closest years for which both figures exist, and the newest of those. Figures about elections are always those of the latest election.`;
}

/** What the list leaves out on purpose, above it and in the download (ADR-0144). */
export function linksSelection(): string {
  return $localize`:Under the caveat of the links list and in its download, which links the list leaves out@@links.panel.selectionRule:Two links that say the same thing are listed once, and a link is left out when size, wealth or age alone explains more than half of it.`;
}

/** How strong a link must be among so many pairs, and which figures are never compared, above the list and in the download (ADR-0145). */
export function linksChance(): string {
  return $localize`:Under the caveat of the links list and in its download, how strong a link must be to be listed and which figures are never compared@@links.panel.chanceRule:With so many pairs compared, some look linked by chance alone. The list keeps only links stronger than chance would be likely to give: the fewer the places, the stronger a link has to be. It also leaves out figures that are the same in more than half of the places. Neither rule applies to election figures, which are compared with only a few others. Population density, narrow age groups and counts from a map drawn by volunteers are not compared at all.`;
}

/** How the verdicts of the controls and of the change test are set, for the download. */
export function linksMethodNotes(appName: string): string[] {
  return [
    linksYears(),
    linksSelection(),
    linksChance(),
    $localize`:CSV note, how the control verdicts are set@@links.panel.csv.verdicts:Control verdicts from the partial ρ given the control: holds (same sign, at least 0.3 and at least half of ρ), weakens (same sign, under 0.3 or under half of ρ, not both), vanishes (under both, or under 0.3 with the opposite sign), flips (opposite sign, at least 0.3).`,
    $localize`:CSV note, how the change test is computed and read (ADR-0088)@@links.panel.csv.change:Change test: each side's % change, (b − a) / a × 100, from the year in change_x_from or change_y_from to the link's year, over the longest span of 3 to 10 years with at least 30 places having all four values and every earlier value above 0; change_spearman_rho is Spearman's ρ of the two changes, computed by ${appName}:app:. Verdicts: together (same sign as ρ, at least 0.2), none (under 0.2), opposite (the other sign, at least 0.2). Empty: no span qualified.`,
  ];
}

/** "2015→2025", or one span per side when the two sides' years differ. */
export function changeSpan(fromX: string, toX: string, fromY: string, toY: string): string {
  const x = `${formatPeriod(fromX)}→${formatPeriod(toX)}`;
  const y = `${formatPeriod(fromY)}→${formatPeriod(toY)}`;
  return x === y ? x : `${x} / ${y}`;
}
