import { computed, inject, Injectable, signal } from '@angular/core';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { GeoLevel } from '../../interfaces/geography';
import { mapLevels } from '../../shared/map/map-levels';
import { lowerFirst } from '../../core/i18n/text';
import { MapView } from '../../shared/map/choropleth-map/choropleth-map.component';
import { GodsEyeLink } from './gods-eye-link.service';
import { parseView } from './map-url-state';

/** From this zoom on, the map shows the finer boundary level (municipalities) when there is one. */
export const DETAIL_ZOOM = 8;

/**
 * The boundary levels of God's Eye and the zoom that chooses between them: the drill-down pair and the levels above it
 * (`shared/map/map-levels.ts`, ADR-0035), the camera's view, and the levels' names in the page's sentences.
 */
@Injectable()
export class GodsEyeLevels {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly link = inject(GodsEyeLink);

  readonly boundaryLevels = computed<GeoLevel[]>(
    () =>
      this.catalog
        .country()
        ?.levels.filter((l) => l.hasBoundaries)
        .map((l) => l.id) ?? [],
  );
  /** The drill-down pair and the levels above it (development regions). */
  readonly mapLevels = computed(() => mapLevels(this.boundaryLevels()));
  /** Level filled when zoomed out (counties). */
  readonly coarseLevel = computed<GeoLevel | null>(() => this.mapLevels().coarse);
  /** Level filled when zoomed in (municipalities), if the catalog publishes its boundaries. */
  readonly fineLevel = computed<GeoLevel | null>(() => this.mapLevels().fine);
  /** Levels above the coarse one, filled only as described on the page. */
  readonly extraLevels = computed(() => this.mapLevels().extra);

  readonly initialView = computed(() => parseView(this.link.query.view()));
  /** The camera as the map last reported it; null until it moves. */
  readonly currentView = signal<MapView | null>(null);
  private readonly zoom = computed(() => (this.currentView() ?? this.initialView())?.zoom ?? 0);
  readonly detailed = computed(() => !!this.fineLevel() && this.zoom() >= DETAIL_ZOOM);

  readonly countryName = computed(
    () => this.geography.country()?.name ?? this.geography.countryCode,
  );
  readonly bbox = computed(() => this.catalog.country()?.bbox ?? null);

  /** Level name inside a sentence. */
  levelNoun(level: GeoLevel | null | undefined): string {
    return lowerFirst(this.levelName(level));
  }

  levelName(level: GeoLevel | null | undefined): string {
    return (
      this.catalog.country()?.levels.find((l) => l.id === level)?.name ??
      $localize`:Name of a boundary level the catalog does not name@@godsEye.layers.unknownLevel:Area`
    );
  }

  /** The level drawn as outlines over a fill of `level`. */
  otherLevel(level: GeoLevel | null): GeoLevel | null {
    return level === this.coarseLevel() ? this.fineLevel() : this.coarseLevel();
  }

  attributionFor(level: GeoLevel | null): string {
    return (level && this.catalog.boundarySource(level)?.attribution) || '';
  }
}
