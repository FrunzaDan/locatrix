import { computed, DestroyRef, inject, Injectable, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, NavigationStart, Params, Router } from '@angular/router';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { formatHiddenKinds } from '../../shared/map/overlay-kinds';
import { formatOverlayTimes } from '../../shared/map/overlay-time';
import { settledFor } from '../../core/stores/resource-value';
import { PUBLISHED } from '../../shared/analytics/value-view';
import { leavingPage } from '../../shared/url/leaving-page';
import { valueViewQuery } from '../../shared/url/value-view-url';
import { GodsEyeBasemap } from './gods-eye-basemap.service';
import { GodsEyeBivariate } from './gods-eye-bivariate.service';
import { GodsEyeBoundaries } from './gods-eye-boundaries.service';
import { GodsEyeCamera } from './gods-eye-camera.service';
import { GodsEyeLayerChoice } from './gods-eye-layer-choice.service';
import { GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyeLink } from './gods-eye-link.service';
import { GodsEyeLiveLayers } from './gods-eye-live-layers.service';
import { GodsEyeOverlays } from './gods-eye-overlays.service';
import { GodsEyePanels } from './gods-eye-panels.service';
import { GodsEyePlace } from './gods-eye-place.service';
import { GodsEyeSceneState } from './gods-eye-scene-state.service';
import { GodsEyeTrains } from './gods-eye-trains.service';
import { GodsEyeStation } from './station/gods-eye-station.service';
import { GodsEyeTrip } from './trip/gods-eye-trip.service';
import { GodsEyeStop } from './transit/stop/gods-eye-stop.service';
import { GodsEyeTransit } from './transit/gods-eye-transit.service';
import { GodsEyeFollow } from './follow/gods-eye-follow.service';
import { TimetableClock } from './timetable/timetable-clock.service';
import { GodsEyeArea } from './area/gods-eye-area.service';
import { GodsEyePins } from './pins/gods-eye-pins.service';
import { GodsEyeValues } from './gods-eye-values.service';
import {
  DEFAULT_OPACITY,
  formatFeatureRef,
  formatMeasureRefs,
  formatView,
  NO_LAYER,
} from './map-url-state';

/**
 * Writes the whole state of God's Eye to its link (map-url-state.ts) once the data the link names has loaded, so a
 * deep link is not cut short while loading. No write while a scene's link is on its way or while the router leaves
 * the page; Back and Forward come from outside, so they are never taken for the echo of the page's own write.
 */
@Injectable()
export class GodsEyeUrl {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly leaving = leavingPage();
  private readonly destroyRef = inject(DestroyRef);
  private readonly link = inject(GodsEyeLink);
  private readonly levels = inject(GodsEyeLevels);
  private readonly panels = inject(GodsEyePanels);
  private readonly place = inject(GodsEyePlace);
  private readonly choice = inject(GodsEyeLayerChoice);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly values = inject(GodsEyeValues);
  private readonly bivariate = inject(GodsEyeBivariate);
  private readonly basemap = inject(GodsEyeBasemap);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly live = inject(GodsEyeLiveLayers);
  private readonly trains = inject(GodsEyeTrains);
  private readonly transit = inject(GodsEyeTransit);
  private readonly station = inject(GodsEyeStation);
  private readonly trip = inject(GodsEyeTrip);
  private readonly stop = inject(GodsEyeStop);
  private readonly area = inject(GodsEyeArea);
  private readonly pins = inject(GodsEyePins);
  private readonly scenes = inject(GodsEyeSceneState);
  private readonly camera = inject(GodsEyeCamera);
  private readonly follow = inject(GodsEyeFollow);
  private readonly clock = inject(TimetableClock);

  /** All data needed before the URL may be rewritten, so a deep link is not cut short while loading. */
  readonly ready = computed(() => {
    if (!this.catalog.catalog() || this.geography.entities().length === 0) {
      return false;
    }
    const option = this.choice.option();
    const compare = this.choice.compareOption();
    return (
      (!compare ||
        settledFor(
          compare.dataset.id,
          this.bivariate.compareOutline,
          this.bivariate.compareIndex,
        )) &&
      (!option || settledFor(option.dataset.id, this.values.outline, this.values.index)) &&
      !this.values.viewExtra.isLoading()
    );
  });

  /**
   * Back and forward come from outside: a link value equal to what the page wrote last is then no echo of it, and the
   * camera goes to the link's view (Back from a scene).
   */
  followBackForward(): void {
    let landing: number | null = null;
    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if (event instanceof NavigationStart) {
        landing = event.navigationTrigger === 'popstate' ? event.id : null;
        if (landing !== null) {
          this.link.writes.forget();
        }
      } else if (event instanceof NavigationEnd && event.id === landing) {
        this.follow.stop();
        this.camera.showLinked(this.route.snapshot.queryParams);
      }
    });
  }

  /** Writes the page's state to the link once ready (run in an effect; it runs again when a scene's link lands). */
  writeState(): void {
    if (!this.ready()) {
      return;
    }
    // While the playing clock moves the camera after a vehicle, the link keeps the view it had, as it keeps the clock's
    // time: both are written once, when the clock pauses or the following stops, or with another change meanwhile.
    const riding = this.follow.following() && this.clock.playing();
    const view = riding ? untracked(this.levels.currentView) : this.levels.currentView();
    const layerKey = this.choice.layerKey();
    const active = this.overlays.activeOverlayIds();
    const liveIds = this.live.liveIds();
    const params: Params = {
      layer: layerKey ?? NO_LAYER,
      period: layerKey ? (this.values.selectedPeriod() ?? null) : null,
      place: this.place.selectedId(),
      basemap:
        this.basemap.basemapId() === this.basemap.defaultBasemapId
          ? null
          : this.basemap.basemapId(),
      borders: this.boundaries.showBorders() ? null : '0',
      opacity:
        this.basemap.fillOpacity() === DEFAULT_OPACITY ? null : String(this.basemap.fillOpacity()),
      view: view ? formatView(view) : (this.link.query.view() ?? null),
      compare: this.choice.compareOption() ? this.choice.compareKey() : null,
      overlays: active.length > 0 ? active.join(',') : null,
      measures: formatMeasureRefs(
        new Map([...this.overlays.overlayMeasures()].filter(([id]) => active.includes(id))),
      ),
      feature: formatFeatureRef(this.overlays.selectedFeature()),
      // The year of an active overlay by year, when it is not the latest (the default).
      otime: formatOverlayTimes(
        new Map(
          this.overlays
            .overlayEntries()
            .filter((e) => e.active && e.year !== null && e.year !== e.years[0])
            .map((e) => [e.info.id, e.year!]),
        ),
      ),
      // The kinds an active overlay's legend has switched off.
      ohide: formatHiddenKinds(
        new Map(
          this.overlays
            .overlayEntries()
            .filter((e) => e.active)
            .map((e) => [e.info.id, e.hidden]),
        ),
      ),
      table: this.panels.tableOpen() ? '1' : null,
      // Which live layers are on and their window, never what they fetched (ADR-0050).
      live: liveIds.length > 0 ? liveIds.join(',') : null,
      lwin: liveIds.length > 0 ? this.live.liveWindowParam() : null,
      ...this.trains.params(),
      ...this.transit.params(),
      // After the trains and the transit: a selected station writes the clock's `tdate` and `ttime` too.
      ...this.station.params(),
      ...this.trip.params(),
      ...this.stop.params(),
      ...this.area.params(),
      ...this.pins.params(),
      ...valueViewQuery(layerKey ? this.values.valueView() : PUBLISHED),
    };
    // A scene's link is on its way: write nothing until it lands (this effect runs again then).
    if (this.scenes.sceneNavigation()) {
      return;
    }
    // Read here so that leaving the scene rewrites the link.
    const scene = this.scenes.activeScene();
    params['scene'] = untracked(() => this.scenes.sceneAfter(params, scene));
    untracked(() => this.writeUrl(params));
  }

  private writeUrl(params: Params): void {
    // A link to another page (a scene's "Open as a scatter") is on its way: writing this page's URL now would cancel it.
    if (this.leaving()) {
      return;
    }
    const current = this.route.snapshot.queryParamMap;
    const changed = Object.entries(params).some(
      ([key, value]) => (current.get(key) ?? null) !== (value ?? null),
    );
    if (changed) {
      this.link.writes.remember(params);
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: params,
        // A story (stories/) is the address's fragment.
        preserveFragment: true,
        replaceUrl: true,
      });
    }
  }
}
