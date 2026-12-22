import { HttpErrorResponse } from '@angular/common/http';
import { catchError, Observable, of, OperatorFunction, throwError } from 'rxjs';
import { Catalog, CatalogTextsPart } from '../../interfaces/catalog';
import { TextTable } from './catalog-text';

/** The catalog's files (ADR-0044): the core every page loads, the details on first need, the texts per language. */
export const CATALOG_FILE = 'catalog.json';
export const DETAILS_FILE = 'catalog-details.json';
export const textsFile = (language: string, part: CatalogTextsPart) =>
  `catalog-texts/${language}${part === 'core' ? '' : `.${part}`}.json`;
/** A dataset's descriptions (ADR-0044, wave 15 amendment): English, or a language's differing translations. */
export const descriptionsFile = (datasetId: string, language: string | null) =>
  `catalog-descriptions/${encodeURIComponent(datasetId)}${language ? `.${language}` : ''}.json`;

/** The core catalog in the build's language, with the translation table it was translated with. */
export interface LoadedCatalog {
  readonly catalog: Catalog;
  readonly texts: TextTable | undefined;
}

/** Thrown when the files of the catalog still disagree on their build after one reload. */
export function mixedBuilds(file: string): Error {
  return new Error(
    `${file} is from another build than ${CATALOG_FILE}: the published data changed while the page was open. Reload the page.`,
  );
}

/** Whether a file's error says the build did not publish it (404), not that it could not be loaded. */
export function isNotPublished(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}

/** Whether a file that is there failed to load: something to tell and to try again, unlike one not published. */
export function didNotLoad(error: unknown): boolean {
  return !!error && !isNotPublished(error);
}

/** `value` for a file the build did not publish (404); every other error stays one. */
export function whenNotPublished<T, V>(value: V): OperatorFunction<T, T | V> {
  return (source: Observable<T>) =>
    source.pipe(
      catchError((error: unknown) => (isNotPublished(error) ? of(value) : throwError(() => error))),
    );
}
