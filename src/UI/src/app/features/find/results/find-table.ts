import { CsvValue } from '../../../shared/export/export';
import { ValueFlag } from '../../../shared/analytics/flags';
import { SortableRow } from '../find-conditions';

/**
 * The results table of the Find places page (UX wave 7, ADR-0080): one row per place meeting every condition, one
 * column per condition with the place's published value (and its parent's, for a test against the parent). Pure.
 */

/** A condition as a column of the table. */
export interface FindColumn {
  readonly datasetId: string;
  readonly indicatorId: string;
  /** The condition in words ("Unemployment rate above 5 %"). */
  readonly label: string;
  /** The indicator's name, as the column's heading. */
  readonly name: string;
  readonly period: string;
  readonly unit: string;
  /** Whether the cell also shows the parent's value (a test against the parent). */
  readonly parent: boolean;
  readonly format: (value: number) => string;
}

/** A place meeting the search. */
export interface FindRow extends SortableRow {
  readonly id: string;
  readonly parentId: string | null;
  readonly flags: readonly (ValueFlag | null)[];
  /** The parent's value of each column's indicator and period (undefined when not published or not asked). */
  readonly parentValues: readonly (number | undefined)[];
}

/**
 * The CSV of the table: English column names and machine numbers (ADR-0026), the distance in km for a search around a
 * place, one value and one flag column per condition.
 */
export function findCsv(
  rows: readonly FindRow[],
  columns: readonly FindColumn[],
  distance = false,
): { header: string[]; rows: CsvValue[][] } {
  const header = [
    'id',
    'name',
    'parent_id',
    'parent',
    ...(distance ? ['distance_km'] : []),
    ...columns.flatMap((c) => {
      const head = `${c.datasetId}/${c.indicatorId} ${c.period}`;
      return c.parent
        ? [`${head} (${c.unit})`, `${head} flag`, `${head} parent value`]
        : [`${head} (${c.unit})`, `${head} flag`];
    }),
  ];
  return {
    header,
    rows: rows.map((r) => [
      r.id,
      r.name,
      r.parentId,
      r.parentName,
      ...(distance ? [r.km === undefined ? null : Math.round(r.km * 10) / 10] : []),
      ...columns.flatMap((c, i) => {
        const cells: CsvValue[] = [r.values[i], r.flags[i]?.code ?? null];
        return c.parent ? [...cells, r.parentValues[i]] : cells;
      }),
    ]),
  };
}

/** Places ticked for the Compare page at most: as many as it shows (its `MAX_PLACES`; a page imports no other page). */
export const COMPARED_AT_MOST = 3;

/** How many rows the table shows at first and adds per "Show more". */
export const ROWS_PER_PAGE = 50;
