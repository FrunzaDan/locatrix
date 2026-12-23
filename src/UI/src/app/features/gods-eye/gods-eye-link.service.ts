import { Injectable, Signal } from '@angular/core';
import { UrlWrites } from './map-url-state';

/**
 * The page's query parameters as the router binds them to its inputs (`withComponentInputBinding`); see
 * map-url-state.ts. Every value is the text of the link, or undefined when the link has none.
 */
export interface GodsEyeQuery {
  readonly layer: Signal<string | undefined>;
  readonly period: Signal<string | undefined>;
  readonly place: Signal<string | undefined>;
  readonly basemap: Signal<string | undefined>;
  readonly borders: Signal<string | undefined>;
  readonly opacity: Signal<string | undefined>;
  readonly view: Signal<string | undefined>;
  readonly overlays: Signal<string | undefined>;
  readonly compare: Signal<string | undefined>;
  readonly feature: Signal<string | undefined>;
  readonly measures: Signal<string | undefined>;
  readonly otime: Signal<string | undefined>;
  /** Kinds switched off in the overlays' legends (`shared/map/overlay-kinds.ts`). */
  readonly ohide: Signal<string | undefined>;
  readonly table: Signal<string | undefined>;
  readonly values: Signal<string | undefined>;
  readonly from: Signal<string | undefined>;
  readonly pop: Signal<string | undefined>;
  readonly scene: Signal<string | undefined>;
  readonly live: Signal<string | undefined>;
  readonly lwin: Signal<string | undefined>;
  readonly trains: Signal<string | undefined>;
  readonly tdate: Signal<string | undefined>;
  readonly ttime: Signal<string | undefined>;
  /** "1" when the scheduled city transit is on (wave B, ADR-0074). */
  readonly transit: Signal<string | undefined>;
  /** The area of interest drawn (wave C, ADR-0075). */
  readonly area: Signal<string | undefined>;
  /** The watch list's pins (wave C, ADR-0075). */
  readonly pins: Signal<string | undefined>;
  /** "1" when the stations reached by train from the selected station are shown (ADR-0113). */
  readonly reach: Signal<string | undefined>;
  /** The station (its code) whose way by train is shown. */
  readonly way: Signal<string | undefined>;
  /** The stations (their codes) of the trip by train planned (ADR-0115). */
  readonly tfrom: Signal<string | undefined>;
  readonly tto: Signal<string | undefined>;
  /** "arrival" when the clock's time is when that trip arrives, not when it leaves. */
  readonly tby: Signal<string | undefined>;
  /** The city stop whose departures are shown (ADR-0116): `<feed id>/<stop>`. */
  readonly stop: Signal<string | undefined>;
}

/**
 * The link of God's Eye, shared by the page's state services: the query the router binds to the page's inputs, and
 * the values the page last wrote (`UrlWrites`), so every choice that follows the link ignores the router's late echo
 * of the page's own write (a quicker second change is not undone: N then P, the player's frames, a slider drag).
 *
 * Provided by the page, which binds its inputs in its constructor, before any signal reads them.
 */
@Injectable()
export class GodsEyeLink {
  readonly writes = new UrlWrites();
  private bound: GodsEyeQuery | null = null;

  /** Called once by the page with its inputs. */
  bind(query: GodsEyeQuery): void {
    this.bound = query;
  }

  /** The query; the page binds it before anything is read. */
  get query(): GodsEyeQuery {
    if (!this.bound) {
      throw new Error("God's Eye: the link was read before the page bound its query.");
    }
    return this.bound;
  }
}
