import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import {
  MapFeaturePick,
  MapFeatureRef,
} from '../../shared/map/choropleth-map/choropleth-map.component';
import { overlayFeatureBounds } from '../../shared/map/in-view';
import { GodsEyeBoundaries } from './gods-eye-boundaries.service';
import { GodsEyeCards } from './gods-eye-cards.service';
import { GodsEyeCamera } from './gods-eye-camera.service';
import { LIVE_LAYER_PREFIX } from './gods-eye-live-layers.service';
import { GodsEyeOverlays } from './gods-eye-overlays.service';
import { GodsEyePlace } from './gods-eye-place.service';
import { GodsEyeArea } from './area/gods-eye-area.service';
import { GodsEyeStation } from './station/gods-eye-station.service';
import { GodsEyeTrip } from './trip/gods-eye-trip.service';
import { GodsEyeStop } from './transit/stop/gods-eye-stop.service';
import { GodsEyeFollow } from './follow/gods-eye-follow.service';
import { GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyePanels } from './gods-eye-panels.service';
import { FeatureSuggestion } from './gods-eye-place.service';

/** The zoom a feature found by the search is shown at (or closer): streets and stops tell apart. */
const FEATURE_ZOOM = 12;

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
  private readonly cards = inject(GodsEyeCards);
  private readonly follow = inject(GodsEyeFollow);
  private readonly area = inject(GodsEyeArea);
  private readonly station = inject(GodsEyeStation);
  private readonly trip = inject(GodsEyeTrip);
  private readonly stop = inject(GodsEyeStop);
  private readonly levels = inject(GodsEyeLevels);
  private readonly panels = inject(GodsEyePanels);

  /** A feature chosen in a list that knows no position: the camera goes to it once its layer's file has it. */
  private readonly framing = signal<MapFeatureRef | null>(null);

  constructor() {
    effect(() => {
      const ref = this.framing();
      if (!ref) {
        return;
      }
      const selected = this.overlays.selectedFeature();
      if (selected?.layerId !== ref.layerId || selected.featureId !== ref.featureId) {
        this.framing.set(null);
        return;
      }
      const file = this.overlays.loadedFile(ref.layerId);
      if (!file) {
        return;
      }
      const feature = file.features.find((f) => f.id === ref.featureId);
      const box = feature ? overlayFeatureBounds(feature) : null;
      if (!box || untracked(() => this.camera.map()?.fitBox(box, this.panels.fitPadding(true)))) {
        this.framing.set(null);
      }
    });
  }

  /**
   * A place clicked on the map: selected, or unselected when it already was. While the area report covers the selected
   * place's details, a click on that place shows them instead.
   */
  selectPlace(id: string): void {
    const covered = this.area.cardOpen() || this.trip.open() || this.stop.open();
    this.cards.closeAll();
    this.boundaries.releaseHold(id);
    this.overlays.selectedFeature.set(null);
    this.place.selectedId.update((current) => (current === id && !covered ? null : id));
  }

  /** Selects a place (from the search, the dossier or the table) and moves the camera to it. */
  goToPlace(id: string): void {
    this.cards.closeAll();
    this.boundaries.releaseHold(id);
    this.overlays.selectedFeature.set(null);
    this.place.selectedId.set(id);
    this.camera.fitTo(id);
  }

  /**
   * A feature found by the search (ADR-0075): its overlay switched on if it was off, the feature selected (its card) and
   * the camera moved to it.
   */
  goToFeature(feature: Pick<FeatureSuggestion, 'layerId' | 'id' | 'position'>): void {
    if (!this.overlays.activeOverlayIds().includes(feature.layerId)) {
      this.overlays.toggleOverlay(feature.layerId, true);
    }
    this.selectFeature({ layerId: feature.layerId, featureId: feature.id });
    const [lng, lat] = feature.position;
    const zoom = Math.max(this.levels.currentView()?.zoom ?? 0, FEATURE_ZOOM);
    this.camera.map()?.fitBox([lng, lat, lng, lat], this.panels.fitPadding(true), zoom, zoom);
  }

  /** A pinned feature: its overlay switched on if it was off, its card, and the camera to it once its file is loaded. */
  goToPinned(ref: MapFeatureRef): void {
    if (!this.overlays.activeOverlayIds().includes(ref.layerId)) {
      this.overlays.toggleOverlay(ref.layerId, true);
    }
    this.selectFeature(ref);
    this.framing.set({ layerId: ref.layerId, featureId: ref.featureId });
  }

  zoomToSelected(): void {
    this.camera.fitTo(this.place.selectedId());
  }

  selectFeature(ref: MapFeatureRef | MapFeaturePick): void {
    if (ref.layerId.startsWith(LIVE_LAYER_PREFIX)) {
      // A live point is not a published feature: its tooltip, the table and the summary say what it is.
      return;
    }
    if (this.station.owns(ref.layerId)) {
      // A station reached by train: the way to it, in the card of the station it starts from.
      this.station.toggleWay(ref.featureId);
      return;
    }
    if (this.trip.owns(ref.layerId)) {
      this.trip.pick(ref.featureId);
      return;
    }
    if (this.stop.owns(ref.layerId)) {
      // A city stop (ADR-0116): its own card, one selection at a time.
      this.place.selectedId.set(null);
      this.overlays.selectedFeature.set(null);
      this.cards.opening('stop');
      this.stop.select(ref.featureId);
      return;
    }
    if (this.follow.owns(ref.layerId)) {
      // A scheduled train or city vehicle (wave B): its own card, one selection at a time.
      this.place.selectedId.set(null);
      this.overlays.selectedFeature.set(null);
      this.follow.select({ layerId: ref.layerId, featureId: ref.featureId });
      return;
    }
    this.cards.closeAll();
    this.place.selectedId.set(null);
    this.overlays.selectFeature(ref);
  }
}
