import { formatNumber } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';

// Texts of the examples gallery, the case stepper and the places far from the trend (analytics wave, area analyticsUx).

/** "7 examples", the live count of the gallery's filtered examples. */
export function exampleCount(n: number): string {
  const count = formatNumber(n);
  switch (pluralCategory(n)) {
    case 'one':
      return $localize`:Count of example questions shown in the gallery, plural form "one"@@analyticsUx.gallery.countOne:${count}:count: example`;
    case 'few':
      return $localize`:Count of example questions shown in the gallery, plural form "few" (Romanian 0, 2–19; unused in English)@@analyticsUx.gallery.countFew:${count}:count: examples`;
    default:
      return $localize`:Count of example questions shown in the gallery, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@analyticsUx.gallery.countOther:${count}:count: examples`;
  }
}

/** "Example 3 of 12", said when a case is shown; with the theme when one is chosen ("Example 3 of 12 in Health"). */
export function positionText(index: number, total: number, theme: string | null): string {
  const at = formatNumber(index);
  const of = formatNumber(total);
  return theme
    ? $localize`:Position of the example shown among the examples of a theme; theme such as Health@@analyticsUx.stepper.positionTheme:Example ${at}:index: of ${of}:total: in ${theme}:theme:`
    : $localize`:Position of the example shown among the examples@@analyticsUx.stepper.position:Example ${at}:index: of ${of}:total:`;
}

/** What the stepper says when no example of the list is shown: how many there are to step through. */
export function noPositionText(total: number, theme: string | null): string {
  const count = exampleCount(total);
  return theme
    ? $localize`:Stepper text when the view is not one of the examples of the chosen theme; count such as 7 examples, theme such as Health@@analyticsUx.stepper.noneTheme:${count}:count: in ${theme}:theme:`
    : count;
}

/** The empty state of a search that matches nothing. */
export function noMatchText(query: string): string {
  return $localize`:Empty state of the examples search; query is what was typed@@analyticsUx.gallery.noMatch:No example matches “${query}:query:”.`;
}

/** "Higher in A than in B": the places furthest above the 45° line of a two-source example. */
export function higherIn(yName: string, xName: string): string {
  return $localize`:Heading of the places furthest above the 45° line of a two-source chart; first is the Y indicator, second the X indicator@@analyticsUx.extremes.higherIn:Higher in ${yName}:y: than in ${xName}:x:`;
}

/** "Lower in A than in B": the places furthest below the 45° line of a two-source example. */
export function lowerIn(yName: string, xName: string): string {
  return $localize`:Heading of the places furthest below the 45° line of a two-source chart; first is the Y indicator, second the X indicator@@analyticsUx.extremes.lowerIn:Lower in ${yName}:y: than in ${xName}:x:`;
}

export const FURTHEST_ABOVE = $localize`:Heading of the places with the largest distance above the trend line@@analyticsUx.extremes.furthestAbove:Furthest above the trend`;
export const FURTHEST_BELOW = $localize`:Heading of the places with the largest distance below the trend line@@analyticsUx.extremes.furthestBelow:Furthest below the trend`;
export const ABOVE_TREND = $localize`:Heading of places above the trend line, in alphabetical order (sensitive data, not ranked)@@analyticsUx.extremes.aboveTrend:Above the trend`;
export const BELOW_TREND = $localize`:Heading of places below the trend line, in alphabetical order (sensitive data, not ranked)@@analyticsUx.extremes.belowTrend:Below the trend`;
