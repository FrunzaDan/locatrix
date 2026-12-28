import { formatNumber } from '../../../../core/i18n/format';
import { MAX_MATRIX, MIN_PAIR_N } from '../../../../shared/analytics/rank-matrix';
import { MatrixCell } from '../../../../shared/analytics/rank-matrix';
import { orList, quoted } from '../correlation-texts';

/** Words of the correlation matrix (area `matrix`). Ask and point (ADR-0048 amendment): methods and counts, never a finding. */

/** The notes under the matrix, said on screen and in the CSV; `gapLabels`: the flags whose values were left out. */
export function matrixNotes(forbiddenCells: boolean, gapLabels: readonly string[] = []): string[] {
  const max = formatNumber(MAX_MATRIX);
  const min = formatNumber(MIN_PAIR_N);
  return [
    $localize`:Note under the correlation matrix; what a cell is@@matrix.notes.rho:Each cell is Spearman's ρ: the places are ranked on each indicator and the ranks compared, so it catches any link that only rises or only falls, straight line or not. It is computed in the browser from the published values; n is the places that have both.`,
    $localize`:Note under the correlation matrix; places not people@@matrix.notes.ecological:Cells describe places, not the people in them: a link across places says nothing about individuals (the ecological fallacy), and no cell says one indicator causes another.`,
    $localize`:Note under the correlation matrix; period and size limits@@matrix.notes.limits:Each indicator is shown at the period named in the table of indicators; at most ${max}:max: indicators are compared at once, and a pair needs ${min}:min: places with both values.`,
    ...(gapLabels.length > 0
      ? [
          $localize`:Note under the correlation matrix; values left out; labels are quoted flag labels@@matrix.notes.gaps:Values flagged ${orList(gapLabels.map(quoted))}:labels: are not measured: they are left out of ρ and n, as in the chart of the pair.`,
        ]
      : []),
    ...(forbiddenCells
      ? [
          $localize`:Note under the correlation matrix; empty cells@@matrix.notes.forbidden:Cells marked × are left empty: justice indicators are never set against civic or identity ones, in either order.`,
        ]
      : []),
  ];
}

/** What a cell says in words, for screen readers and the CSV: the pair, ρ and n, or why it is empty. */
export function cellWords(x: string, y: string, cell: MatrixCell, found: boolean): string {
  switch (cell.kind) {
    case 'self':
      return x;
    case 'forbidden':
      return $localize`:Cell of the correlation matrix left empty@@matrix.cell.forbidden:${x}:x: and ${y}:y:: never combined (a justice indicator with a civic or identity one)`;
    case 'few': {
      const n = formatNumber(cell.n);
      return $localize`:Cell of the correlation matrix without a value; too few places@@matrix.cell.few:${x}:x: and ${y}:y:: too few places with both values (${n}:n:)`;
    }
    case 'flat': {
      const n = formatNumber(cell.n);
      return $localize`:Cell of the correlation matrix without a value; one indicator has one value only@@matrix.cell.flat:${x}:x: and ${y}:y:: one of them has the same value everywhere (${n}:n: places)`;
    }
    case 'rho': {
      const rho = formatNumber(cell.rho, 2);
      const n = formatNumber(cell.n);
      return found
        ? $localize`:Cell of the correlation matrix; found by the build too@@matrix.cell.rhoFound:${x}:x: and ${y}:y:: ρ ${rho}:rho:, ${n}:n: places, also in “Links found”. Opens the chart`
        : $localize`:Cell of the correlation matrix@@matrix.cell.rho:${x}:x: and ${y}:y:: ρ ${rho}:rho:, ${n}:n: places. Opens the chart`;
    }
  }
}
