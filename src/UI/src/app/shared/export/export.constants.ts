import { InjectionToken } from '@angular/core';

/**
 * The most rows one Excel worksheet holds: "1,048,576 rows by 16,384 columns" (Microsoft, "Excel specifications and
 * limits", https://support.microsoft.com/en-us/office/excel-specifications-and-limits-1672b34d-7043-467e-8e27-269d656771c3).
 * Excel opens a longer CSV only up to this row and drops the rest, so the `#` note rows at the end (ADR-0025) would go
 * with part of the data. A CSV that does not fit is split into parts that each fit (`csvParts`, ADR-0025 amendment).
 */
export const EXCEL_MAX_ROWS = 1_048_576;

/** Excel's row limit for CSV downloads (`EXCEL_MAX_ROWS`); specs provide a small one instead of building a million rows. */
export const EXCEL_ROW_LIMIT = new InjectionToken<number>('EXCEL_ROW_LIMIT', {
  providedIn: 'root',
  factory: () => EXCEL_MAX_ROWS,
});
