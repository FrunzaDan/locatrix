import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { ConnectionKind, PatternFit } from '../../knowledge/connections';
import { bothFrom, sameYear } from '../../knowledge/pattern-years';

/** The words of the "Connected data" panel (ADR-0100). They say how two figures belong together, never why. */

export const KIND_LABELS: Readonly<Record<ConnectionKind, string>> = {
  'other-source': $localize`:Heading in the connected data of a figure, the same thing measured by other sources@@connectedData.kind.otherSource:The same thing from other sources`,
  'goes-with': $localize`:Heading in the connected data of a figure, the figures that move together with it, or the opposite way, across places@@connectedData.kind.goesWith:Follows a pattern with`,
  'made-from': $localize`:Heading in the connected data of a figure, the figures it is calculated from@@connectedData.kind.madeFrom:Worked out from`,
  'part-of': $localize`:Heading in the connected data of a figure, the total it is a part of@@connectedData.kind.partOf:Part of`,
  parts: $localize`:Heading in the connected data of a figure, the parts it is made up of@@connectedData.kind.parts:Made up of`,
  'used-in': $localize`:Heading in the connected data of a figure, the figures calculated from it@@connectedData.kind.usedIn:Used to work out`,
  'same-concept': $localize`:Heading in the connected data of a figure, the other figures of the same source about the same thing@@connectedData.kind.sameConcept:More figures on the same thing`,
  'asked-with': $localize`:Heading in the connected data of a figure, the figures an example question sets beside it@@connectedData.kind.askedWith:Worth looking at together with`,
};

/** What a pattern says of a place; `middle`: too near the middle to tell. */
export const FIT_LABELS: Readonly<Record<PatternFit, string>> = {
  follows: $localize`:In the connected data of a place's figure, the place sits where the pattern would put it@@connectedData.fit.follows:This place fits the pattern.`,
  differs: $localize`:In the connected data of a place's figure, the place does not sit where the pattern would put it@@connectedData.fit.differs:This place does not fit the pattern.`,
  middle: $localize`:In the connected data of a place's figure, one of the place's two values is close to the middle of all places@@connectedData.fit.middle:This place is close to the middle on at least one of the two, so it does not show the pattern.`,
};

/** `places` is a counted level in words ("42 counties"); `rho` Spearman's rank correlation, as published. */
export function patternSentence(places: string, rho: number): string {
  const value = formatNumber(rho, 2);
  return rho >= 0
    ? $localize`:A pattern between two figures that rise together across places; places is a count such as 42 counties, rho Spearman's rank correlation@@connectedData.pattern.together:Across ${places}:places:, where one is higher the other tends to be higher too (ρ ${value}:rho:).`
    : $localize`:A pattern between two figures that go opposite ways across places; places is a count such as 42 counties, rho Spearman's rank correlation@@connectedData.pattern.opposite:Across ${places}:places:, where one is higher the other tends to be lower (ρ ${value}:rho:).`;
}

/** The years a pattern sets side by side: the one year of both, or that they differ. */
export function yearsNote(own: string, other: string): string {
  if (sameYear(own, other)) {
    return bothFrom(own);
  }
  const a = formatPeriod(own);
  const b = formatPeriod(other);
  return $localize`:Under a pattern between two figures of different years; OWN the period of the figure shown, OTHER that of the figure listed@@connectedData.pattern.years:The years differ: ${a}:own: for this figure, ${b}:other: for the other.`;
}

/** The place's own value in the pattern's year, where the figure has a newer one. */
export function ownThen(value: string, period: string): string {
  return $localize`:In the connected data of a place's figure, under a pattern found at an earlier year than the figure's latest; VALUE the place's value of the figure in PERIOD@@connectedData.pattern.ownThen:Here, this figure was ${value}:value: in ${period}:period:.`;
}

export function showAllLabel(count: number): string {
  const n = formatNumber(count);
  return $localize`:Button that lists every connected figure of a group; COUNT how many in all@@connectedData.list.showAll:Show all ${n}:count:`;
}

/** The button's accessible name, starting with its visible words. */
export function showAllName(count: number, group: string): string {
  const n = formatNumber(count);
  return $localize`:Accessible name of the button that lists every connected figure of a group; COUNT how many in all, GROUP the group's heading@@connectedData.list.showAllName:Show all ${n}:count:: ${group}:group:`;
}

export const CONCEPTS_HEADING = $localize`:Heading of the things a category's figures measure, on its page@@connectedData.category.heading:What is measured here`;
/** The heading of the concepts in the search's results. */
export const CONCEPTS_LABEL = $localize`:Heading of the search results that are things measured (hospital beds, teachers), each found once with its versions and sources@@connectedData.search.group:What is measured`;

/** "Figures: 12 · Datasets: 3": how much is published about a concept. */
export function conceptCounts(figures: number, datasets: number): string {
  const f = formatNumber(figures);
  const d = formatNumber(datasets);
  return $localize`:How many published figures measure a thing and in how many datasets; both are counts@@connectedData.concept.counts:Figures: ${f}:figures: · Datasets: ${d}:datasets:`;
}
