/** Client-side export helpers (CSV, GeoJSON). */

import { formatNumber } from './format';

export type CsvValue = string | number | boolean | null | undefined;

/**
 * The most rows one Excel worksheet holds: "1,048,576 rows by 16,384 columns" (Microsoft, "Excel specifications and
 * limits", https://support.microsoft.com/en-us/office/excel-specifications-and-limits-1672b34d-7043-467e-8e27-269d656771c3).
 * Excel opens a longer CSV only up to this row and drops the rest, so the `#` note rows at the end (ADR-0025) would go
 * with part of the data. A CSV that does not fit is split into parts that each fit (`csvParts`, ADR-0025 amendment).
 */
export const EXCEL_MAX_ROWS = 1_048_576;

/** How many worksheet rows a CSV takes (header + data + notes; a quoted line break stays in its row). */
export interface CsvSize {
  readonly rows: number;
  readonly limit: number;
  readonly fitsExcel: boolean;
}

export function csvSize(dataRows: number, noteCount: number, limit = EXCEL_MAX_ROWS): CsvSize {
  const rows = 1 + dataRows + noteCount;
  return { rows, limit, fitsExcel: rows <= limit };
}

/** One Excel-sized part of a table: data rows `from` (inclusive) to `to` (exclusive) of `total`. */
export interface CsvPart {
  readonly part: number;
  readonly parts: number;
  readonly from: number;
  readonly to: number;
  readonly total: number;
}

/**
 * Splits a table into parts that each fit `limit` with the header, the notes and one more note that says which part it
 * is (`partNote`). A table that fits is one part. Throws when the notes alone leave no room for a data row.
 */
export function csvParts(dataRows: number, noteCount: number, limit = EXCEL_MAX_ROWS): CsvPart[] {
  if (csvSize(dataRows, noteCount, limit).fitsExcel) {
    return [{ part: 1, parts: 1, from: 0, to: dataRows, total: dataRows }];
  }
  const room = limit - 1 - noteCount - 1;
  if (room < 1) {
    throw new Error(`A CSV part cannot hold its header and ${noteCount} notes in ${limit} rows.`);
  }
  const parts = Math.ceil(dataRows / room);
  return Array.from({ length: parts }, (_, i) => ({
    part: i + 1,
    parts,
    from: i * room,
    to: Math.min((i + 1) * room, dataRows),
    total: dataRows,
  }));
}

/** The note a split CSV's part carries first, before the credits. */
export function partNote(p: CsvPart, limit = EXCEL_MAX_ROWS): string {
  return (
    `Part ${p.part} of ${p.parts}: data rows ${formatNumber(p.from + 1)}–${formatNumber(p.to)} of ` +
    `${formatNumber(p.total)}. Excel opens at most ${formatNumber(limit)} rows, so the table is split into parts ` +
    'that each fit; every part has the header and these notes.'
  );
}

/** `name.csv` → `name-part-1-of-2.csv`. */
export function partFilename(filename: string, p: CsvPart): string {
  const suffix = `-part-${p.part}-of-${p.parts}`;
  return /\.csv$/i.test(filename)
    ? filename.replace(/\.csv$/i, `${suffix}.csv`)
    : filename + suffix;
}

/**
 * RFC 4180 CSV. `notes` (sources, licences, remarks) follow the table, one per row: a first cell `#` (never quoted, so
 * the line starts with it) and the text in the second, padded to the table's width. The header stays on line 1 for
 * spreadsheet tools, and `read_csv(comment='#')` (pandas) or `read.csv(comment.char='#')` (R) drop the notes.
 */
export function toCsv(
  header: readonly string[],
  rows: readonly (readonly CsvValue[])[],
  notes: readonly string[] = [],
): string {
  const escape = (v: CsvValue): string => {
    if (v === null || v === undefined) {
      return '';
    }
    const s = String(v);
    return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const width = Math.max(header.length, 2);
  const noteRows = notes.map((n) => ['#', n, ...Array<CsvValue>(width - 2).fill(null)]);
  return [header, ...rows, ...noteRows].map((r) => r.map(escape).join(',')).join('\r\n');
}

export function downloadText(filename: string, content: string, mimeType: string): void {
  // UTF-8 BOM so spreadsheet tools detect Romanian diacritics correctly.
  const blob = new Blob([mimeType.startsWith('text/csv') ? '﻿' + content : content], {
    type: mimeType,
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** What `downloadCsv` wrote: the files and the whole table's size against Excel's row limit. */
export interface CsvDownload extends CsvSize {
  readonly files: readonly string[];
}

export interface CsvOptions {
  /** Worksheet rows a file may take; tests pass a small one. */
  readonly limit?: number;
  /** `false` writes one whole file even when Excel cannot open all of it (the caller warns next to its button). */
  readonly split?: boolean;
}

/**
 * Downloads a CSV (table, then the `#` notes). A table longer than Excel opens is split into parts that each fit and
 * each carry the notes (`csvParts`), unless `split` is `false`.
 */
export function downloadCsv(
  filename: string,
  header: readonly string[],
  rows: readonly (readonly CsvValue[])[],
  notes: readonly string[] = [],
  options: CsvOptions = {},
): CsvDownload {
  const limit = options.limit ?? EXCEL_MAX_ROWS;
  const size = csvSize(rows.length, notes.length, limit);
  if (size.fitsExcel || options.split === false) {
    downloadText(filename, toCsv(header, rows, notes), 'text/csv;charset=utf-8');
    return { ...size, files: [filename] };
  }
  const files = csvParts(rows.length, notes.length, limit).map((p) => {
    const name = partFilename(filename, p);
    downloadText(
      name,
      toCsv(header, rows.slice(p.from, p.to), [partNote(p, limit), ...notes]),
      'text/csv;charset=utf-8',
    );
    return name;
  });
  return { ...size, files };
}

export function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
