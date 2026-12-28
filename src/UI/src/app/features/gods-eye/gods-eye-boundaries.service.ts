import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { MAP_INK } from '../../core/theme/palette';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { GeoLevel } from '../../interfaces/geography';
import { featureBounds } from '../../shared/map/geometry';
import { defaultMapLevel } from '../../shared/map/map-levels';
import { valueOf } from '../../core/stores/resource-value';
import { lowerFirst } from '../../core/i18n/text';
import {
  isTiled,
  MapBoundaries,
  MapOverlay,
  MapTileBoundaries,
} from '../../shared/map/choropleth-map/choropleth-map.component';
import { GodsEyeLayerChoice } from './gods-eye-layer-choice.service';
import { GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyeLink } from './gods-eye-link.service';
import { GodsEyePlace } from './gods-eye-place.service';

/**
 * The level God's Eye fills and the boundaries it draws. With two boundary levels (counties and municipalities), the
 * map fills the coarse level when zoomed out and the fine level from `DETAIL_ZOOM`, if the layer's dataset is
 * published at that level; the other level is drawn as outlines on top (`borders=`). A level above the pair
 * (development regions, ADR-0035) is filled for a dataset published at neither of the pair, or while one of its places
 * is selected and the map is zoomed out. A level published as vector tiles (ADR-0016 amendment) is read tile by tile;
 * otherwise the fine GeoJSON is downloaded once it is needed. The period player holds the level while it plays.
 */
@Injectable()
export class GodsEyeBoundaries {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly link = inject(GodsEyeLink);
  private readonly levels = inject(GodsEyeLevels);
  private readonly place = inject(GodsEyePlace);
  private readonly choice = inject(GodsEyeLayerChoice);

  /**
   * The level held while the period player plays (plan 04g, question 6): the map still zooms, but the level filled
   * stays, so zooming does not end the play. Pausing or stopping releases it, and so does choosing a place of another
   * level (`releaseHold`): the level then follows the zoom again, and a level change ends the play.
   */
  readonly heldLevel = signal<GeoLevel | null>(null);
  /** Level the current layer should be drawn at: the held one while a play runs, else `zoomFillLevel`. */
  readonly wantedFillLevel = computed<GeoLevel | null>(
    () => this.heldLevel() ?? this.zoomFillLevel(),
  );
  /** Level the current layer should be drawn at, given the zoom and the levels it has values at. */
  readonly zoomFillLevel = computed<GeoLevel | null>(() => {
    const coarse = this.levels.coarseLevel();
    const fine = this.levels.fineLevel();
    const layer = this.choice.option();
    const held = this.choice.layerGeoLevels();
    // A selected place of a level above the pair, zoomed out: its level, if the layer has values there.
    const selected = this.place.selectedEntity()?.level;
    if (
      selected &&
      this.levels.extraLevels().includes(selected) &&
      !this.levels.detailed() &&
      (!layer || held.includes(selected))
    ) {
      return selected;
    }
    if (!layer) {
      return this.levels.detailed() ? fine : coarse;
    }
    const hasFine = !!fine && held.includes(fine);
    const hasCoarse = !!coarse && held.includes(coarse);
    if (!hasCoarse && !hasFine) {
      return defaultMapLevel(this.levels.mapLevels(), held);
    }
    return (this.levels.detailed() && hasFine) || !hasCoarse ? fine : coarse;
  });
  /** The level above the pair whose GeoJSON is needed: the one filled, or the one of the selected place. */
  private readonly extraWanted = computed<GeoLevel | undefined>(() => {
    const extra = this.levels.extraLevels();
    const filled = this.wantedFillLevel();
    const selected = this.place.selectedEntity()?.level;
    return [filled, selected].find((l): l is GeoLevel => !!l && extra.includes(l));
  });
  private readonly extraBoundaries = rxResource({
    params: () => this.extraWanted(),
    stream: ({ params }) => this.geography.boundaries(params),
  });

  /** Set once the fine boundaries are needed; they are large, so they are not fetched before that. */
  private readonly fineWanted = signal(false);
  /** Set when the fine level's tiles could not be read: the GeoJSON is used instead. */
  private readonly fineTilesFailed = signal(false);

  /** The fine level as vector tiles, when the catalog publishes them (and they can be read). */
  private readonly fineTiles = computed<MapTileBoundaries | null>(() => {
    const fine = this.levels.fineLevel();
    const tiles = this.catalog.boundaryTiles(fine);
    if (!fine || !tiles || this.fineTilesFailed()) {
      return null;
    }
    return {
      url: new URL(this.dataSource.artifactUrl(tiles.path), document.baseURI).href,
      layer: tiles.layer,
      ids: this.geography.atLevel(fine).map((e) => e.id),
    };
  });

  readonly coarseBoundaries = rxResource({
    params: () => this.levels.coarseLevel() ?? undefined,
    stream: ({ params }) => this.geography.boundaries(params),
  });
  /** The fine GeoJSON, only for catalogs without fine tiles (or when they fail). */
  private readonly fineBoundaries = rxResource({
    params: () =>
      this.fineWanted() && !this.fineTiles() ? (this.levels.fineLevel() ?? undefined) : undefined,
    stream: ({ params }) => this.geography.boundaries(params),
  });
  private readonly fineCollection = computed<MapBoundaries | undefined>(
    () => this.fineTiles() ?? valueOf(this.fineBoundaries),
  );
  /** Set once a fine place has to be framed; the bounds file of a tiled level is fetched then. */
  readonly fineBoundsWanted = signal(false);
  private readonly fineBounds = rxResource({
    params: () =>
      this.fineBoundsWanted() && this.fineTiles()
        ? (this.levels.fineLevel() ?? undefined)
        : undefined,
    stream: ({ params }) => this.geography.bounds(params),
  });
  readonly fineLoading = this.fineBoundaries.isLoading;
  private readonly fineFailed = computed(() => !!this.fineBoundaries.error());
  readonly boundaryError = computed(() => !!this.coarseBoundaries.error());

  /** Level actually filled: the wanted one, or the coarse one while the fine boundaries load (or failed). */
  readonly fillLevel = computed<GeoLevel | null>(() => {
    const wanted = this.wantedFillLevel();
    const coarse = this.levels.coarseLevel();
    if (wanted && wanted === this.levels.fineLevel() && !this.fineCollection()) {
      return coarse;
    }
    if (wanted && this.levels.extraLevels().includes(wanted) && !valueOf(this.extraBoundaries)) {
      // While the regions load: the counties, when the layer has values there (or there is no layer).
      const held = this.choice.layerGeoLevels();
      return !this.choice.option() || (!!coarse && held.includes(coarse)) ? coarse : wanted;
    }
    return wanted;
  });
  readonly fillCollection = computed<MapBoundaries | undefined>(() => {
    const level = this.fillLevel();
    if (level === this.levels.coarseLevel()) {
      return valueOf(this.coarseBoundaries);
    }
    return level === this.levels.fineLevel() ? this.fineCollection() : this.extraCollection();
  });
  /** The extra level's GeoJSON, once loaded and only while it is the one filled. */
  private readonly extraCollection = computed<MapBoundaries | undefined>(() =>
    this.extraWanted() === this.fillLevel() ? valueOf(this.extraBoundaries) : undefined,
  );
  readonly fillIsFine = computed(
    () => !!this.levels.fineLevel() && this.fillLevel() === this.levels.fineLevel(),
  );
  /** The places of the level filled. */
  readonly fillPlaceIds = computed(() => {
    const level = this.fillLevel();
    return new Set(level ? this.geography.atLevel(level).map((p) => p.id) : []);
  });
  readonly fillLevelName = computed(() => this.levels.levelName(this.fillLevel()));
  /** The fill level's plural in a sentence ("counties"), for the legend's distribution strip. */
  readonly fillPlaces = computed(() => lowerFirst(this.catalog.levelPlural(this.fillLevel())));

  // ── Outlines ──
  readonly showBorders = linkedSignal({
    source: () => ({ link: { borders: this.link.query.borders() }, deps: null }),
    computation: this.link.writes.follow(({ borders }) => borders !== '0'),
  });

  /** County borders over a municipality fill; thin municipality outlines over a county fill when zoomed in. */
  readonly overlay = computed<MapOverlay | null>(() => {
    if (!this.showBorders()) {
      return null;
    }
    const coarse = valueOf(this.coarseBoundaries);
    const fine = this.fineCollection();
    if (this.extraCollection() && coarse) {
      // County outlines inside a region fill.
      return {
        boundaries: coarse,
        color: this.choice.layerKey() ? MAP_INK.separator : MAP_INK.line,
        width: 0.6,
        attribution: this.levels.attributionFor(this.levels.coarseLevel()),
      };
    }
    if (this.fillIsFine() && coarse) {
      return {
        boundaries: coarse,
        color: MAP_INK.line,
        width: 1.4,
        attribution: this.levels.attributionFor(this.levels.coarseLevel()),
      };
    }
    if (!this.fillIsFine() && this.levels.detailed() && fine) {
      return {
        boundaries: fine,
        color: this.choice.layerKey() ? MAP_INK.separator : MAP_INK.line,
        width: 0.4,
        attribution: this.levels.attributionFor(this.levels.fineLevel()),
      };
    }
    return null;
  });
  /**
   * With a layer, each place's outline takes its own colour at full strength (`tintOutlines`) over the faint fill;
   * with no fill the borders need ink to be visible on the basemap.
   */
  readonly outlineColor = computed(() =>
    this.choice.layerKey() ? MAP_INK.separator : MAP_INK.line,
  );
  readonly outlineWidth = computed(() =>
    this.choice.layerKey() ? (this.fillIsFine() ? 1 : 2) : this.fillIsFine() ? 0.5 : 1,
  );

  /** Explains why the map shows the level it shows. */
  readonly levelHint = computed<string | null>(() => {
    const fine = this.levels.fineLevel();
    const dataset = this.choice.option()?.dataset;
    if (!fine || this.heldLevel()) {
      return null;
    }
    const fineName = lowerFirst(this.levels.levelName(fine));
    if (this.wantedFillLevel() === fine && !this.fineCollection()) {
      return this.fineFailed()
        ? $localize`:The finer boundaries failed to load; the map stays at the coarser level (first level capitalised, second lower-case)@@godsEye.layers.fineFailed:${this.levels.levelName(fine)}:fineLevel: boundaries could not be loaded; showing ${lowerFirst(this.fillLevelName())}:shownLevel:.`
        : null;
    }
    if (dataset && !dataset.geoLevels.includes(fine) && this.levels.detailed()) {
      return $localize`:Zoomed in, but the mapped dataset has no finer level (lower-case level name)@@godsEye.layers.onlyLevel:This dataset is published by ${lowerFirst(this.fillLevelName())}:level: only.`;
    }
    const held = this.choice.layerGeoLevels();
    if (dataset && !held.includes(fine) && this.levels.detailed()) {
      return $localize`:Zoomed in, but the mapped indicator has no values at the finer level, which its dataset has for others (lower-case level name)@@godsEye.layers.onlyLevelIndicator:This indicator is published by ${lowerFirst(this.fillLevelName())}:level: only.`;
    }
    if (!this.levels.detailed() && !this.fillIsFine() && (!dataset || held.includes(fine))) {
      return $localize`:Hint under the indicator choice (lower-case level name, e.g. municipality)@@godsEye.layers.zoomIn:Zoom in to see each ${fineName}:level:.`;
    }
    return null;
  });

  /** The player started (true) or paused or stopped (false): holds the level filled now, or releases it. */
  hold(playing: boolean): void {
    this.heldLevel.set(playing ? this.fillLevel() : null);
  }

  /** A place of another level than the one held was chosen: the level follows the zoom again (a manual change). */
  releaseHold(id: string | null): void {
    const held = this.heldLevel();
    const level = this.geography.entity(id)?.level;
    if (held && level && level !== held) {
      this.heldLevel.set(null);
    }
  }

  /** Latches the fine boundaries once they are drawn or a place at that level is selected (run in an effect). */
  wantFineWhenNeeded(): void {
    const fine = this.levels.fineLevel();
    if (
      fine &&
      (this.levels.detailed() ||
        this.wantedFillLevel() === fine ||
        this.place.selectedEntity()?.level === fine)
    ) {
      this.fineWanted.set(true);
    }
  }

  /** The fine boundaries' tiles could not be read: draw that level from its GeoJSON instead. */
  onBoundaryTilesFailed(url: string): void {
    if (url === this.fineTiles()?.url) {
      this.fineTilesFailed.set(true);
    }
  }

  /** A place's extent: from its polygon (GeoJSON levels) or from the bounds file of a tiled level. */
  placeBounds(id: string): readonly [number, number, number, number] | null {
    const county = valueOf(this.coarseBoundaries)?.features.find((f) => f.id === id);
    if (county) {
      return featureBounds(county);
    }
    const region = valueOf(this.extraBoundaries)?.features.find((f) => f.id === id);
    if (region) {
      return featureBounds(region);
    }
    const fine = this.fineCollection();
    if (!fine) {
      return null;
    }
    if (!isTiled(fine)) {
      const feature = fine.features.find((f) => f.id === id);
      return feature ? featureBounds(feature) : null;
    }
    return valueOf(this.fineBounds)?.bounds[id] ?? null;
  }
}
