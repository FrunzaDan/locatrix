import { formatNumber } from '../../../core/i18n/format';
import {
  MIN_STANDOUT_PLACES,
  NoFitReason,
  StandoutFit,
  StandoutPlaceFit,
} from '../../../shared/analytics/standouts';
import { rankWording } from '../../../shared/analytics/standouts-texts';

/**
 * The Stand-outs tab's table and CSV (ADR-0087): every fitted place, furthest above first, with its value, the
 * controls' values, rank, expected rank and z. Pure, for the panel and its spec.
 */

/** One fitted place with its values, for the table and the CSV. */
export interface StandoutRowData extends StandoutPlaceFit {
  readonly name: string;
  readonly value: number;
  readonly controls: readonly number[];
}

/** The fit's places joined with their names and values, furthest above first (ties by id). */
export function standoutRows(
  fit: StandoutFit,
  name: (id: string) => string,
  value: ReadonlyMap<string, number>,
  controls: readonly ReadonlyMap<string, number>[],
): StandoutRowData[] {
  return fit.places
    .map((p) => ({
      ...p,
      name: name(p.id),
      value: value.get(p.id)!,
      controls: controls.map((c) => c.get(p.id)!),
    }))
    .sort((a, b) => b.z - a.z || a.id.localeCompare(b.id));
}

/** The CSV's header and rows: machine numbers (ADR-0025), English column names. */
export function standoutsCsv(
  rows: readonly StandoutRowData[],
  nameOf: (id: string) => string,
  columns: {
    readonly levelNoun: string;
    readonly indicator: string;
    readonly unit: string;
    /** The indicator's direction when it has a better side (the rank columns then say the share of places). */
    readonly direction?: 'higher-is-better' | 'lower-is-better';
    readonly controls: readonly { readonly label: string; readonly unit: string }[];
  },
): { header: string[]; rows: (string | number)[][] } {
  const share = (rank: number): number => rankWording(columns.direction).share(rank) ?? rank;
  return {
    header: [
      'geo_id',
      columns.levelNoun || 'name',
      `${columns.indicator} [${columns.unit}]`,
      ...columns.controls.map((c) => `${c.label} [${c.unit}]`),
      columns.direction ? 'ranks_above_pct_of_places' : 'value_percentile_0_100',
      columns.direction ? 'expected_ranks_above_pct_of_places' : 'expected_value_percentile',
      'z',
    ],
    rows: rows.map((r) => [
      r.id,
      nameOf(r.id),
      r.value,
      ...r.controls,
      round(share(r.rank), 4),
      round(share(r.expectedRank), 4),
      round(r.z, 4),
    ]),
  };
}

function round(value: number, decimals: number): number {
  return Number(value.toFixed(decimals));
}

/** The CSV's note on the fit: R², n and the residual SD as machine numbers, and how z is computed. */
export function csvFitNote(fit: StandoutFit): string {
  const r2 = fit.rSquared.toFixed(4);
  const sd = fit.residualSd.toFixed(4);
  const n = String(fit.n);
  return $localize`:CSV note of the Stand-outs table; R2, N and SD are numbers@@standouts.panel.csvFit:Fit of the indicator's percentile ranks on the controls' ranks (least squares with an intercept): R² = ${r2}:r2:, n = ${n}:n:, residual SD = ${sd}:sd: rank points (n − k − 1 degrees of freedom); z = (rank − expected rank) / residual SD.`;
}

/** Why there is no fit, `n` places having every value. */
export function noFitReason(n: number, reason?: NoFitReason): string {
  const count = formatNumber(n);
  const min = formatNumber(MIN_STANDOUT_PLACES);
  switch (reason) {
    case 'too-few':
      return $localize`:Why the Stand-outs tab shows no fit; N places have every value, MIN are needed@@standouts.panel.tooFew:Only ${count}:n: places have a value of the indicator and of every factor held equal in these periods; at least ${min}:min: are needed.`;
    case 'shared-value':
      return $localize`:Why the Stand-outs tab shows no fit when more than half the places have the same value@@standouts.panel.sharedValue:No comparison: most places share one value, so they are tied in the ranking.`;
    default:
      return $localize`:Why the Stand-outs tab shows no fit when the values do not vary or the controls move together@@standouts.panel.noSpread:No comparison: the ranks do not vary enough, or the factors held equal move together.`;
  }
}

/** The heading of a list of the places furthest from the fit. */
export function listHeading(side: 'above' | 'below'): string {
  return side === 'above'
    ? $localize`:Heading of the places furthest above the fit in the Stand-outs tab@@standouts.panel.furthestAbove:Furthest above what is expected`
    : $localize`:Heading of the places furthest below the fit in the Stand-outs tab@@standouts.panel.furthestBelow:Furthest below what is expected`;
}
