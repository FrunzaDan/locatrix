import type { MapPosition } from '../../../shared/map/choropleth-map/choropleth-map.component';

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
  /** Its stops in order with their scheduled times (seconds from midnight of its service date; past a day after midnight). */
  readonly stops: readonly ScheduledVehicleStop[];
  /** The source registry id whose credit it carries. */
  readonly sourceId: string;
}

export interface ScheduledVehicleStop {
  readonly name: string;
  readonly position: MapPosition | null;
  readonly time: number;
}
