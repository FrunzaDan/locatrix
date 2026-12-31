import { formatNumber } from '../../../core/i18n/format';

/**
 * The matched-neighbour reading's words (relations wave, agent G; translation area `groupsMatch`). Every one is built
 * from computed values only; no word of effect or of rank.
 */

export function matchUnavailable(reason: 'size' | 'region' | 'population', level: string): string {
  switch (reason) {
    case 'size':
      return $localize`:Why the similar-places comparison is off; the groups are size bands already@@groupsMatch.offSize:The groups are size bands already.`;
    case 'region':
      return $localize`:Why the similar-places comparison is off; the groups are the places' parents already@@groupsMatch.offRegion:The groups are the larger places already, so no larger place holds places of another group.`;
    case 'population':
      return $localize`:Why the similar-places comparison is off; level such as municipality@@groupsMatch.offPopulation:No population is published by ${level}:level:.`;
  }
}

export const MATCH_NOUN = $localize`:Noun in the notice that a link's similar-places setting is not available@@groupsMatch.noun:similar-places setting`;

export function matchNotice(reason: string): string {
  return $localize`:Notice; the link asks to compare with similar places nearby, which is not possible; reason is a sentence@@groupsMatch.notice:The comparison with similar places nearby is not shown. ${reason}:reason:`;
}

export function referenceNote(parent: string, withParents: boolean): string {
  return withParents
    ? $localize`:Note of the similar-places comparison; parent such as county@@groupsMatch.howParents:Each place is compared with the median of the places in the same ${parent}:parent: and the same population fifth that are in other groups; with fewer than 3 such places it has no difference.`
    : $localize`:Note of the similar-places comparison; no larger place has enough places to match within@@groupsMatch.howNoParents:Each place is compared with the median of the places in the same population fifth that are in other groups (this level has no larger place with enough places to match within); with fewer than 3 such places it has no difference.`;
}

export const MATCH_PLACES_NOTE = $localize`:Note of the similar-places comparison@@groupsMatch.places:The differences describe places, not the people in them, and do not show that the grouping causes them: other things differ between neighbouring places too.`;

export function withoutNote(places: string): string {
  return $localize`:Note; places with no difference for lack of enough similar places or of a population; places such as 12 municipalities@@groupsMatch.without:No difference for lack of at least 3 similar places or of a population: ${places}:places:.`;
}

export const MATCH_HEADING = $localize`:Heading of the similar-places table@@groupsMatch.heading:Compared with similar places nearby`;
export const MATCH_INTRO = $localize`:Under the heading of the similar-places table; the difference is the place's value minus the median of its similar places in other groups@@groupsMatch.intro:Each place's value minus the median of the places like it (same larger place, same population fifth) in other groups. A line at 0 marks no difference.`;
export const MATCH_CHECKBOX = $localize`:Switch that compares each place with similar places nearby@@groupsMatch.switch:Compare with similar places nearby`;
export const MATCH_ZERO = $localize`:Label of the zero line of the similar-places chart@@groupsMatch.zero:0 = same as similar places`;

export function aboveText(share: number | null): string {
  return share === null
    ? formatNumber(null)
    : $localize`:Table cell; the share of a group's places above their similar places, as 62%@@groupsMatch.share:${formatNumber(Math.round(share * 100))}:percent:%`;
}

/** "7 of 12 counties": `places` is the count with its level noun, as the catalog words it ("12 counties"). */
export function parentsText(higher: number, parents: number, places: string): string {
  if (parents === 0) {
    return formatNumber(null);
  }
  const k = formatNumber(higher);
  return $localize`:Table cell; in how many of the larger places (parents) the group's places are higher than similar places, as 7 of 12 counties@@groupsMatch.parents:${k}:k: of ${places}:places:`;
}

export const MATCH_COLUMNS = {
  n: $localize`:Column of the similar-places table; places with a difference@@groupsMatch.colN:Places with a difference (n)`,
  median: $localize`:Column of the similar-places table; the median difference@@groupsMatch.colMedian:Median difference`,
  above: $localize`:Column of the similar-places table; share of places above similar places@@groupsMatch.colAbove:Above similar places`,
  parents: $localize`:Column of the similar-places table; in how many larger places the group is higher@@groupsMatch.colParents:Higher in`,
  group: $localize`:Column of the similar-places table@@groupsMatch.colGroup:Group`,
  chart: $localize`:Column of the similar-places table; a small chart of the median difference@@groupsMatch.colChart:Median difference, drawn`,
};
