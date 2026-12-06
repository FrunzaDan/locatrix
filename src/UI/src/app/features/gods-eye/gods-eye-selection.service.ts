import { inject, Injectable } from '@angular/core';
import {
  MapFeaturePick,
  MapFeatureRef,
} from '../../shared/map/choropleth-map/choropleth-map.component';
import { GodsEyeBoundaries } from './gods-eye-boundaries.service';
import { GodsEyeCamera } from './gods-eye-camera.service';
import { LIVE_LAYER_PREFIX } from './gods-eye-live-layers.service';
import { GodsEyeOverlays } from './gods-eye-overlays.service';
import { GodsEyePlace } from './gods-eye-place.service';

/**
 * What the reader selects on God's Eye: a place (on the map, from the search, the dossier or the table) or an overlay's
 * feature. One at a time: a place closes the feature's card and a feature closes the dossier.
 */
@Injectable()
export class GodsEyeSelection {
  private readonly place = inject(GodsEyePlace);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly camera = inject(GodsEyeCamera);

  /** A place clicked on the map: selected, or unselected when it already was. */
  selectPlace(id: string): void {
    this.boundaries.releaseHold(id);
    this.overlays.selectedFeature.set(null);
    this.place.selectedId.update((current) => (current === id ? null : id));
  }

  /** Selects a place (from the search, the dossier or the table) and moves the camera to it. */
  goToPlace(id: string): void {
    this.boundaries.releaseHold(id);
    this.overlays.selectedFeature.set(null);
    this.place.selectedId.set(id);
    this.camera.fitTo(id);
  }

  zoomToSelected(): void {
    this.camera.fitTo(this.place.selectedId());
  }

  selectFeature(ref: MapFeatureRef | MapFeaturePick): void {
    if (ref.layerId.startsWith(LIVE_LAYER_PREFIX)) {
      // A live point is not a published feature: its tooltip, the table and the summary say what it is.
      return;
    }
    this.place.selectedId.set(null);
    this.overlays.selectFeature(ref);
  }
}
