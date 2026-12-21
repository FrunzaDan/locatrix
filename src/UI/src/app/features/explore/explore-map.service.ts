import {
  computed,
  effect,
  inject,
  Injectable,
  linkedSignal,
  signal,
  Signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { take } from 'rxjs';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { MAP_INK } from '../../core/theme/palette';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { GeoLevel } from '../../interfaces/geography';
import { mapAttribution } from '../../shared/map/attribution';
import { featureBounds } from '../../shared/map/geometry';
import { valueOf } from '../../core/stores/resource-value';
import {
  ChoroplethMapComponent,
  MapBoundaries,
  MapOverlay,
  MapTileBoundaries,
} from '../../shared/map/choropleth-map/choropleth-map.component';
import { ExploreSelection } from './explore-selection.service';

/**
 * The map's layers: the shown level's boundaries (vector tiles when the catalog publishes them, else GeoJSON), the
 * county borders over the municipality fill, their attribution, and bringing a selected small place into view.
 */
@Injectable()
export class ExploreMap {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly selection = inject(ExploreSelection);
  private map: Signal<ChoroplethMapComponent | undefined> = signal(undefined);

  /** The component hands over its map (`viewChild`), which the camera moves. */
  connect(map: Signal<ChoroplethMapComponent | undefined>): void {
    this.map = map;
  }

  /**
   * The level whose boundaries are drawn: the map level, once it is settled. Until then the map keeps what it has at
   * that level or waits, so an indicator's opening never fetches or flashes boundaries it will not use.
   */
  private readonly drawnLevel = linkedSignal<
    { readonly level: GeoLevel | null; readonly settled: boolean },
    GeoLevel | null
  >({
    source: () => ({ level: this.selection.mapLevel(), settled: this.selection.levelSettled() }),
    computation: (now, previous) =>
      now.settled || previous?.value === now.level ? now.level : null,
  });
  /** Levels whose tiles could not be read: drawn from their GeoJSON instead. */
  private readonly failedTiles = signal<readonly GeoLevel[]>([]);
  /** The map level as vector tiles (ADR-0016 amendment), when the catalog publishes them. */
  readonly tiles = computed<MapTileBoundaries | null>(() => {
    const level = this.drawnLevel();
    const tiles = this.catalog.boundaryTiles(level);
    if (!level || !tiles || this.failedTiles().includes(level)) {
      return null;
    }
    return {
      url: new URL(this.dataSource.artifactUrl(tiles.path), document.baseURI).href,
      layer: tiles.layer,
      ids: this.selection.places().map((p) => p.id),
    };
  });
  /** The map level's GeoJSON, unless it is drawn from tiles. */
  readonly boundaries = rxResource({
    params: () => (this.tiles() ? undefined : (this.drawnLevel() ?? undefined)),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  /** County borders drawn over the municipality fill. */
  private readonly coarseBoundaries = rxResource({
    params: () =>
      this.selection.isFine() ? (this.selection.coarseLevel() ?? undefined) : undefined,
    stream: ({ params }) => this.geography.boundaries(params),
  });
  readonly overlay = computed<MapOverlay | null>(() => {
    const coarse = valueOf(this.coarseBoundaries);
    return this.selection.isFine() && coarse
      ? {
          boundaries: coarse,
          color: MAP_INK.line,
          width: 1.2,
          attribution: this.attributionFor(this.selection.coarseLevel()),
        }
      : null;
  });
  readonly boundaryCollection = computed<MapBoundaries | undefined>(
    () => this.tiles() ?? valueOf(this.boundaries),
  );
  readonly loadingMessage = computed(() =>
    this.boundaries.isLoading()
      ? $localize`:Over the map while the boundaries load@@places.explore.loadingBoundaries:Loading boundaries…`
      : $localize`:Over the map while the values load@@places.explore.loadingObservations:Loading observations…`,
  );
  readonly bbox = computed(() => this.catalog.country()?.bbox ?? null);
  /** Boundary attribution, plus the dataset's own licence attribution when it has one (ODbL, ADR-0018). */
  readonly boundaryAttribution = computed(() =>
    mapAttribution(
      this.attributionFor(this.selection.mapLevel()),
      [this.selection.option()?.dataset],
      (ids) => this.catalog.sources(ids),
    ),
  );

  /** A place from the link to bring into view once the map level's boundaries are there. */
  readonly pendingFit = signal<string | null>(null);

  constructor() {
    // Bring a small place from the link into view once the level's boundaries (or tiles) are there.
    effect(() => {
      const id = this.pendingFit();
      if (!id || (!this.tiles() && !valueOf(this.boundaries))) {
        return;
      }
      untracked(() => {
        this.pendingFit.set(null);
        if (this.selection.selectedId() === id && this.selection.isFine()) {
          this.frame(id);
        }
      });
    });
  }

  /** From the table: select the place and, for small areas, bring it into view. */
  selectFromTable(id: string): void {
    this.selection.selectEntity(id);
    if (!this.selection.isFine() || this.selection.selectedId() !== id) {
      return;
    }
    this.frame(id);
  }

  /** Frames a place of the fine level on the map. */
  private frame(id: string): void {
    const level = this.selection.mapLevel();
    if (this.tiles() && level) {
      // Tiled levels publish each place's extent; their polygons are never downloaded whole.
      this.geography
        .bounds(level)
        .pipe(take(1))
        .subscribe({
          next: (file) => {
            const bounds = file.bounds[id];
            if (bounds && this.selection.selectedId() === id) {
              this.map()?.fitBox(bounds, 48, 11);
            }
          },
          error: () => undefined, // the place stays selected; the camera does not move
        });
      return;
    }
    const feature = valueOf(this.boundaries)?.features.find((f) => f.id === id);
    const bounds = feature ? featureBounds(feature) : null;
    if (bounds) {
      this.map()?.fitBox(bounds, 48, 11);
    }
  }

  /** The level's tiles could not be read: draw it from its GeoJSON. */
  onBoundaryTilesFailed(url: string): void {
    const level = this.selection.mapLevel();
    if (level && url === this.tiles()?.url) {
      this.failedTiles.update((levels) => [...levels, level]);
    }
  }

  /** The boundary source's attribution of a level, for the map and the downloads. */
  attributionFor(level: GeoLevel | null): string {
    return (level && this.catalog.boundarySource(level)?.attribution) || '';
  }
}
