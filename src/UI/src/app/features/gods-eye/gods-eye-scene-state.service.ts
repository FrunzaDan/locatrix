import { computed, inject, Injectable, linkedSignal, signal, untracked } from '@angular/core';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { SceneInfo } from '../../interfaces/catalog';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { GodsEyeSceneFrame } from './scenes/gods-eye-scene-frame.service';
import { sceneAllowed, sceneBox, sceneLayerSignature, sceneMapQuery } from './scenes/scene-url';
import { formerIds, NO_FORMER_IDS } from '../../core/ids/former-ids';
import { MapView } from '../../shared/map/choropleth-map/choropleth-map.component';
import { GodsEyeBoundaries } from './gods-eye-boundaries.service';
import { GodsEyeCamera } from './gods-eye-camera.service';
import { DETAIL_ZOOM, GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyeLink } from './gods-eye-link.service';
import { GodsEyePanels } from './gods-eye-panels.service';
import { GodsEyeArea } from './area/gods-eye-area.service';
import { GodsEyeFollow } from './follow/gods-eye-follow.service';
import { GodsEyePins } from './pins/gods-eye-pins.service';
import { parseView } from './map-url-state';

/**
 * Scenes on God's Eye (ADR-0043, wave 13 agent S): stored views of the catalog, opened from the layer panel. Opening
 * one navigates with its layers and `scene=<id>` and flies to its box or place, or to the area its values choose
 * (`GodsEyeSceneFrame`, ADR-0136); "Leave scene" goes back to the map
 * before the first scene; a later change of a layer parameter drops `scene=` (`sceneLayerSignature`).
 */
@Injectable()
export class GodsEyeSceneState {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly link = inject(GodsEyeLink);
  private readonly levels = inject(GodsEyeLevels);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly camera = inject(GodsEyeCamera);
  private readonly panels = inject(GodsEyePanels);
  private readonly area = inject(GodsEyeArea);
  private readonly pins = inject(GodsEyePins);
  private readonly follow = inject(GodsEyeFollow);
  private readonly frame = inject(GodsEyeSceneFrame);

  /** The catalog's former dataset and overlay ids (ADR-0063), so a scene's link names current ids only. */
  private readonly formerIds = computed(() => {
    const catalog = this.catalog.catalog();
    return catalog ? formerIds(catalog) : NO_FORMER_IDS;
  });

  /** The country's scenes, in the catalog's order. */
  readonly scenes = computed<readonly SceneInfo[]>(() =>
    (this.catalog.catalog()?.scenes ?? []).filter(
      (s) =>
        s.countryCode === this.geography.countryCode &&
        // Never justice with civic data, nor a categorical axis (ADR-0048).
        sceneAllowed(
          s,
          (i) =>
            this.catalog.indicatorOption({ datasetId: i.datasetId, indicatorId: i.indicatorId })
              ?.indicator,
        ),
    ),
  );
  /** The scene the link names, while the reader keeps its layers; null after any layer change or "Leave scene". */
  readonly activeScene = linkedSignal({
    source: () => ({ link: { scene: this.link.query.scene() }, deps: this.scenes() }),
    computation: this.link.writes.follow<
      { scene: string | undefined },
      readonly SceneInfo[],
      SceneInfo | null
    >(
      ({ scene }, scenes) => scenes.find((s) => s.id === scene) ?? null,
      (previous, scenes) => (previous && scenes.find((s) => s.id === previous.id)) ?? null,
    ),
  });
  /** The navigation to a scene's link while it is on its way (the URL effect waits for it); null otherwise. */
  readonly sceneNavigation = signal<Promise<boolean> | null>(null);
  /** The layer parameters the open scene settled on (`sceneLayerSignature`); a change to them leaves the scene. */
  private sceneLayers: { readonly id: string; readonly signature: string } | null = null;

  /**
   * The map before the first scene opened from this page (its link without `scene=`/`view=`, and its camera):
   * "Leave scene" goes back to it. Null when no scene is open, or when the scene came with the link (Leave then goes
   * to the page's defaults and the whole country).
   */
  private beforeScene: { readonly query: Params; readonly view: MapView | null } | null = null;

  /** Why the open scene's map is where it is, when its values chose the area. */
  readonly frameText = this.frame.text;
  /** The opening link names a scene, and no view or place of its own; null before the link is read. */
  private framesLinked: boolean | null = null;

  /** Dataset id → catalog category: the scene cards' pictures. */
  readonly datasetCategories = computed(
    () => new Map(this.catalog.datasets().map((d) => [d.id, d.category])),
  );

  /** Opens a scene: its layers through the link (as a link from outside would), and the camera to its box or place. */
  openScene(scene: SceneInfo): void {
    // One scene after another keeps the map from before the first.
    if (!this.activeScene() && !this.beforeScene) {
      const query = Object.fromEntries(
        Object.entries(this.route.snapshot.queryParams).filter(
          ([k]) => k !== 'scene' && k !== 'view',
        ),
      );
      this.beforeScene = { query, view: this.levels.currentView() };
    }
    // The camera goes to the scene, not after a vehicle.
    this.follow.stop();
    this.frame.clear();
    // No value of the scene's link is the echo of this page's write, even one that equals what it wrote last.
    this.link.writes.forget();
    this.sceneLayers = null;
    this.boundaries.heldLevel.set(null);
    // The card and the banner answer in this frame; the layers follow when the router hands the link back. The scene
    // id counts as this page's own write, so its echo keeps the choice (a "Leave scene" pressed meanwhile stays).
    this.activeScene.set(scene);
    this.link.writes.remember({ scene: scene.id });
    // Until the scene's link lands, the page writes no link of its own: one would replace the scene's on its way.
    this.travel(
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: sceneMapQuery(scene, this.formerIds()),
        queryParamsHandling: 'merge',
        replaceUrl: false,
      }),
    );
    const place = scene.view.place;
    if (place) {
      this.camera.fitTo(place);
      return;
    }
    if (this.frame.applies(scene)) {
      // One flight, once the values say where to.
      this.frame.ask(scene, true);
      return;
    }
    const box = sceneBox(scene, this.levels.bbox());
    const fine = scene.view.level === this.levels.fineLevel();
    if (box) {
      this.camera
        .map()
        ?.fitBox(
          box,
          this.panels.fitPadding(),
          fine ? 12 : DETAIL_ZOOM - 0.5,
          fine ? DETAIL_ZOOM : 0,
        );
    }
  }

  /**
   * "Leave scene" (owner, 2026-12-05: keeping the scene's layers read as "Leave does nothing"): the banner goes at
   * once, and the map goes back to how it was before the scene opened, its layers through the link (as `openScene`
   * brings the scene's) and its camera; a scene that came with the link leaves to the page's defaults. The watch list
   * and the area drawn are the reader's, not the scene's: they stay as they are now.
   */
  leaveScene(): void {
    this.follow.stop();
    this.frame.clear();
    this.sceneLayers = null;
    this.activeScene.set(null);
    const before = this.beforeScene;
    this.beforeScene = null;
    this.link.writes.forget();
    this.boundaries.heldLevel.set(null);
    this.travel(
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { ...before?.query, ...this.pins.params(), ...this.area.params() },
        replaceUrl: false,
      }),
    );
    if (!(before?.view && this.camera.map()?.flyToView(before.view))) {
      this.camera.resetView();
    }
  }

  /**
   * The scene still open once the page has settled on `params`: the first settled write records the scene's layers,
   * and any later change to them (fill, period, compare, overlays, measures, value view) leaves the scene.
   */
  sceneAfter(params: Params, scene: SceneInfo | null): string | null {
    if (!scene) {
      // Left by Back or a link too: the next scene keeps the map from before it, not from before this one.
      this.sceneLayers = null;
      this.beforeScene = null;
      this.frame.clear();
      return null;
    }
    const signature = sceneLayerSignature(params);
    if (this.sceneLayers?.id !== scene.id) {
      this.sceneLayers = { id: scene.id, signature };
      return scene.id;
    }
    if (this.sceneLayers.signature === signature) {
      return scene.id;
    }
    this.sceneLayers = null;
    // The reader changed a layer: the map is theirs now, "Leave" has nothing to go back to.
    this.beforeScene = null;
    this.frame.clear();
    this.activeScene.set(null);
    return null;
  }

  /** Frames the scene of an opening link that has no view or place of its own (run in an effect; once). */
  frameLinked(): void {
    const scene = this.activeScene();
    const loaded = this.scenes().length > 0 && this.geography.entities().length > 0;
    untracked(() => {
      const query = this.link.query;
      this.framesLinked ??= !!query.scene() && !query.place() && !parseView(query.view());
      if (this.framesLinked && loaded) {
        this.framesLinked = false;
        if (scene && this.frame.applies(scene)) {
          this.frame.ask(scene, false);
        }
      }
    });
  }

  /** The page writes no link of its own while a scene's navigation is on its way. */
  private travel(navigation: Promise<boolean>): void {
    this.sceneNavigation.set(navigation);
    void navigation.finally(() => {
      if (this.sceneNavigation() === navigation) {
        this.sceneNavigation.set(null);
      }
    });
  }
}
