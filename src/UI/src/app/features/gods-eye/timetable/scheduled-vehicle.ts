import type { MapPosition } from '../../../shared/map/choropleth-map/choropleth-map.component';
import type { TimeKind } from '../transit/time-kinds';

/**
 * A vehicle the timetables schedule (wave B, ADR-0074): a train (ADR-0051) or a city bus or tram (city transit), as the
 * follow card and the camera read it. Where the timetable puts it at the clock's time, never a live position.
 */
export interface ScheduledVehicle {
  /** Unique within its map layer; the map feature's `id` property. */
  readonly id: string;
  /** The map layer it is drawn in (`TIMETABLE_TRAINS_LAYER`, the transit vehicles layer). */
  readonly layerId: string;
  readonly kind: 'train' | 'transit';
  /** "IR 1644", "Bus 33". */
  readonly label: string;
  /** The operator, or the city and operator of a transit feed. */
  readonly operator: string;
  /** "train", "bus", "tram", "trolleybus", … */
  readonly mode: string;
  readonly destination: string;
  /** Where the timetable puts it now; null when a stop has no position. */
  readonly position: MapPosition | null;
  /**
   * At a stop, or between two at a `share` (0 to 1) of the line it is drawn on. Absent for one always drawn on a straight
   * line between its stops: its position then says it.
   */
  readonly place?: { readonly state: 'at' | 'between'; readonly share: number };
  /** Its stops in order with their scheduled times (seconds from midnight of its service date; past a day after midnight). */
  readonly stops: readonly ScheduledVehicleStop[];
  /**
   * The clock's time on its own count (seconds from midnight of its service date), where a run can take more than a day:
   * the time of day alone then fits it twice.
   */
  readonly time?: number;
  /** The source registry id whose credit it carries. */
  readonly sourceId: string;
}

export interface ScheduledVehicleStop {
  readonly name: string;
  readonly position: MapPosition | null;
  readonly time: number;
  /** Where its time comes from (ADR-0116); absent: the publisher gives it. */
  readonly timeKind?: TimeKind;
  /** The track from the stop before to this one, in the order passed; absent where it is not known. */
  readonly track?: readonly MapPosition[];
}
