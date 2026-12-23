import { formatNumber } from '../../../../core/i18n/format';
import { pluralCategory } from '../../../../core/i18n/locale';
import {
  BirthYear,
  ChildrenAndOlder,
  Generation,
  GenerationComparison,
  GenerationPoint,
  Jump,
} from './generations';

/**
 * The sentences of "Your generation here" (ADR-0104). "Registered here" always: where people have their address on paper, not
 * where they live. A difference is said as a number, never as people who stayed, left or came back. Romanian writes "de" after
 * numbers from 20 up, in counts and in ages, so those have two messages with the same English.
 */

/** "aged 10 to 14". */
function aged({ from, to }: Pick<GenerationPoint, 'from' | 'to'>): string {
  return to < 20
    ? $localize`:An age group under 20, after "236 children" (Romanian de 10–14 ani)@@placeGenerations.words.agedYoung:aged ${from}:from: to ${to}:to:`
    : $localize`:An age group from 20 up, after "196 people" (Romanian de 25–29 de ani)@@placeGenerations.words.aged:aged ${from}:from: to ${to}:to:`;
}

/** "236 children aged 10 to 14", "196 people aged 25 to 29"; for 20 people or more. */
function whoWere(point: GenerationPoint): string {
  const n = formatNumber(point.value);
  const ages = aged(point);
  const few = pluralCategory(point.value) === 'few';
  if (point.to < 15) {
    return few
      ? $localize`:A count of children with their ages; Romanian form for 101–119, without "de"@@placeGenerations.words.childrenFew:${n}:count: children ${ages}:ages:`
      : $localize`:A count of children with their ages; Romanian form with "de"@@placeGenerations.words.children:${n}:count: children ${ages}:ages:`;
  }
  return few
    ? $localize`:A count of people with their ages; Romanian form for 101–119, without "de"@@placeGenerations.words.peopleFew:${n}:count: people ${ages}:ages:`
    : $localize`:A count of people with their ages; Romanian form with "de"@@placeGenerations.words.people:${n}:count: people ${ages}:ages:`;
}

/** "1996–2000, aged 25 to 29 in 2026": a generation in the picker. */
export function generationOption({ bornFrom, bornTo }: Generation, latest: number): string {
  const born = `${bornFrom}–${bornTo}`;
  const from = latest - 1 - bornTo;
  const to = latest - 1 - bornFrom;
  return to < 20
    ? $localize`:A generation in the picker, under 20 now; BORN e.g. 2011–2015@@placeGenerations.pick.optionYoung:${born}:born:, aged ${from}:from: to ${to}:to: in ${latest}:year:`
    : $localize`:A generation in the picker, 20 or older now; BORN e.g. 1996–2000@@placeGenerations.pick.option:${born}:born:, aged ${from}:from: to ${to}:to: in ${latest}:year:`;
}

/** "In 2011, 236 children aged 10 to 14 were registered here. In 2026, 196 people aged 25 to 29 are." */
export function comparisonText({ then, now }: GenerationComparison, latest: number): string {
  const a = whoWere(then);
  const b = whoWere(now);
  const from = then.year;
  const to = now.year;
  return to === latest
    ? $localize`:A generation at an earlier year and at the latest one; WHO e.g. 236 children aged 10 to 14@@placeGenerations.line.now:In ${from}:from:, ${a}:who: were registered here. In ${to}:to:, ${b}:whoNow: are.`
    : $localize`:A generation at two past years; WHO e.g. 236 children aged 10 to 14@@placeGenerations.line.past:In ${from}:from:, ${a}:who: were registered here. In ${to}:to:, ${b}:whoNow: were.`;
}

/** "That is 40 fewer." */
export function differenceText({ then, now }: GenerationComparison): string {
  const n = formatNumber(Math.abs(now.value - then.value));
  if (now.value === then.value) {
    return $localize`:The two counts of a generation are equal@@placeGenerations.line.same:The number is the same.`;
  }
  return now.value < then.value
    ? $localize`:After the two counts of a generation@@placeGenerations.line.fewer:That is ${n}:count: fewer.`
    : $localize`:After the two counts of a generation@@placeGenerations.line.more:That is ${n}:count: more.`;
}

/** Why the line of an old generation stops before the latest year. */
export function endsEarlyText({ points }: Generation, openFrom: number): string {
  const year = points[points.length - 1].year;
  return $localize`:Why an old generation has no recent count; AGE e.g. 85@@placeGenerations.line.endsEarly:From the age of ${openFrom}:age: everyone is counted in one group, so this generation can be followed only up to ${year}:year:.`;
}

/** The years left out because the figures may describe a larger area before them. */
export function cutText({ fromYear, toYear, before, after }: Jump): string {
  const a = formatNumber(before);
  const b = formatNumber(after);
  return $localize`:Why the years before a sudden fall are left out@@placeGenerations.line.cut:The years before ${toYear}:to: are left out. From 1 January ${fromYear}:from: to 1 January ${toYear}:to: the number of people registered here, of all ages, went from ${a}:before: to ${b}:after:, so the earlier figures may describe a larger area.`;
}

export function riseText({ fromYear, toYear, before, after }: Jump): string {
  const a = formatNumber(before);
  const b = formatNumber(after);
  return $localize`:A sudden rise the reader should know of@@placeGenerations.line.rise:From 1 January ${fromYear}:from: to 1 January ${toYear}:to: the number of people registered here, of all ages, rose from ${a}:before: to ${b}:after:.`;
}

/** The two sums under the age chart's heading. */
export function childrenAndOlderText(then: ChildrenAndOlder, now: ChildrenAndOlder): string {
  const from = then.year;
  const to = now.year;
  const children = [formatNumber(then.children), formatNumber(now.children)];
  const older = [formatNumber(then.older), formatNumber(now.older)];
  return $localize`:Children and older people in two years, sums of the age groups@@placeGenerations.ages.sums:Children up to 14: ${children[0]}:childrenThen: in ${from}:from:, ${children[1]}:childrenNow: in ${to}:to:. People aged 65 and over: ${older[0]}:olderThen: in ${from}:from:, ${older[1]}:olderNow: in ${to}:to:.`;
}

/** "10–14", "85 and over": an age group in a table. */
export function ageLabel(from: number, to: number | null): string {
  return to === null
    ? $localize`:The last age group in a column of ages, e.g. 85 and over@@placeGenerations.ages.open:${from}:age: and over`
    : `${from}–${to}`;
}

/** "Children born in 2020: 24. They turn 6 in 2026." */
export function comingText({ born, value, turns }: BirthYear, age: number): string {
  const n = formatNumber(value);
  return $localize`:Births of one year and the year these children reach the school age; AGE e.g. 6@@placeGenerations.births.first:Children born in ${born}:born:: ${n}:count:. They turn ${age}:age: in ${turns}:turns:.`;
}

export function birthsChangeText(first: BirthYear, last: BirthYear): string {
  const a = formatNumber(first.value);
  const b = formatNumber(last.value);
  return $localize`:Births in the first and in the latest year with figures@@placeGenerations.births.change:Births: ${a}:first: in ${first.born}:from:, ${b}:last: in ${last.born}:to:.`;
}

/** "Turn 6 in": the column of the years children reach the school age. */
export function turnsLabel(age: number): string {
  return $localize`:Head of the column of years in which children reach the school age; AGE e.g. 6@@placeGenerations.births.turns:Turn ${age}:age: in`;
}
