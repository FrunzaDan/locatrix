import { Injectable, signal } from '@angular/core';

/**
 * The artifact contract this app reads (ADR-0063): every published file says its `schemaVersion`. Any other version is
 * refused with a {@link DataVersionError}, never misread. After a new number, files of the version before are read for one
 * release; those of version 4 no longer are.
 */
export const CONTRACT_VERSION = 5;

/** A published file of a contract this app does not read: the data is newer (or older) than the app. */
export class DataVersionError extends Error {
  constructor(
    readonly file: string,
    readonly found: unknown,
    readonly newer: boolean,
  ) {
    super(
      `${file} is of contract version ${String(found ?? 'none')}; this app reads ${CONTRACT_VERSION}. The data is ${newer ? 'newer' : 'older'} than the app.`,
    );
    this.name = 'DataVersionError';
  }
}

/**
 * Checks a file's `schemaVersion` (ADR-0063). Any other than the current contract's, a file without a version too,
 * throws a {@link DataVersionError}: newer when it says a higher number, older otherwise.
 */
export function checkContract(file: string, data: unknown): void {
  const found =
    data !== null && typeof data === 'object' && 'schemaVersion' in data
      ? (data as { readonly schemaVersion: unknown }).schemaVersion
      : undefined;
  if (found !== CONTRACT_VERSION) {
    throw new DataVersionError(file, found, typeof found === 'number' && found > CONTRACT_VERSION);
  }
}

/** The sentence a view shows when the data source refused a file of another contract version. */
export function dataVersionMessage(error: DataVersionError): string {
  return error.newer
    ? $localize`:Shown with an error when the published data uses a newer format than this version of the app@@core.dataVersion.newer:The published data is newer than this version of the app. Reload the page to get the latest app.`
    : $localize`:Shown with an error when the published data uses an older format than this version of the app@@core.dataVersion.older:The published data is older than this version of the app and cannot be read. Try again after the data is next published.`;
}

/**
 * The last file of another contract version the data source refused (ADR-0063), for the views' error state: every
 * error view then says why, instead of a bare "could not be loaded".
 */
@Injectable({ providedIn: 'root' })
export class DataVersionState {
  private readonly refused = signal<DataVersionError | undefined>(undefined);
  readonly problem = this.refused.asReadonly();

  report(error: DataVersionError): void {
    this.refused.set(error);
  }
}
