import { Injectable, signal } from '@angular/core';
import { GeoCode, GeographyArtifact } from '../../interfaces/geography';

/**
 * The artifact contract this app reads (ADR-0063): every published file says its `schemaVersion`. Files of the contract
 * before are still read for one release; any other version is refused with a {@link DataVersionError}, never misread.
 */
export const CONTRACT_VERSION = 4;

/**
 * What a kind's files carried in the contract before, still read for one release: the catalog's files 3, the kinds that
 * had a number of their own 1, the others none (`undefined`).
 */
export const PREVIOUS_VERSION = {
  catalog: 3,
  own: 1,
  none: undefined,
  /** A kind new in this contract (content, ADR-0063): no version before it is read. */
  newKind: null,
} as const;

export type PreviousVersion = (typeof PREVIOUS_VERSION)[keyof typeof PREVIOUS_VERSION];

/** How a file's version reads: the current contract, or the one before (to be mapped by the caller where it differs). */
export type ContractRead = 'current' | 'previous';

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
 * Checks a file's `schemaVersion` (ADR-0063): the current contract, or `previous` (the kind's version before; `undefined`
 * for a kind that had none, so a file without one; `null` for a kind new in this contract). Anything else throws a {@link DataVersionError}: newer when it says a
 * higher number, older otherwise.
 */
export function readContract(file: string, data: unknown, previous: PreviousVersion): ContractRead {
  const found =
    data !== null && typeof data === 'object' && 'schemaVersion' in data
      ? (data as { readonly schemaVersion: unknown }).schemaVersion
      : undefined;
  if (found === CONTRACT_VERSION) {
    return 'current';
  }
  if (previous !== null && found === previous) {
    return 'previous';
  }
  throw new DataVersionError(file, found, typeof found === 'number' && found > CONTRACT_VERSION);
}

/** A place's codes in a file of contract 3: one member per scheme, named in camel case (`countyCode`). */
type PreviousCodes = Readonly<Record<string, string | undefined>>;

/** `countyCode` → `county-code`: the scheme id of a member of contract 3's codes object. */
export function schemeOfMember(member: string): string {
  return member.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/**
 * A place's codes as contract 4 lists them (ADR-0063): a list stays as it is; contract 3's object becomes the list of
 * its members with a value, in the file's order (the order the pipeline wrote, which is the pack's).
 */
export function codesOf(codes: readonly GeoCode[] | PreviousCodes | undefined): readonly GeoCode[] {
  if (Array.isArray(codes)) {
    return codes as readonly GeoCode[];
  }
  return Object.entries((codes ?? {}) as PreviousCodes).flatMap(([member, value]) =>
    value ? [{ scheme: schemeOfMember(member), value }] : [],
  );
}

/** `entities.json` in contract 4's shape: a file of contract 3 gets its codes as lists. */
export function currentGeography(file: GeographyArtifact, read: ContractRead): GeographyArtifact {
  if (read === 'current') {
    return file;
  }
  return {
    ...file,
    entities: file.entities.map((e) => ({
      ...e,
      codes: codesOf(e.codes as readonly GeoCode[] | PreviousCodes | undefined),
    })),
  };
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
