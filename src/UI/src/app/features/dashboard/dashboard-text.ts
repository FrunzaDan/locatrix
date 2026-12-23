import { SourceInfo } from '../../interfaces/catalog';
import { pluralCategory } from '../../core/i18n/locale';
import { formatDelta, formatNumber, formatPeriod, formatUtcDate } from '../../core/i18n/format';
import { recentChangeIcon, relativeDate } from '../../shared/analytics/place-motion';
import { ValueFlag, withFlag } from '../../shared/analytics/flags';
import { Headline } from '../../shared/analytics/insights';
import { RecentChange, RecentChangeKind } from '../../core/stores/whats-new';
import { RecentView } from './dashboard-views';

/** The dashboard's sentences and counts (each in the plural form of the language, i18n ids `@@places.dashboard.*`). */

/** A stat tile's change: "+3.2 % vs 2015". */
function changeSince(delta: string, period: string): string {
  return $localize`:A stat tile's change since an earlier period, e.g. +3.2 % vs 2015@@places.dashboard.changeSince:${delta}:delta: vs ${period}:period:`;
}

/** A stat tile without a change, because the method changed since the period it is compared with (ADR-0106). */
function changeBroken(period: string): string {
  return $localize`:A stat tile without a change over time; period is when the way of measuring changed, e.g. 2012@@seriesBreaks.change.tile:No change given: the method changed in ${period}:period:`;
}

/**
 * A stat tile's line on its change: the compared value's flag follows its period, "+3.2 % vs 2015 (estimated)"; why there
 * is none across a break in the series; empty when there is nothing to compare with.
 */
export function tileChange(h: Headline, compared: ValueFlag | null): string {
  if (h.broken) {
    return changeBroken(formatPeriod(h.broken.period));
  }
  return h.delta === undefined
    ? ''
    : withFlag(
        changeSince(formatDelta(h.delta, h.deltaKind), formatPeriod(h.comparePeriod)),
        compared,
      );
}

/** A growth ranking's subtitle: "Population, change 2014–2024". */
export function changeSubtitle(indicator: string, from: string, to: string): string {
  return $localize`:Subtitle of a ranking by change, e.g. Population, change 2014–2024@@places.dashboard.changeSubtitle:${indicator}:indicator:, change ${from}:from:–${to}:to:`;
}

/** "12 datasets", in the plural form of the language. */
export function datasetCount(value: number): string {
  const n = formatNumber(value);
  switch (pluralCategory(value)) {
    case 'one':
      return $localize`:Number of datasets, plural form one (1)@@places.dashboard.datasetsOne:${n}:count: dataset`;
    case 'few':
      return $localize`:Number of datasets, plural form few (Romanian 0, 2–19; unused in English)@@places.dashboard.datasetsFew:${n}:count: datasets`;
    default:
      return $localize`:Number of datasets, plural form other (English 0, 2+; Romanian 20+)@@places.dashboard.datasetsOther:${n}:count: datasets`;
  }
}

/** "48 indicators", in the plural form of the language. */
export function indicatorCount(value: number): string {
  const n = formatNumber(value);
  switch (pluralCategory(value)) {
    case 'one':
      return $localize`:Number of indicators, plural form one (1)@@places.dashboard.indicatorsOne:${n}:count: indicator`;
    case 'few':
      return $localize`:Number of indicators, plural form few (Romanian 0, 2–19; unused in English)@@places.dashboard.indicatorsFew:${n}:count: indicators`;
    default:
      return $localize`:Number of indicators, plural form other (English 0, 2+; Romanian 20+)@@places.dashboard.indicatorsOther:${n}:count: indicators`;
  }
}

/** "3,181 municipalities (UAT)": a number of places (never 1) and a configured plural label, in the language's form. */
export function labelledCount(value: number, noun: string): string {
  const n = formatNumber(value);
  switch (pluralCategory(value)) {
    case 'few':
      return $localize`:Number of places of a level, plural form few (Romanian 0, 2–19); noun is the level's plural@@places.dashboard.placesFew:${n}:count: ${noun}:noun:`;
    default:
      return $localize`:Number of places of a level, plural form other (Romanian 20+, with de), e.g. 42 counties@@places.dashboard.placesOther:${n}:count: ${noun}:noun:`;
  }
}

export const CHANGE_WORDS: Record<RecentChangeKind, string> = {
  added: $localize`:Recently changed card, what happened to a dataset or map layer, first published@@whatsNew.dashboard.added:Added`,
  changed: $localize`:Recently changed card, what happened to a dataset or map layer, its values or features changed@@whatsNew.dashboard.changed:New version`,
  removed: $localize`:Recently changed card, what happened to a dataset or map layer, no longer published@@whatsNew.dashboard.removed:Removed`,
  current: $localize`:Recently changed card, the date its current version was published (no record of what came before)@@whatsNew.dashboard.current:Current version`,
};

export function recentView(c: RecentChange, sources: readonly SourceInfo[]): RecentView {
  const overlay = c.kind === 'overlay';
  return {
    key: `${c.kind}/${c.id}`,
    title: c.title,
    kind: overlay
      ? $localize`:Recently changed card, marks a map layer (not a dataset)@@whatsNew.dashboard.mapLayer:Map layer`
      : null,
    change: CHANGE_WORDS[c.change],
    icon: recentChangeIcon(c.change),
    ago: relativeDate(c.date, new Date()),
    date: formatUtcDate(c.date),
    iso: c.date,
    link: !c.listed ? null : overlay ? ['/gods-eye'] : ['/datasets', c.id],
    query: c.listed && overlay ? { overlays: c.id } : null,
    sources,
  };
}

/** "Counties: 4 of 5 datasets": how many of a category's datasets have values at a level. */
export function levelCoverage(level: string, have: number, total: number): string {
  return $localize`:A category tile's coverage of a level, the number of its datasets that have values at a level@@dashboard.categories.levelCoverage:${level}:level:: ${formatNumber(have)}:have: of ${formatNumber(total)}:total: datasets`;
}

/** A movers card's subtitle: "Change 2023–2024 (computed)". */
export function computedChangeSubtitle(from: string, to: string): string {
  return $localize`:Subtitle of a biggest-movers card, % change between two periods computed by Clar, e.g. Change 2023–2024 (computed)@@dashboard.movers.subtitle:Change ${from}:from:–${to}:to: (computed)`;
}

/** The places a movers card left out, in words; empty when none. */
export function leftOutText(missing: number, nonPositiveBase: number): string {
  const parts = [
    missing > 0
      ? $localize`:Biggest movers, places left out for lacking a value in one of the two periods@@dashboard.movers.leftOutMissing:${formatNumber(missing)}:count: without a value in both periods`
      : '',
    nonPositiveBase > 0
      ? $localize`:Biggest movers, places left out because the earlier value is 0 or below, where a percentage has no meaning@@dashboard.movers.leftOutBase:${formatNumber(nonPositiveBase)}:count: with an earlier value of 0 or below`
      : '',
  ].filter((p) => p !== '');
  return parts.length > 0
    ? $localize`:Biggest movers, which places were left out of the comparison; reasons is a list@@dashboard.movers.leftOut:Left out: ${parts.join('; ')}:reasons:.`
    : '';
}

/** "Map: Highest GDP per inhabitant": a ranking card's link to the map. */
export function mapLinkLabel(title: string): string {
  return $localize`:Accessible name of a ranking card's link to the map; title is the card's title@@places.dashboard.mapLinkLabel:Map: ${title}:title:`;
}
