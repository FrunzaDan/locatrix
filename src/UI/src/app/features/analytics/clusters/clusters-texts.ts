import { formatNumber } from '../../../core/i18n/format';
import type { ClusterCategory } from '../../../shared/analytics/morans';
import type { ClusterSense } from './clusters-model';

/** Moran's I at three decimals; a fourth when it would read "−0.000" (the I expected of 3,181 places is −0.0003). */
export function moranText(value: number): string {
  const decimals = [3, 4].find((d) => Number(value.toFixed(d)) !== 0);
  return decimals === undefined ? formatNumber(0, 3) : formatNumber(value, decimals);
}

/** The categories in words (legend, tooltip, table, CSV is English ids). */
export function categoryLabel(category: ClusterCategory): string {
  switch (category) {
    case 'high-high':
      return $localize`:Clusters map category; a high value among high neighbours (Moran's I High–High)@@clusters.text.highHigh:High among high`;
    case 'low-low':
      return $localize`:Clusters map category; a low value among low neighbours (Low–Low)@@clusters.text.lowLow:Low among low`;
    case 'high-low':
      return $localize`:Clusters map category; a high value among low neighbours (High–Low outlier)@@clusters.text.highLow:High among low`;
    case 'low-high':
      return $localize`:Clusters map category; a low value among high neighbours (Low–High outlier)@@clusters.text.lowHigh:Low among high`;
    default:
      return $localize`:Clusters map category; the place's local test is above the significance level@@clusters.text.notSignificant:Not significant`;
  }
}

/** What the colour says after the category, for an indicator with a direction; empty otherwise. */
export function senseLabel(sense: ClusterSense): string {
  switch (sense) {
    case 'better':
      return $localize`:After a clusters category whose colour says the place's value is the better side@@clusters.text.better:better side`;
    case 'worse':
      return $localize`:After a clusters category whose colour says the place's value is the worse side@@clusters.text.worse:worse side`;
    default:
      return '';
  }
}

/** A category with its sense: "High among high (better side)". */
export function classLabel(category: ClusterCategory, sense: ClusterSense): string {
  const label = categoryLabel(category);
  const said = category === 'not-significant' ? '' : senseLabel(sense);
  return said ? `${label} (${said})` : label;
}

export const INDICATOR_NOUN = $localize`:Noun in the notice that the link's indicator is not available in the Clusters tab@@clusters.text.indicatorNoun:indicator`;
export const LEVEL_NOUN = $localize`:Noun in the notice that the link's level is not available in the Clusters tab@@clusters.text.levelNoun:level of places`;
export const PERIOD_NOUN = $localize`:Noun in the notice that the link's period is not available in the Clusters tab@@clusters.text.periodNoun:period`;
export const SIGNIFICANCE_NOUN = $localize`:Noun in the notice that the link's significance level is not available in the Clusters tab@@clusters.text.significanceNoun:significance level`;

/** The fixed notes of the tab (computed notes are built in the panel). */
export const NEIGHBOURS_NOTE = $localize`:Note of the Clusters tab; why neighbouring places may be alike@@clusters.text.neighboursNote:Neighbouring places share borders, history and landscape: being alike says nothing about why.`;
export const PLACES_NOTE = $localize`:Note of the Clusters tab (ecological fallacy)@@clusters.text.placesNote:These are places, not people: a cluster of places says nothing about any person living there.`;
export const QUEEN_NOTE = $localize`:Note of the Clusters tab on how neighbours are found@@clusters.text.queenNote:Neighbours are places whose boundaries touch, even at one point; each place's neighbours weigh the same and add up to 1.`;
