/** Client-side export helpers (CSV, GeoJSON). */

export type CsvValue = string | number | boolean | null | undefined;

export function toCsv(header: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  const escape = (v: CsvValue): string => {
    if (v === null || v === undefined) {
      return '';
    }
    const s = String(v);
    return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [header, ...rows].map((r) => r.map(escape).join(',')).join('\r\n');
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

export function downloadCsv(
  filename: string,
  header: readonly string[],
  rows: readonly (readonly CsvValue[])[],
): void {
  downloadText(filename, toCsv(header, rows), 'text/csv;charset=utf-8');
}

export function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
