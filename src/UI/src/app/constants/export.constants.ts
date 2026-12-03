import { InjectionToken } from '@angular/core';
import { EXCEL_MAX_ROWS } from '../utils/export';

/** Excel's row limit for CSV downloads (`EXCEL_MAX_ROWS`); specs provide a small one instead of building a million rows. */
export const EXCEL_ROW_LIMIT = new InjectionToken<number>('EXCEL_ROW_LIMIT', {
  providedIn: 'root',
  factory: () => EXCEL_MAX_ROWS,
});
