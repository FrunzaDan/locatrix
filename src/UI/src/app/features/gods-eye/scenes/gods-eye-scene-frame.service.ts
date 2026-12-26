import { computed, effect, inject, Injectable, linkedSignal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { map, Observable, of, switchMap } from 'rxjs';
import { formerIds, NO_FORMER_IDS } from '../../../core/ids/former-ids';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { SceneIndicator, SceneInfo } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { yearsRequest } from '../../../shared/analytics/dataset-outline';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { PlaceNames } from '../../../shared/geography/place-names';
import { GodsEyeBoundaries } from '../gods-eye-boundaries.service';
import { GodsEyeCamera } from '../gods-eye-camera.service';
import { DETAIL_ZOOM, GodsEyeLevels } from '../gods-eye-levels.service';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { GodsEyePlace } from '../gods-eye-place.service';
import { GodsEyeViewport } from '../gods-eye-viewport.service';
import { framesByValues, framingIndicators, SceneFrame, sceneFrame } from './scene-frame';
import { sceneIndicatorKey } from './scene-url';

interface Asked {
  readonly scene: SceneInfo;
  /** What was selected when the scene was asked for: a later choice of the reader's wins over the frame. */
  readonly selected: string;
  /** Without an area to go to, the map shows the whole country (a scene opened here; a link stays as it opened). */
  readonly orCountry: boolean;
}

/**
 * The area of a scene that names none (ADR-0136): the published values of what it shows are read at its level, and the
 * camera goes once to the larger place `sceneFrame` finds. Nothing moves when the reader has moved the map or chosen
 * something meanwhile (`giveUp`, `GodsEyeCamera.moves`). The values are the files the map loads anyway, from the cache.
 */
@Injectable()
export class GodsEyeSceneFrame {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly levels = inject(GodsEyeLevels);
  private readonly panels = inject(GodsEyePanels);
  private readonly place = inject(GodsEyePlace);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly camera = inject(GodsEyeCamera);
  private readonly viewport = inject(GodsEyeViewport);

  /** The scene whose area is being looked for; any other move the page makes ends the wait. */
  private readonly asked = linkedSignal<number, Asked | null>({
    source: this.camera.moves,
    computation: () => null,
  });
  /** The camera waits for a scene's values. */
  readonly waiting = computed(() => this.asked() !== null);

  /** What the map was framed on, until the page takes the camera elsewhere. */
  private readonly framed = linkedSignal<
    number,
    (SceneFrame & { readonly level: GeoLevel }) | null
  >({ source: this.camera.moves, computation: () => null });

  /** Where the map went and by what rule, in one sentence; null when the scene did not choose its area by it. */
  readonly text = computed<string | null>(() => {
    const frame = this.framed();
    if (!frame) {
      return null;
    }
    const name = this.placeNames.name(frame.placeId);
    const count = this.catalog.levelCount(frame.level, frame.count);
    return frame.both
      ? $localize`:In the banner of an open scene with two indicators; why the map opened on this place. PLACE is e.g. a county, COUNT e.g. "21 municipalities"@@scenes.frame.both:Framed on ${name}:place:, with ${count}:count: in the highest fifth of the country by both indicators.`
      : $localize`:In the banner of an open scene with one indicator; why the map opened on this place. PLACE is e.g. a county, COUNT e.g. "28 municipalities"@@scenes.frame.one:Framed on ${name}:place:, with ${count}:count: in the highest tenth of the country by this indicator.`;
  });

  private readonly formerIds = computed(() => {
    const catalog = this.catalog.catalog();
    return catalog ? formerIds(catalog) : NO_FORMER_IDS;
  });
  private readonly layers = rxResource({
    params: () => this.asked()?.scene,
    stream: ({ params }) => this.valuesOf(params),
  });

  constructor() {
    effect(() => {
      const asked = this.asked();
      if (!asked) {
        return;
      }
      const selected = this.selected();
      if (selected && selected !== asked.selected) {
        untracked(() => this.giveUp());
        return;
      }
      if (this.layers.isLoading()) {
        return;
      }
      const layers = valueOf(this.layers);
      const frame = layers
        ? sceneFrame(
            layers,
            this.geography
              .entities()
              .filter((e) => e.level === this.levels.coarseLevel())
              .map((e) => e.id),
            (id) => this.coarseOf(id),
          )
        : null;
      const box = frame && this.boundaries.placeBounds(frame.placeId);
      if (frame && !box && !this.boundaries.boundaryError()) {
        // Its outline is still loading.
        return;
      }
      // Read so that this runs again once the map can move.
      this.viewport.box();
      untracked(() => this.go(asked, box ? frame : null, box));
    });
  }

  /** Whether a scene is framed by its values: it names no area, and its values may be ranked. */
  applies(scene: SceneInfo): boolean {
    return framesByValues(scene, this.levels.fineLevel(), (i) => this.optionOf(i)?.indicator);
  }

  ask(scene: SceneInfo, orCountry: boolean): void {
    this.asked.set({ scene, orCountry, selected: untracked(() => this.selected()) });
  }

  /** The reader took the map: it stays where they have it. */
  giveUp(): void {
    this.asked.set(null);
  }

  /** The scene is left, or another opens. */
  clear(): void {
    this.asked.set(null);
    this.framed.set(null);
  }

  /** Shows the whole country at the zoom from which a scene's finer level is drawn. */
  showCountry(): void {
    const box = this.levels.bbox();
    if (box) {
      this.camera.map()?.fitBox(box, this.panels.fitPadding(), 12, DETAIL_ZOOM);
    }
  }

  private go(
    asked: Asked,
    frame: SceneFrame | null,
    box: readonly [number, number, number, number] | null,
  ): void {
    if (!frame || !box) {
      this.giveUp();
      if (asked.orCountry) {
        this.showCountry();
      }
      return;
    }
    if (this.camera.map()?.fitBox(box, this.panels.fitPadding(), 12, DETAIL_ZOOM)) {
      this.giveUp();
      this.framed.set({ ...frame, level: asked.scene.view.level as GeoLevel });
    }
  }

  private selected(): string {
    const feature = this.overlays.selectedFeature();
    return this.place.selectedId() ?? (feature ? `${feature.layerId}/${feature.featureId}` : '');
  }

  /** The place's own at the coarse level, up its parents. */
  private coarseOf(id: string): string | null {
    const coarse = this.levels.coarseLevel();
    let place = this.geography.entity(id);
    while (place && place.level !== coarse) {
      place = this.geography.entity(place.parentId);
    }
    return place?.id ?? null;
  }

  private optionOf(indicator: SceneIndicator) {
    const [datasetId, indicatorId] = sceneIndicatorKey(indicator, this.formerIds()).split('/');
    return this.catalog.indicatorOption({ datasetId, indicatorId });
  }

  /** The values of each indicator of the scene, at the periods the map shows them. */
  private valuesOf(scene: SceneInfo): Observable<readonly ReadonlyMap<string, number>[]> {
    const level = scene.view.level as GeoLevel;
    const [fill, compare] = framingIndicators(scene);
    return this.layer(fill, level, fill.period).pipe(
      switchMap((first) =>
        compare
          ? // The map shows the second indicator at the first one's period, where it has it.
            this.layer(compare, level, first.period).pipe(
              map((second) => [first.values, second.values]),
            )
          : of([first.values]),
      ),
    );
  }

  /** One indicator's values without the flagged ones: the period asked for, else the latest. */
  private layer(
    indicator: SceneIndicator,
    level: GeoLevel,
    asked: string | undefined,
  ): Observable<{ period?: string; values: ReadonlyMap<string, number> }> {
    const option = this.optionOf(indicator);
    if (!option) {
      return of({ values: new Map<string, number>() });
    }
    const datasetId = option.dataset.id;
    const id = option.indicator.id;
    const places = new Set(this.geography.atLevel(level).map((p) => p.id));
    return this.observations.outline(datasetId).pipe(
      switchMap((outline) => {
        const periods = outline.periods(id, level, places);
        const period = asked && periods.includes(asked) ? asked : periods.at(-1);
        const request = yearsRequest(outline, datasetId, [period]);
        return period && request
          ? this.observations.request(request).pipe(
              map((index) => ({
                period,
                values: new Map(
                  [...index.valuesAt(id, period, places)].filter(
                    ([place]) => index.flag(id, place, period) === undefined,
                  ),
                ),
              })),
            )
          : of({ values: new Map<string, number>() });
      }),
    );
  }
}
