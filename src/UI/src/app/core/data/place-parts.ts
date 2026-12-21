import { catchError, map, Observable, of, switchMap, throwError } from 'rxjs';
import { CreditContent } from '../../interfaces/catalog';
import { PlaceArtifact, PlaceContents, PlaceDataset, WholePlace } from '../../interfaces/place';
import { PREVIOUS_VERSION } from './contract-version';

/** The place file and the shared contents are of two builds: an entry the place needs is not there. */
export class PlacePartsError extends Error {
  constructor(place: string, dataset: PlaceDataset) {
    super(
      `The place contents have no entry ${dataset.id} of version ${dataset.version}, which the place file of ${place} needs: they are from two builds.`,
    );
    this.name = 'PlacePartsError';
  }
}

/** How the data source reads a published file: once per session, or past every cache in place of the session's. */
export interface FileReads {
  get<T>(file: string): Observable<T>;
  reload<T>(file: string): Observable<T>;
}

/**
 * The whole place for the JSON download: the file as read with the credits entries of its datasets from the shared
 * contents its `contentsPath` names. Contents of another build are read again once, then refused with an error. A file of
 * the contract before holds its entries itself.
 */
export function readWholePlace(place: PlaceArtifact, reads: FileReads): Observable<WholePlace> {
  const version: number = place.schemaVersion;
  if (version === PREVIOUS_VERSION) {
    return of(place as unknown as WholePlace);
  }
  const path = place.contentsPath;
  if (!path) {
    return throwError(() => new Error(`The place file of ${place.id} names no contents.`));
  }
  const join = map((contents: PlaceContents) => wholePlace(place, contents));
  return reads.get<PlaceContents>(path).pipe(
    switchMap((contents) =>
      of(contents).pipe(
        join,
        catchError((error: unknown) =>
          error instanceof PlacePartsError
            ? reads.reload<PlaceContents>(path).pipe(join)
            : throwError(() => error),
        ),
      ),
    ),
  );
}

/**
 * The place with its credits entries, members in the order a contract 4 place file has them. An entry goes with the
 * dataset version of the place; one that is not there throws a {@link PlacePartsError}, never a file with a gap.
 */
export function wholePlace(place: PlaceArtifact, contents: PlaceContents): WholePlace {
  const { contentsPath, disclaimer, peers, neighbours, datasets, missing, ...head } = place;
  void contentsPath;
  return {
    ...head,
    contents: datasets.map((d) => contentOf(place, d, contents)),
    disclaimer,
    peers,
    neighbours,
    datasets,
    missing,
  };
}

/** The dataset's credits entry with the notes on the indicators the place has, at its level. */
function contentOf(
  place: PlaceArtifact,
  dataset: PlaceDataset,
  contents: PlaceContents,
): CreditContent {
  const entry = contents.contents.find((c) => c.id === dataset.id && c.version === dataset.version);
  if (!entry) {
    throw new PlacePartsError(place.id, dataset);
  }
  const own = new Set(dataset.indicators.map((i) => i.id));
  const computed = (entry.computed ?? [])
    .filter((n) => own.has(n.indicator) && (n.level === undefined || n.level === place.level))
    .map((n) => n.note);
  return {
    type: entry.type,
    id: entry.id,
    title: entry.title,
    ...(entry.licence ? { licence: entry.licence } : {}),
    sources: entry.sources,
    ...(computed.length > 0 ? { computed } : {}),
  };
}
