import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { CHART_INK, MAP_INK, ratingColor, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { DatasetInfo } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { DISTANCE_BANDS } from '../../../shared/analytics/distance-bands';
import { ColorScale } from '../../../shared/colour/color-scale';
import { PlaceNames } from '../../../shared/geography/place-names';
import { mapAttribution } from '../../../shared/map/attribution';
import {
  ChoroplethMapComponent,
  MapBoundaries,
  MapOverlay,
} from '../../../shared/map/choropleth-map/choropleth-map.component';
import { MapHighlight } from '../../../shared/map/map-highlight';
import {
  SwatchEntry,
  SwatchLegendComponent,
} from '../../../shared/map/swatch-legend/swatch-legend.component';
import { bandLabel } from './distance-texts';

/** Low to high without a better side (ADR-0095): yellow for the nearest band, dark green for the farthest,
 * with wider steps where the greens are dark. One per band. */
export const BAND_COLOURS = [0, 0.1, 0.2, 0.3, 0.4, 0.6, 0.8, 1].map((t) => ratingColor(t));

/** A legend entry with the places it brings out on the map. */
type LegendEntry = SwatchEntry & { readonly highlight: MapHighlight };

/**
 * The map of the bands (ADR-0146): each place in its band's colour, those in no band grey, the borders of the larger
 * places over them, a legend with counts that brings out its places. Shows where the bands are, never a value.
 */
@Component({
  selector: 'lx-distance-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChoroplethMapComponent, SwatchLegendComponent],
  templateUrl: './distance-map.component.html',
  styleUrl: './distance-map.component.scss',
})
export class DistanceMapComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly theme = inject(COLOR_THEME);

  /** The ids of each band. */
  readonly bands = input.required<readonly (readonly string[])[]>();
  readonly level = input.required<GeoLevel>();
  /** The dataset of the distances, credited on the map. */
  readonly dataset = input.required<DatasetInfo>();
  /** A place's tooltip lines. */
  readonly describePlace = input.required<(id: string) => readonly string[]>();

  private readonly places = computed(() => this.geography.atLevel(this.level()));
  protected readonly hasBoundaries = computed(() =>
    this.catalog.boundaryLevels().includes(this.level()),
  );
  protected readonly values = computed<ReadonlyMap<string, number>>(
    () => new Map(this.bands().flatMap((ids, band) => ids.map((id) => [id, band] as const))),
  );
  protected readonly scale: ColorScale = {
    classes: BAND_COLOURS.map((color, i) => ({ color, from: i, to: i })),
    noDataColor: CHART_INK.noData,
    colorFor: (band) =>
      band === undefined ? CHART_INK.noData : (BAND_COLOURS[band] ?? CHART_INK.noData),
    unranked: true,
  };

  protected readonly highlight = signal<MapHighlight>(null);
  protected hoverEntry(at: number | null): void {
    this.highlight.set(at === null ? null : (this.legend()[at]?.highlight ?? null));
  }
  readonly legend = computed((): LegendEntry[] => {
    const theme = this.theme();
    return [
      ...this.bands().map((ids, index) => ({
        color: themedColor(BAND_COLOURS[index], theme),
        label: bandLabel(DISTANCE_BANDS[index]),
        highlight: { kind: 'class' as const, index },
        count: ids.length,
      })),
      {
        color: themedColor(CHART_INK.noData, theme),
        label: $localize`:Legend entry of the map of the Distance tab for the large cities and the places left out@@distance.map.noBand:In no band`,
        highlight: { kind: 'noData' as const },
        count: this.places().length - this.values().size,
      },
    ];
  });

  protected readonly placeName = (id: string): string | undefined => this.placeNames.known(id);
  protected readonly bbox = computed(() => this.catalog.country()?.bbox ?? null);
  protected readonly attribution = computed(() =>
    mapAttribution(
      this.catalog.boundarySource(this.level())?.attribution ?? '',
      [this.dataset()],
      (ids) => this.catalog.sources(ids),
    ),
  );
  private readonly tiles = computed(() => {
    const tiles = this.catalog.boundaryTiles(this.level());
    return tiles
      ? {
          url: new URL(this.dataSource.artifactUrl(tiles.path), document.baseURI).href,
          layer: tiles.layer,
          ids: this.places().map((p) => p.id),
        }
      : null;
  });
  private readonly boundaryFile = rxResource({
    params: () => (this.hasBoundaries() && !this.tiles() ? this.level() : undefined),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly boundaries = computed<MapBoundaries | undefined>(
    () => this.tiles() ?? valueOf(this.boundaryFile),
  );
  protected readonly boundariesFailed = computed(() => !!this.boundaryFile.error());
  /** The level the places lie in (the municipalities' counties), when it has boundaries. */
  private readonly outerLevel = computed(() => {
    const parent = this.places().find((p) => p.parentId)?.parentId;
    const level = parent ? this.geography.entity(parent)?.level : undefined;
    return level && this.catalog.boundaryLevels().includes(level) ? level : undefined;
  });
  private readonly outerBoundaries = rxResource({
    params: () => (this.hasBoundaries() ? this.outerLevel() : undefined),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly overlay = computed<MapOverlay | null>(() => {
    const boundaries = valueOf(this.outerBoundaries);
    const level = this.outerLevel();
    return boundaries && level
      ? {
          boundaries,
          color: MAP_INK.line,
          width: 1.2,
          attribution: this.catalog.boundarySource(level)?.attribution ?? '',
        }
      : null;
  });
  protected readonly borders = computed(() => {
    if (!this.overlay()) {
      return null;
    }
    const places = lowerFirst(this.catalog.levelPlural(this.outerLevel()));
    return {
      color: themedColor(MAP_INK.line, this.theme()),
      text: $localize`:Under the legend of the map of the Distance tab, beside a sample of the line; PLACES is the level above in the plural, such as counties@@distance.map.borders:Thicker lines: the borders between ${places}:places:`,
    };
  });
}
