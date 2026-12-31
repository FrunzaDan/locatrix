import { formatPeriod } from '../../../core/i18n/format';
import { DistanceBand } from '../../../shared/analytics/distance-bands';
import { changeBreak } from '../../../shared/analytics/series-breaks';
import { brokenNote } from '../../../shared/analytics/value-view-change';
import { traitNotes } from '../../../shared/indicators/indicator-traits';
import { DistanceSelection, DistanceSeries } from './distance-selection.service';
import {
  bandLabel,
  changeLeftOutNote,
  formulaNote,
  gapsNote,
  largeNote,
  missingNote,
  NO_CAUSE_NOTE,
  thinNote,
  townsNote,
  unplacedNote,
  valuesBreakNote,
} from './distance-texts';

/** The notes and the CSV of the Distance tab, from what its selection computed. */

/** The bands with too few values to be drawn, each with its period when there are two lines. */
function thinBands(series: readonly DistanceSeries[], bands: readonly DistanceBand[]): string {
  return series
    .flatMap((s) =>
      bands.flatMap((band, i) => {
        const period = series.length > 1 ? ` (${formatPeriod(s.period)})` : '';
        return s.spreads[i].stats === null ? [`${bandLabel(band)}${period}`] : [];
      }),
    )
    .join(', ');
}

/** How to read the tab, what was left out and why, and the traits of the indicator. */
export function distanceNotes(
  s: DistanceSelection,
  bands: readonly DistanceBand[],
  name: (id: string) => string,
): string[] {
  const banded = s.banded();
  const [from, period] = [s.from(), s.period()];
  const places = s.offer()?.view.text('places') ?? '';
  const notes = [places, NO_CAUSE_NOTE, ...traitNotes(s.option()?.indicator)];
  if (banded.large.length > 0) {
    notes.push(largeNote(banded.large.map(name).join(', ')));
  }
  if (banded.towns.length > 0) {
    notes.push(townsNote(banded.towns.length));
  }
  if (banded.unplaced.length > 0) {
    notes.push(unplacedNote(banded.unplaced.length));
  }
  const thin = thinBands(s.series(), bands);
  if (thin) {
    notes.push(thinNote(thin));
  }
  const changes = s.changes();
  if (changes && from && period) {
    notes.push(formulaNote(from, period));
    if (changes.missing + changes.nonPositiveBase + changes.gaps > 0) {
      notes.push(changeLeftOutNote(changes.missing, changes.nonPositiveBase, changes.gaps));
    }
    if (changes.broken > 0) {
      notes.push(brokenNote(changes.broken, changeBreak(s.crossed().breaks, from, period)));
    }
  } else {
    const ids = s.inBands();
    for (const line of s.series()) {
      const split = line.kind === 'earlier' ? s.before() : s.later();
      const gaps = ids.filter((id) => split?.gaps.has(id)).length;
      const missing = ids.filter((id) => !split?.measured.has(id)).length;
      if (missing > 0) {
        notes.push(missingNote(missing, line.period));
      }
      if (split && gaps > 0) {
        notes.push(gapsNote(gaps, line.period, split.labels.join('; ')));
      }
    }
    if (from && period && s.crossed().breaks.length > 0) {
      notes.push(valuesBreakNote(s.crossed().breaks, from, period));
    }
  }
  return notes.filter((n) => n !== '');
}

/** One row per band: its bounds and places, and at each period the places with a value, the median and quartiles. */
export function distanceCsv(
  s: DistanceSelection,
  bands: readonly DistanceBand[],
  unit: string,
): { header: string[]; rows: (string | number | null)[][] } {
  const series = s.series();
  const key = (line: DistanceSeries) =>
    line.kind === 'change' ? `change_${s.from()}_${line.period}` : line.period;
  return {
    header: [
      'from_km',
      'to_km',
      'places',
      ...series.flatMap((line) => [
        `places_with_value_${key(line)}`,
        `median_${key(line)} [${unit}]`,
        `q1_${key(line)} [${unit}]`,
        `q3_${key(line)} [${unit}]`,
      ]),
    ],
    rows: bands.map((band, i) => [
      band.from,
      band.to,
      series[0]?.spreads[i].places ?? 0,
      ...series.flatMap((line) => {
        const { n, stats } = line.spreads[i];
        return [n, stats?.median ?? null, stats?.q1 ?? null, stats?.q3 ?? null];
      }),
    ]),
  };
}
