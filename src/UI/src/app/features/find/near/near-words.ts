import { formatNumber } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';
import { CentreRule } from '../../../shared/map/place-centres';
import { MAX_KM, MIN_KM, NearProblem } from './find-near';

/** The words of a search around a place (`find-near.ts`): its line, the count, and the notices of its address. */

/** The distance and the place it is measured from, as every text below names them. */
export interface NearWords {
  /** "25", or "7.5". */
  readonly km: string;
  readonly place: string;
}

/** "25" or "7.5": the kilometres of a search as written in a sentence. */
export function kmNumber(km: number): string {
  return formatNumber(km, Number.isInteger(km) ? 0 : 1);
}

/** The distance condition in one line, as the other conditions'. */
export function nearLine({ km, place }: NearWords): string {
  return $localize`:The distance condition of a search in one line, joined to the others with "and"; km the kilometres, place the name of the place searched around@@findNear.line:within ${km}:km: km of ${place}:place: in a straight line`;
}

/** How many places within the distance meet the search; `total` is a count of the level's places in words. */
export function nearCount(matches: number | null, total: string, { km, place }: NearWords): string {
  if (matches === null) {
    return $localize`:Count of the places of a search by distance alone; total e.g. 23 municipalities, km the kilometres, place the name of the place searched around@@findNear.countAll:${total}:total: within ${km}:km: km of ${place}:place:`;
  }
  const n = formatNumber(matches);
  return pluralCategory(matches) === 'one'
    ? $localize`:Count of the places near another that meet a search when one does; n is 1, total e.g. 23 municipalities, km the kilometres, place the name of the place searched around@@findNear.countOne:${n}:n: of ${total}:total: within ${km}:km: km of ${place}:place: meets every condition`
    : $localize`:Count of the places near another that meet a search; n how many, total e.g. 23 municipalities, km the kilometres, place the name of the place searched around@@findNear.count:${n}:n: of ${total}:total: within ${km}:km: km of ${place}:place: meet every condition`;
}

/**
 * How the distances are measured, under the condition and in the CSV: `from` the place searched around, `to` the
 * places found (a county has no single place where its people live, so its area's middle is used).
 */
export function nearHow(from: CentreRule, to: CentreRule, place: string): string {
  if (from !== 'people') {
    return $localize`:How the distances of a search around a place are measured when the data does not say where people live@@findNear.how.middle:Distances are in a straight line, not by road, between the middles of the two places. The middle can be several kilometres from where most people live.`;
  }
  return to === 'people'
    ? $localize`:How the distances of a search around a place are measured, between places@@findNear.how.people:Distances are in a straight line, not by road, between the areas where people live. In each place, that is the inhabited square kilometre closest, on average, to all its residents, from the census population grid.`
    : $localize`:How the distances of a search around a place are measured when the results are large areas such as counties; place the name of the place searched around@@findNear.how.area:Distances are in a straight line, not by road, from where people live in ${place}:place: to the middle of each result’s area. The starting point is the inhabited square kilometre closest, on average, to all its residents, from the census population grid.`;
}

/** Said when nothing lies within the distance. */
export function nothingNear({ km, place }: NearWords): string {
  return $localize`:Said when no place has its centre within the distance searched; km the kilometres, place the name of the place searched around@@findNear.nothing:Nothing has its centre within ${km}:km: km of ${place}:place:. Try a larger distance.`;
}

/** How many places a missing value leaves open; `count` is a count of the level's places in words. */
export function unknownText(count: string): string {
  return $localize`:Heading of the list of places that a search cannot test because a value is missing; count e.g. 8 municipalities@@findNear.unknown:Not known for ${count}:count:: at least one value is missing`;
}

/** The notice of a distance condition that could not be used. */
export function nearProblemText(problem: NearProblem, level: string): string {
  const text = problem.text;
  switch (problem.kind) {
    case 'near': {
      const least = formatNumber(MIN_KM);
      const most = formatNumber(MAX_KM);
      return $localize`:Notice of a Find places link whose distance condition is not written correctly; least and most the kilometres it takes@@findNear.notice.near:“${text}:text:” is not a place and a distance of ${least}:least: to ${most}:most: km; it was left out.`;
    }
    case 'near-place':
      return $localize`:Notice of a Find places link whose distance condition names an unknown place or one that is too large to measure from@@findNear.notice.place:“${text}:text:”: distances cannot be measured from this place; it was left out.`;
    case 'near-level':
      return $localize`:Notice of a Find places link with a distance condition at a level that has none (regions); level is the level's plural in lower case@@findNear.notice.level:“${text}:text:”: a distance cannot be searched for ${level}:level:; it was left out.`;
  }
}
