import { IndicatorOption, SourceInfo } from '../../../interfaces/catalog';
import { dataDisclaimer } from '../../../core/data/download-credits';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { ImageFooter } from '../../../shared/export/image-credits';
import { bandNote } from '../../../shared/indicators/indicator-traits';
import { pluralCategory } from '../../../core/i18n/locale';
import { RankPoint } from '../../../shared/analytics/rank-history';
import { LineSeries } from '../../../shared/charts/line-chart/line-chart.component';
import { joinPlaceNames } from '../../../shared/geography/place-names';

/** The compare panel's sentences that are built from data (i18n ids `@@compareUx.*`, `@@exports.image.*`). */

/** The move in words: "Up 5 places", "Down 3 places", "No change". */
export function moverText(places: number): string {
  const n = Math.abs(places);
  if (places === 0) {
    return $localize`:A place's rank did not change between the first and last period@@compareUx.rank.same:No change in rank`;
  }
  const count = formatNumber(n);
  const form = pluralCategory(n);
  if (places > 0) {
    return form === 'one'
      ? $localize`:A place moved up 1 position in the ranking@@compareUx.rank.upOne:Up ${count}:n: place`
      : form === 'few'
        ? $localize`:A place moved up some positions in the ranking, Romanian 2–19 (unused in English)@@compareUx.rank.upFew:Up ${count}:n: places`
        : $localize`:A place moved up many positions in the ranking, Romanian 20+ takes "de"@@compareUx.rank.upOther:Up ${count}:n: places`;
  }
  return form === 'one'
    ? $localize`:A place moved down 1 position in the ranking@@compareUx.rank.downOne:Down ${count}:n: place`
    : form === 'few'
      ? $localize`:A place moved down some positions in the ranking, Romanian 2–19 (unused in English)@@compareUx.rank.downFew:Down ${count}:n: places`
      : $localize`:A place moved down many positions in the ranking, Romanian 20+ takes "de"@@compareUx.rank.downOther:Down ${count}:n: places`;
}

/** A place's first and last ranked period, e.g. "rank 12 of 41 in 2015 to rank 7 of 41 in 2024". */
export function movedSpan(from: RankPoint, to: RankPoint): string {
  const fromPeriod = formatPeriod(from.period);
  const toPeriod = formatPeriod(to.period);
  return $localize`:A place's rank in the first and last period, e.g. rank 12 of 41 in 2015 to rank 7 of 41 in 2024@@compareUx.rank.span:rank ${from.rank}:fromRank: of ${from.of}:fromOf: in ${fromPeriod}:fromPeriod: to rank ${to.rank}:toRank: of ${to.of}:toOf: in ${toPeriod}:toPeriod:`;
}

/** Under the rank chart, the compared places that are the only place of their level (and so are not ranked). */
export function aloneNote(names: string): string {
  return names
    ? $localize`:Under the rank chart, the compared places that are the only place of their level (the country) and so are not ranked@@compareUx.rank.alone:Not ranked, as the only place of its level: ${names}:places:.`
    : '';
}

/** What the ranks mean, in one sentence: rank 1 is the best place with a direction, else the highest value. */
export function rankNote(best: boolean): string {
  return best
    ? $localize`:Under the rank chart of an indicator with a better side@@compareUx.rank.noteBest:Rank 1 is the best value. Each place is ranked among the places of its level that have a value in the period; places with the same value share the better rank.`
    : $localize`:Under the rank chart of an indicator without a better side@@compareUx.rank.noteHighest:Rank 1 is the highest value. Each place is ranked among the places of its level that have a value in the period; places with the same value share the better rank.`;
}

/** The accessible name of the rank chart. */
export function rankChartLabel(name: string): string {
  return $localize`:Accessible name of the chart of ranks over the years; the table below has the numbers@@compareUx.rank.chartAria:Ranks of the places over the years for ${name}:indicator:, rank 1 at the top. The table below has the numbers.`;
}

/** What a downloaded image of the chart says under it (wave 11, agent E; owner, question 6). */
export function compareImageFooter(
  o: IndicatorOption,
  series: readonly LineSeries[],
  notes: readonly string[],
  sources: readonly SourceInfo[],
  appName: string,
): ImageFooter {
  const periods = series.flatMap((s) => s.points.map((p) => p.period)).sort();
  const names = joinPlaceNames(series.map((s) => s.name));
  const range =
    periods.length > 1 && periods[0] !== periods.at(-1)
      ? `${formatPeriod(periods[0])}–${formatPeriod(periods.at(-1))}`
      : formatPeriod(periods[0]);
  const indicator = o.indicator.name;
  return {
    title: $localize`:Title in the footer of a downloaded comparison chart; INDICATOR, then PLACES and the PERIOD range@@exports.image.compareTitle:${indicator}:indicator:, ${range}:period:: ${names}:places:`,
    computed: false,
    notes: [],
    caveats: [
      ...notes,
      ...(o.indicator.band && series.some((s) => s.band) ? [bandNote(o.indicator.band)] : []),
    ],
    attributions: [...new Set(sources.map((s) => s.attribution).filter((a) => !!a))],
    disclaimer: dataDisclaimer(appName),
  };
}
