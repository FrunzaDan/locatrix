import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { BoxOverlap } from '../../../shared/analytics/groups';

/** The Groups tab's words (wave 19, agent G; translation area `groups`). Every one is built from computed values only. */

export const GROUPING_LABELS = {
  size: $localize`:Grouping option; the places split into five bands of equal count by population@@groups.panel.bySize:Population size band (fifths)`,
  urban: $localize`:Grouping option; towns and cities against communes@@groups.panel.byUrban:Urban or rural`,
};

/** "County (the place's own)": the region grouping, named after the parent level. */
export function regionLabel(level: string): string {
  return $localize`:Grouping option; the places grouped by the larger place they are in; level such as County@@groups.panel.byRegion:${level}:level: (the one each place is in)`;
}

export const URBAN_LABEL = $localize`:Name of the group of urban places (towns and cities)@@groups.panel.urban:Urban`;
export const RURAL_LABEL = $localize`:Name of the group of rural places (communes)@@groups.panel.rural:Rural`;
export const OTHER_LABEL = $localize`:Name of the group that collects the categories with fewer than five places@@groups.panel.other:Other`;
export const AS_PUBLISHED = $localize`:Values option; the values as the source published them@@groups.panel.asPublished:As published`;
export const COUNT_SHORT = $localize`:Short label of the number of places in a group, before the number, as in n 42@@groups.panel.countShort:n`;

/** Position words of a group's box against the largest group's (computed, never an effect). */
export function overlapText(overlap: BoxOverlap): string {
  switch (overlap) {
    case 'same':
      return $localize`:Table cell; this group is the largest, the one the others are compared with@@groups.panel.overlapSame:Largest group`;
    case 'overlap':
      return $localize`:Table cell; the middle halves of this group and the largest group share some values@@groups.panel.overlapYes:Boxes overlap`;
    case 'above':
      return $localize`:Table cell; this group's middle half is wholly above the largest group's@@groups.panel.overlapAbove:Boxes apart: this one higher`;
    case 'below':
      return $localize`:Table cell; this group's middle half is wholly below the largest group's@@groups.panel.overlapBelow:Boxes apart: this one lower`;
  }
}

/** "Size band 2 of 5: 1,200–2,400" for a column of the within table. */
export function bandLabel(band: number, count: number, from: number, to: number): string {
  const i = formatNumber(band + 1);
  const n = formatNumber(count);
  const low = formatNumber(from);
  const high = formatNumber(to);
  return $localize`:Column of the table of medians within each size band; i of n, then the smallest and largest population in it@@groups.panel.bandColumn:Band ${i}:i: of ${n}:n: (${low}:from:–${high}:to:)`;
}

export function ecologicalNote(level: string): string {
  return $localize`:Caveat of the Groups tab; level such as municipality@@groups.panel.ecological:Each dot is a ${level}:level:, not a person: the groups describe places, not the people who live or vote there (ecological fallacy).`;
}

export const NO_EFFECT_NOTE = $localize`:Caveat of the Groups tab@@groups.panel.noEffect:A difference between groups does not show that the grouping causes it: size, region and other things differ between the groups too.`;
export const ORDER_NOTE = $localize`:Caveat of the Groups tab; groups are never ranked by their values@@groups.panel.order:Groups are listed by their number of places, largest first, never by their values.`;

export const SIZE_ORDER_NOTE = $localize`:Caveat of the Groups tab when the groups are population size bands@@groups.panel.orderSize:Size bands are listed by population, from the smallest places to the largest, never by their values.`;

export function foldedNote(groups: number, places: string): string {
  const n = formatNumber(groups);
  return $localize`:Note; categories with fewer than five places are shown together; places such as 12 municipalities@@groups.panel.folded:Categories with fewer than 5 places each, shown together as “Other”: ${n}:n: (${places}:places:).`;
}

export function ungroupedNote(places: string, why: string): string {
  return $localize`:Note; places with a value but no group are left out; places such as 3 municipalities, why is a reason@@groups.panel.ungrouped:Left out, no group: ${places}:places: (${why}:why:).`;
}

export const NO_PARENT = $localize`:Reason places have no group; they are in no larger place of the level@@groups.panel.noParent:in no larger place`;
export const NO_POPULATION = $localize`:Reason places have no group or size band; no population is published for them@@groups.panel.noPopulation:no population published`;
export const NO_URBAN = $localize`:Reason places have no group; the register does not say whether they are urban@@groups.panel.noUrban:not marked urban or rural`;

export function noCategory(name: string, period: string): string {
  return $localize`:Reason places have no group; they have no value of the grouping indicator; name and period of it@@groups.panel.noCategory:no value of ${name}:name: for ${period}:period:`;
}

export function gapsNote(places: string, labels: string): string {
  return $localize`:Note; places whose value is a coverage gap are left out; labels are the source's words@@groups.panel.gaps:Left out, not a measurement (${labels}:labels:): ${places}:places:.`;
}

/** The note of the size bands: what population, which period, and how it relates to the value's period. */
export function sizeNote(
  name: string,
  period: string,
  valuePeriod: string,
  earlier: boolean,
  later: boolean,
): string {
  const p = formatPeriod(period);
  const v = formatPeriod(valuePeriod);
  if (later) {
    return $localize`:Note on size bands when no population is published in or before the value's year; p is the population's period, v the value's@@groups.panel.sizeLater:Size bands: fifths of the places shown by ${name}:name: (${p}:p:, the earliest published: none for ${v}:v: or before).`;
  }
  if (earlier) {
    return $localize`:Note on size bands when the population is of an earlier year; p is the population's period, v the value's@@groups.panel.sizeEarlier:Size bands: fifths of the places shown by ${name}:name: (${p}:p:, the latest before ${v}:v:).`;
  }
  return $localize`:Note on size bands; p is the population's period@@groups.panel.sizeSame:Size bands: fifths of the places shown by ${name}:name: (${p}:p:).`;
}

export function noSizeNote(places: string): string {
  return $localize`:Note; places without a population are left out of the size bands; places such as 3 municipalities@@groups.panel.noSize:Left out of the size bands, no population: ${places}:places:.`;
}

export function withinUnavailable(reason: 'size' | 'population', level: string): string {
  return reason === 'size'
    ? $localize`:Why the within-size-band comparison is off; the groups are size bands already@@groups.panel.withinIsSize:The groups are size bands already.`
    : $localize`:Why the within-size-band comparison is off; level such as municipality@@groups.panel.withinNoPopulation:No population is published by ${level}:level:.`;
}

export function capitaUnavailable(level: string): string {
  return $localize`:Why per inhabitant is off; level such as municipality@@groups.panel.capitaOff:Per inhabitant is offered for totals that have a population by ${level}:level:.`;
}

export function periodNotice(
  name: string,
  level: string,
  rejected: string,
  shown: string | null,
): string {
  if (shown) {
    const period = formatPeriod(shown);
    return $localize`:Notice; the period of the link has no values, another is shown; level such as county@@groups.panel.periodShowing:${name}:indicator: has no ${level}:level: values for “${rejected}:rejected:”; showing ${period}:shown: instead.`;
  }
  return $localize`:Notice; the period of the link has no values; level such as county@@groups.panel.periodMissing:${name}:indicator: has no ${level}:level: values for “${rejected}:rejected:”.`;
}

export const INDICATOR_NOUN = $localize`:Noun in the notice that a link's indicator is not available@@groups.panel.indicatorNoun:indicator`;
export const LEVEL_NOUN = $localize`:Noun in the notice that a link's level of places is not available@@groups.panel.levelNoun:level of places`;
export const GROUPING_NOUN = $localize`:Noun in the notice that a link's grouping is not available@@groups.panel.groupingNoun:grouping`;
export const GROUPING_PERIOD_NOUN = $localize`:Noun in the notice that a link's period of the grouping is not available@@groups.panel.groupingPeriodNoun:period of the grouping`;
export const VALUES_NOUN = $localize`:Noun in the notice that a link's values setting is not available@@groups.panel.valuesNoun:values setting`;
export const WITHIN_NOUN = $localize`:Noun in the notice that a link's within-size-band setting is not available@@groups.panel.withinNoun:within-size-band setting`;

export function capitaNotice(reason: string): string {
  return $localize`:Notice; the link asks for values per inhabitant, which is not possible; reason is a sentence@@groups.panel.capitaNotice:Values per inhabitant cannot be shown. ${reason}:reason: Showing the values as published.`;
}

export function withinNotice(reason: string): string {
  return $localize`:Notice; the link asks to compare within the same size band, which is not possible; reason is a sentence@@groups.panel.withinNotice:The comparison within the same size band is not shown. ${reason}:reason:`;
}

export function overlapChip(overlapping: number, others: number): string {
  const a = formatNumber(overlapping);
  const b = formatNumber(others);
  return $localize`:Stat chip value; how many of the other groups have a box overlapping the largest group's, as 4 of 6@@groups.panel.overlapCount:${a}:a: of ${b}:b:`;
}
