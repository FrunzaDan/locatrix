import { computed, inject, Injectable, signal } from '@angular/core';
import {
  MapBounds,
  MapFeatureLayer,
  MapPosition,
} from '../../shared/map/choropleth-map/choropleth-map.component';
import { layerCountsInView } from '../../shared/map/in-view';
import { GodsEyeLiveLayers, LIVE_LAYER_PREFIX } from './gods-eye-live-layers.service';
import { GodsEyeOverlays } from './gods-eye-overlays.service';
import { GodsEyeTrains } from './gods-eye-trains.service';
import { GodsEyeArea } from './area/gods-eye-area.service';
import { GodsEyeStation } from './station/gods-eye-station.service';
import { GodsEyeTrip } from './trip/gods-eye-trip.service';
import { GodsEyeStop } from './transit/stop/gods-eye-stop.service';
import { GodsEyeFollow } from './follow/gods-eye-follow.service';
import { TIMETABLE_TRAINS_LAYER } from './timetable/timetable-clock.service';
import { GodsEyeTransit } from './transit/gods-eye-transit.service';
import { TRANSIT_VEHICLES_LAYER } from './transit/transit-map';

/**
 * What the camera of God's Eye shows (wave A, ADR-0073): the feature layers drawn, the box in view, the mouse position,
 * and each drawn layer's features in view. The map reports the box and the pointer; the view summary, the layer panel's
 * rows and the status strip read them from here. Nothing here is in the link.
 */
@Injectable()
export class GodsEyeViewport {
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly trains = inject(GodsEyeTrains);
  private readonly live = inject(GodsEyeLiveLayers);
  private readonly transit = inject(GodsEyeTransit);
  private readonly follow = inject(GodsEyeFollow);
  private readonly area = inject(GodsEyeArea);
  private readonly station = inject(GodsEyeStation);
  private readonly trip = inject(GodsEyeTrip);
  private readonly stop = inject(GodsEyeStop);

  /**
   * The overlays, then the scheduled trains (ADR-0051), which change alone while the clock is scrubbed, then the live
   * layers (ADR-0050), which change once a minute.
   */
  readonly featureLayers = computed<MapFeatureLayer[]>(() => [
    ...this.overlays.overlayLayers(),
    // The stations reached by train (ADR-0113), above the overlays so that they get the click; not under a trip, whose
    // card covers their legend.
    ...(this.trip.open() ? [] : this.station.layers()),
    // The trip by train planned (ADR-0115) and the city stops (ADR-0116).
    ...this.trip.layers(),
    ...this.stop.layers(),
    ...this.trains.layers(),
    // Scheduled city transit (wave B, ADR-0074), on the same clock as the trains.
    ...this.transit.layers(),
    // The followed vehicle's trail: the stops it has passed (wave B).
    ...this.follow.layers(),
    // The area of interest or the measured line drawn (wave C, ADR-0075).
    ...this.area.layers(),
    ...this.live.liveFeatureLayers(),
  ]);

  /** [west, south, east, north] the camera shows; null until the map has loaded. */
  readonly box = signal<MapBounds | null>(null);
  /** The camera's zoom; null until the map has loaded. */
  readonly zoom = signal<number | null>(null);
  /** The mouse position over the map; null when it is elsewhere (and always on touch or keyboard). */
  readonly cursor = signal<MapPosition | null>(null);

  /**
   * Each drawn feature layer's features in view, by map layer id (an overlay's id, a live layer's prefixed id, the
   * trains' ids): a number for a layer drawn from GeoJSON (the year shown, for an overlay by year), null for one drawn
   * from tiles, which the browser cannot count. Layers switched off are absent.
   */
  readonly countsInView = computed(() => layerCountsInView(this.featureLayers(), this.box()));

  /**
   * The layers the reader switched on, among those drawn: overlays, live layers, the trains and the city transit, one
   * each. Not what comes with them or helps to draw (the lines under the trains, a trail, the area drawn).
   */
  readonly switchedOnLayers = computed(() => {
    const overlays = new Set(this.overlays.activeOverlayIds());
    return this.featureLayers().filter(
      ({ id }) =>
        overlays.has(id) ||
        id === TIMETABLE_TRAINS_LAYER ||
        id === TRANSIT_VEHICLES_LAYER ||
        id.startsWith(LIVE_LAYER_PREFIX),
    );
  });

  /**
   * The overlays switched on that draw nothing yet because their tiles start at a closer zoom (by id). The same set
   * object until an overlay enters or leaves it, so zooming alone changes nothing on the page.
   */
  readonly needCloserZoom = computed<ReadonlySet<string>>(
    () => {
      const zoom = this.zoom();
      return new Set(
        this.overlays
          .overlayEntries()
          .filter(
            (e) =>
              e.active &&
              e.state !== 'failed' &&
              zoom !== null &&
              e.fromTiles &&
              zoom < (e.info.tiles?.minZoom ?? 0),
          )
          .map((e) => e.info.id),
      );
    },
    { equal: (a, b) => a.size === b.size && [...a].every((id) => b.has(id)) },
  );

  /**
   * The overlays of {@link needCloserZoom} in words: on the map while the layer panel is closed, else in the panel for
   * screen readers. It changes only with those overlays, not at each zoom.
   */
  readonly zoomInText = computed(() => {
    const ids = this.needCloserZoom();
    const titles = this.overlays
      .overlayEntries()
      .filter((e) => ids.has(e.info.id))
      .map((e) => e.info.title)
      .join(', ');
    return titles
      ? $localize`:Said by a screen reader when layers switched on draw nothing at the map's zoom; layers are their titles, separated by commas@@godsEye.overlay.zoomInStatus:Zoom in to see: ${titles}:layers:`
      : '';
  });
}
