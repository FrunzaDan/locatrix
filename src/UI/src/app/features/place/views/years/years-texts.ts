import { formatNumber } from '../../../../core/i18n/format';
import { pluralCategory } from '../../../../core/i18n/locale';
import { SMALL_GROUP } from '../../../../shared/analytics/small-groups';
import { YearSpan } from '../childhood/childhood';
import { GenerationFact } from './years';

/** The card's own words (ADR-0138); the sentences about the figures are those of the views they come from. */

/** "Born in 1986–1990": over the sentence about a generation. */
export function generationLabel({ generation }: GenerationFact): string {
  const born = `${generation.bornFrom}–${generation.bornTo}`;
  return $localize`:Over a sentence about the people born in the same five years; BORN e.g. 1986–1990@@placeYears.fact.generation:Born in ${born}:born:`;
}

export function peopleLabel(): string {
  return $localize`:Over a sentence about the number of people registered in a place, then and now@@placeYears.fact.people:People registered here`;
}

/** In place of a generation's comparison when a count is too small for one. */
export function tooFewText({ compared: { then, now } }: GenerationFact): string {
  const few = formatNumber(SMALL_GROUP);
  return $localize`:In place of a comparison of a generation's two counts; FEW e.g. 20@@placeYears.fact.tooFew:Fewer than ${few}:few: were registered here in ${then.year}:from: or in ${now.year}:to:, too few to compare.`;
}

/** What the field takes, and where the year goes. */
export function rangeText({ from, to }: YearSpan): string {
  return $localize`:Under the field for the reader's year of birth@@placeYears.field.range:From ${from}:from: to ${to}:to:. The year stays only in the address of this page.`;
}

export function wrongText({ from, to }: YearSpan): string {
  return $localize`:Under the field for the year of birth when it holds something else@@placeYears.field.wrong:Write a year from ${from}:from: to ${to}:to:.`;
}

export function littleText(born: number): string {
  return $localize`:When fewer than two facts can be said for a year of birth@@placeYears.card.little:For the birth year ${born}:born:, the published figures say little about this place.`;
}

/** Read out when the facts change; not shown. */
export function belowText(born: number): string {
  return $localize`:Read out by a screen reader when the facts for a year of birth are shown@@placeYears.card.below:The figures for the birth year ${born}:born: are below.`;
}

/** "the year you turned 14"; Romanian "14 ani", "30 de ani". */
export function turnedText(age: number): string {
  switch (pluralCategory(age)) {
    case 'one':
      return $localize`:After a key event of the country, the age the reader reached that year; one year@@placeYears.event.turnedOne:the year you turned ${age}:age:`;
    case 'few':
      return $localize`:After a key event of the country, the age the reader reached that year; plural form "few" (Romanian 2–19)@@placeYears.event.turnedFew:the year you turned ${age}:age:`;
    default:
      return $localize`:After a key event of the country, the age the reader reached that year; plural form "other" (Romanian 20+, with "de")@@placeYears.event.turned:the year you turned ${age}:age:`;
  }
}
