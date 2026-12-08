import { computed, inject, Injectable, signal } from '@angular/core';
import {
  MapBounds,
  MapFeatureLayer,
  MapPosition,
} from '../../shared/map/choropleth-map/choropleth-map.component';
import { layerCountsInView } from '../../shared/map/in-view';
import { GodsEyeLiveLayers } from './gods-eye-live-layers.service';
import { GodsEyeOverlays } from './gods-eye-overlays.service';
import { GodsEyeTrains } from './gods-eye-trains.service';
import { GodsEyeArea } from './area/gods-eye-area.service';
import { GodsEyeFollow } from './follow/gods-eye-follow.service';
import { GodsEyeTransit } from './transit/gods-eye-transit.service';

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

  /**
   * The overlays, then the scheduled trains (ADR-0051), which change alone while the clock is scrubbed, then the live
   * layers (ADR-0050), which change once a minute.
   */
  readonly featureLayers = computed<MapFeatureLayer[]>(() => [
    ...this.overlays.overlayLayers(),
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
  /** The mouse position over the map; null when it is elsewhere (and always on touch or keyboard). */
  readonly cursor = signal<MapPosition | null>(null);

  /**
   * Each drawn feature layer's features in view, by map layer id (an overlay's id, a live layer's prefixed id, the
   * trains' ids): a number for a layer drawn from GeoJSON (the year shown, for an overlay by year), null for one drawn
   * from tiles, which the browser cannot count. Layers switched off are absent.
   */
  readonly countsInView = computed(() => layerCountsInView(this.featureLayers(), this.box()));
}
