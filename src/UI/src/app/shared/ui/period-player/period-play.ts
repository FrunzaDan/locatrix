import { inject } from '@angular/core';
import { concat, defer, forkJoin, map, Observable, of, switchMap, take } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { ObservationStore } from '../../analytics/observation-store.service';
import { isManifest } from '../../../core/data/observation-parts';
import {
  atPeriod,
  capRange,
  periodsByYear,
  PlayFrame,
  playFrame,
  playScale,
  PlayScale,
  viewHoldsAt,
} from '../../analytics/period-range';
import { joinNeeds, sameView, ValueView, ViewContext, viewNeeds } from '../../analytics/value-view';

/** What a page plays: its indicator at its level (the context's period is not read), in the value view shown. */
export interface PlaySubject {
  readonly context: ViewContext;
  readonly view: ValueView;
  readonly placeIds: ReadonlySet<string>;
  readonly countryCode: string;
  readonly countryName: string;
}

/** Whether two subjects play the same thing (a `computed` equality, so a play is not ended by every frame). */
export function samePlaySubject(a: PlaySubject | null, b: PlaySubject | null): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  const x = a.context;
  const y = b.context;
  return (
    x.subject.dataset.id === y.subject.dataset.id &&
    x.subject.indicator.id === y.subject.indicator.id &&
    x.subject.level === y.subject.level &&
    x.periods.join() === y.periods.join() &&
    x.datasets === y.datasets &&
    sameView(a.view, b.view) &&
    a.placeIds === b.placeIds &&
    a.countryCode === b.countryCode &&
    a.countryName === b.countryName
  );
}

/** What the loader says while it prepares a play: the yearly files loaded so far, then the frames and their scale. */
export type PlayEvent =
  | { readonly kind: 'loading'; readonly loaded: number; readonly total: number }
  | {
      readonly kind: 'ready';
      /** The periods to play, oldest first. */
      readonly frames: readonly string[];
      /** Null with fewer than two frames: nothing to play. */
      readonly scale: PlayScale | null;
      /** The first period left out by the cap (`PLAY_CAP`); null when the whole range is played. */
      readonly stoppedAt: string | null;
    };

/** Prepares a play of `range` (oldest first): loads its years before any is shown, then gives the frames. */
export type PlayPrepare = (range: readonly string[]) => Observable<PlayEvent>;

/**
 * The loading of the period player (wave 11, agent H), for the pages: the player is a shared component and injects no
 * services, so the page calls this in its injection context and passes the player one `PlayPrepare` per subject.
 * It keeps the periods where the view holds, cuts the range at the cap (`PLAY_CAP`, from the manifest's counts), then
 * loads the years one after the other (the files stay in the data source's cache, so the frames show at once) and
 * computes each period's values through the value view, for the fixed scale.
 */
export function periodPlay(): (subject: PlaySubject) => PlayPrepare {
  const store = inject(ObservationStore);
  const source = inject(LocatrixDataSource);
  return (subject) => (range) => {
    const { context, view } = subject;
    const datasetId = context.subject.dataset.id;
    const playable = range.filter((p) => viewHoldsAt(view, context, p));
    return source.observationsFile(datasetId).pipe(
      take(1),
      switchMap((file) => {
        const capped = capRange(
          playable,
          isManifest(file) ? new Map(file.parts.map((p) => [p.year, p.observationCount])) : null,
        );
        const years = periodsByYear(capped.periods);
        const frames: PlayFrame[] = [];
        const steps = years.map(([year, periods], i) =>
          defer(() =>
            forkJoin([
              store.years(datasetId, [year]),
              store.viewInputs(
                joinNeeds(...periods.map((p) => viewNeeds(view, atPeriod(context, p)))),
              ),
            ]),
          ).pipe(
            map(([index, extra]): PlayEvent => {
              for (const period of periods) {
                const frame = playFrame(view, {
                  ...context.subject,
                  period,
                  countryCode: subject.countryCode,
                  placeIds: subject.placeIds,
                  index,
                  extra,
                  context: atPeriod(context, period),
                });
                if (frame) {
                  frames.push(frame);
                }
              }
              return { kind: 'loading', loaded: i + 1, total: years.length };
            }),
          ),
        );
        return concat(
          of<PlayEvent>({ kind: 'loading', loaded: 0, total: years.length }),
          ...steps,
          defer(() =>
            of<PlayEvent>({
              kind: 'ready',
              frames: frames.map((f) => f.period),
              scale: playScale(frames, subject.countryName),
              stoppedAt: capped.stoppedAt,
            }),
          ),
        );
      }),
    );
  };
}
