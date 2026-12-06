import { Injectable } from '@angular/core';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { formatNumber } from './format';

/** "places 11–20" for page 1 (zero-based) of 10 rows; "places 21" for a single row; "no places" when empty. */
export function pageRangeText(
  noun: string,
  page: number,
  pageSize: number,
  length: number,
): string {
  if (length === 0 || pageSize === 0) {
    return $localize`:Paginator range of an empty table; the noun names its rows, e.g. 'no places'@@core.paginator.none:no ${noun}:noun:`;
  }
  const start = Math.min(page * pageSize, length);
  const end = Math.min(start + pageSize, length);
  const first = formatNumber(start + 1);
  const last = formatNumber(end);
  return start + 1 === end
    ? $localize`:A single row shown by a table's paginator, e.g. 'places 21'@@core.paginator.one:${noun}:noun: ${last}:last:`
    : $localize`:Rows shown by a table's paginator, e.g. 'places 11–20'@@core.paginator.rows:${noun}:noun: ${first}:first:–${last}:last:`;
}

/** What a polite live region says after a page change: "Page 2 of 319: places 11–20". */
export function pageAnnouncement(
  noun: string,
  page: number,
  pageSize: number,
  length: number,
): string {
  const pages = Math.max(1, Math.ceil(length / Math.max(1, pageSize)));
  const current = formatNumber(page + 1);
  const count = formatNumber(pages);
  const range = pageRangeText(noun, page, pageSize, length);
  return $localize`:Said by a screen reader after a table page change, e.g. 'Page 2 of 319 - places 11–20'@@core.paginator.announcePage:Page ${current}:current: of ${count}:count:: ${range}:range:`;
}

/** What a polite live region says after the name filter changes: "12 of 3,181 municipalities match “cl”". */
export function filterAnnouncement(
  noun: string,
  query: string,
  matches: number,
  total: number,
): string {
  const q = query.trim();
  const found = formatNumber(matches);
  const all = formatNumber(total);
  return q
    ? $localize`:Said by a screen reader after typing in a table's name filter, e.g. '12 of 3,181 municipalities match “cl”'@@core.paginator.announceFilter:${found}:found: of ${all}:all: ${noun}:noun: match “${q}:query:”`
    : $localize`:Said by a screen reader after clearing a table's name filter, e.g. 'Filter cleared - 3,181 municipalities'@@core.paginator.announceCleared:Filter cleared: ${all}:all: ${noun}:noun:`;
}

/**
 * Stops a `mat-paginator`'s range label being a live region of its own: the table's live region says the page
 * change instead, so screen readers hear it once.
 */
export function quietPaginatorRange(paginator: HTMLElement): void {
  const range = paginator.querySelector('.mat-mdc-paginator-range-label');
  range?.removeAttribute('role');
  range?.setAttribute('aria-live', 'off');
}

/**
 * Paginator labels that name their table (WCAG 2.4.6 / 4.1.2): "Municipalities in Cluj: next page" and
 * "Places 11–20 of 3,181". Provided per table component (`providers`), so each table has its own instance and
 * sets its caption and noun with `name()`. Texts in the build's language (core area, ADR-0026); numbers through
 * `core/i18n/format`.
 */
@Injectable()
export class TablePaginatorIntl extends MatPaginatorIntl {
  private noun = 'rows';

  constructor() {
    super();
    this.name(
      $localize`:Default name of a table, used by its paginator buttons@@core.paginator.table:Table`,
      $localize`:Default noun for a table's rows, used in its paginator range@@core.paginator.rowsNoun:rows`,
    );
  }

  /** Names the buttons after the table's caption ("Counties") and the range after its rows ("counties"). */
  name(caption: string, noun: string): void {
    this.noun = noun;
    this.firstPageLabel = $localize`:Paginator button, after the table's name and a colon, e.g. 'Counties - first page'@@core.paginator.first:${caption}:caption:: first page`;
    this.previousPageLabel = $localize`:Paginator button, after the table's name@@core.paginator.previous:${caption}:caption:: previous page`;
    this.nextPageLabel = $localize`:Paginator button, after the table's name@@core.paginator.next:${caption}:caption:: next page`;
    this.lastPageLabel = $localize`:Paginator button, after the table's name@@core.paginator.last:${caption}:caption:: last page`;
    this.changes.next();
  }

  override getRangeLabel = (page: number, pageSize: number, length: number): string => {
    const range = pageRangeText(this.noun, page, pageSize, length);
    const total = formatNumber(length);
    const text =
      length === 0
        ? range
        : $localize`:Paginator range with the table's total, e.g. 'places 11–20 of 3,181'@@core.paginator.range:${range}:range: of ${total}:total:`;
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
}
