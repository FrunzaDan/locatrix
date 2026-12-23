import { computed, inject, Injectable } from '@angular/core';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { LiveLayerService } from '../../shared/live/live-layer.service';
import { exploreLink } from '../../shared/url/app-links';
import { MAP_INK } from '../../core/theme/palette';
import { mapAttribution } from '../../shared/map/attribution';
import { dataDisclaimer } from '../../core/data/download-credits';
import { FooterLayer, ImageFooter } from '../../shared/export/image-credits';
import { GodsEyeBivariate } from './gods-eye-bivariate.service';
import { GodsEyeBoundaries } from './gods-eye-boundaries.service';
import { GodsEyeLayerChoice } from './gods-eye-layer-choice.service';
import {
  groupsImageLegend,
  liveImageLegend,
  overlayImageLegend,
  reachImageLegend,
  trainsImageLegend,
  transitImageLegend,
} from './gods-eye-image-legend';
import { GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyeOverlays } from './gods-eye-overlays.service';
import { GodsEyePlace } from './gods-eye-place.service';
import { GodsEyeValues } from './gods-eye-values.service';
import { GodsEyeViewport } from './gods-eye-viewport.service';
import { GodsEyeStation } from './station/gods-eye-station.service';
import { REACH_LAYER } from './station/station-map';
import { GodsEyeTrip } from './trip/gods-eye-trip.service';
import { TIMETABLE_TRAINS_LAYER, TimetableClock } from './timetable/timetable-clock.service';
import { GodsEyeTransit } from './transit/gods-eye-transit.service';
import { TRANSIT_STOPS_LAYER } from './transit/stop/stop-map';
import { TRANSIT_VEHICLES_LAYER } from './transit/transit-map';

/**
 * Where everything God's Eye shows comes from: the sources of the fill, the second indicator, the boundaries, the
 * overlays, the scheduled trains and the live layers; the map's attribution (ADR-0018); the downloaded image's footer; and the fill
 * indicator's source line with its way to Explore (UX wave: a source on every value).
 */
@Injectable()
export class GodsEyeCredits {
  private readonly catalog = inject(CatalogStore);
  private readonly appName = inject(APP_CONFIG).appName;
  private readonly live = inject(LiveLayerService);
  private readonly levels = inject(GodsEyeLevels);
  private readonly place = inject(GodsEyePlace);
  private readonly choice = inject(GodsEyeLayerChoice);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly values = inject(GodsEyeValues);
  private readonly bivariate = inject(GodsEyeBivariate);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly clock = inject(TimetableClock);
  private readonly transit = inject(GodsEyeTransit);
  private readonly station = inject(GodsEyeStation);
  private readonly trip = inject(GodsEyeTrip);
  private readonly viewport = inject(GodsEyeViewport);

  readonly sources = computed(() => {
    const sources = this.catalog.sources([
      ...new Set([
        ...(this.choice.option()?.dataset.sourceIds ?? []),
        ...(this.choice.compareOption()?.dataset.sourceIds ?? []),
      ]),
    ]);
    const fillLevel = this.boundaries.fillLevel();
    const levels = [
      fillLevel,
      this.boundaries.overlay() ? this.levels.otherLevel(fillLevel) : null,
    ];
    for (const level of levels) {
      const boundary = level ? this.catalog.boundarySource(level) : undefined;
      if (boundary && !sources.some((s) => s.id === boundary.id)) {
        sources.push(boundary);
      }
    }
    const overlaySources = this.catalog.sources(
      this.overlays
        .overlayEntries()
        .filter((e) => e.active)
        .flatMap((e) => e.info.sourceIds),
    );
    const liveSources = this.catalog.sources(this.live.views().flatMap((v) => v.info.sourceIds));
    const trainSources = this.clock.enabled() ? this.clock.sources() : [];
    for (const source of [...overlaySources, ...trainSources, ...liveSources]) {
      if (!sources.some((s) => s.id === source.id)) {
        sources.push(source);
      }
    }
    return sources;
  });
  /** Boundary attribution, plus "© OpenStreetMap contributors" (linked) for a dataset under its own licence (ADR-0018). */
  readonly fillAttribution = computed(() =>
    mapAttribution(
      this.levels.attributionFor(this.boundaries.fillLevel()),
      [this.choice.option()?.dataset, this.choice.compareOption()?.dataset],
      (ids) => this.catalog.sources(ids),
    ),
  );
  /** What the map draws over the fill, for the downloaded image: only layers that show something at its zoom. */
  private readonly imageLayers = computed<readonly FooterLayer[]>(() => {
    const layers = this.viewport.featureLayers();
    const drawn = new Set(layers.map((l) => l.id));
    const tooFar = this.viewport.needCloserZoom();
    const date = this.clock.date();
    const reach = this.station.reach();
    return [
      ...this.overlays
        .overlayEntries()
        .filter((e) => drawn.has(e.info.id) && !tooFar.has(e.info.id))
        .map(overlayImageLegend),
      ...(reach && drawn.has(REACH_LAYER)
        ? [reachImageLegend(reach, this.station.hiddenHours())]
        : []),
      ...this.trip.imageLegend(),
      ...(date && drawn.has(TIMETABLE_TRAINS_LAYER)
        ? [trainsImageLegend(date, this.clock.timeText(), this.clock.tracks() !== null)]
        : []),
      ...(date && drawn.has(TRANSIT_VEHICLES_LAYER)
        ? [
            transitImageLegend(
              this.transit.modes(),
              date,
              this.transit.timeText(),
              this.transit.onRoutes(),
              drawn.has(TRANSIT_STOPS_LAYER),
            ),
          ]
        : []),
      ...this.live
        .views()
        .filter((v) => v.events)
        .map((v) => liveImageLegend(v, MAP_INK.line)),
      ...groupsImageLegend(layers),
    ];
  });
  /** What a downloaded image of the map says under it (wave 11, agent E; owner, question 6). */
  readonly imageFooter = computed<ImageFooter | null>(() => {
    const o = this.choice.option();
    const viewed = this.values.viewed();
    return o && viewed && !this.bivariate.classes()
      ? {
          title: this.values.legendTitle(),
          scale: this.values.scale(),
          format: this.values.formatFn(),
          layers: this.imageLayers(),
          computed: viewed.computed,
          notes: viewed.notes,
          attributions: [
            ...new Set(
              [
                ...this.sources().map((s) => s.attribution),
                this.levels.attributionFor(this.boundaries.fillLevel()),
              ].filter((a) => !!a),
            ),
          ],
          disclaimer: dataDisclaimer(this.appName),
        }
      : null;
  });

  /** Why the map cannot be downloaded as an image: its footer describes one indicator. Null while it can, or loads. */
  readonly noImageReason = computed(() =>
    !this.choice.option()
      ? $localize`:Tooltip of God's Eye's disabled download-image button while no indicator colours the map@@godsEye.image.noIndicator:Choose an indicator to colour the areas by, to download the map as an image.`
      : this.bivariate.classes()
        ? $localize`:Tooltip of God's Eye's disabled download-image button on a map of two indicators@@godsEye.image.twoIndicators:A map of two indicators cannot be downloaded as an image; choose Nothing under “Compare with a second indicator”.`
        : null,
  );

  /** The fill indicator's sources, for its source line under the legend. */
  readonly layerSources = computed(() => {
    const option = this.choice.option();
    return option ? this.catalog.sources(option.dataset.sourceIds) : [];
  });
  /** The second indicator's sources, on a bivariate map. */
  readonly compareSources = computed(() => {
    const compare = this.choice.compareOption();
    return compare ? this.catalog.sources(compare.dataset.sourceIds) : [];
  });
  /** The fill indicator in Explore, at the level, period and place shown here. */
  readonly layerExploreLink = computed(() => {
    const option = this.choice.option();
    return option
      ? exploreLink(
          { datasetId: option.dataset.id, indicatorId: option.indicator.id },
          {
            level: this.boundaries.fillLevel(),
            period: this.values.selectedPeriod(),
            place: this.place.selectedId(),
          },
        )
      : null;
  });
}
