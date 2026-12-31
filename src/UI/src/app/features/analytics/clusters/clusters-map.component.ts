import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { CHART_INK, MAP_INK, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { IndicatorOption } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { MeasuredValues, withCoverageGaps } from '../../../shared/analytics/coverage-gaps';
import { ColorScale } from '../../../shared/colour/color-scale';
import { mapAttribution } from '../../../shared/map/attribution';
import {
  ChoroplethMapComponent,
  MapBoundaries,
  MapOverlay,
  MapTileBoundaries,
} from '../../../shared/map/choropleth-map/choropleth-map.component';
import { MapHighlight } from '../../../shared/map/map-highlight';
import {
  SwatchEntry,
  SwatchLegendComponent,
} from '../../../shared/map/swatch-legend/swatch-legend.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { categoryCounts, ClusterClass, ClusterRow, usedClasses } from './clusters-model';
import { classLabel } from './clusters-texts';
import { PlaceNames } from '../../../shared/geography/place-names';

/** A legend entry with the places it brings out on the map. */
type LegendEntry = SwatchEntry & { readonly highlight: MapHighlight };

/**
 * The map of the local clusters (ADR-0086): each counted place in its category's colour (`clusters-model.ts`), places
 * not counted grey, coverage gaps hatched (ADR-0027), the borders of the places' parents over them, a legend in words with counts that brings out its places. The
 * boundaries load only once there is something to draw; without boundaries for the level the panel's table stands in.
 */
@Component({
  selector: 'lx-clusters-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChoroplethMapComponent, IconComponent, SwatchLegendComponent],
  templateUrl: './clusters-map.component.html',
  styleUrl: './clusters-map.component.scss',
})
export class ClustersMapComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly theme = inject(COLOR_THEME);

  /** The counted places with their categories. */
  readonly rows = input.required<readonly ClusterRow[]>();
  /** Every category's colour and sense. */
  readonly classes = input.required<readonly ClusterClass[]>();
  readonly level = input.required<GeoLevel>();
  /** The period's values split into measured ones and coverage gaps. */
  readonly split = input<MeasuredValues | null>(null);
  readonly option = input<IndicatorOption | undefined>(undefined);
  /** The significance level in words, as shown in the heading ("p ≤ 0.05"). */
  readonly significance = input.required<string>();
  /** A counted place's tooltip lines (from the panel, which formats values). */
  readonly placeLines =
    input.required<(row: ClusterRow, cls: ClusterClass | undefined) => string[]>();

  private readonly places = computed(() => this.geography.atLevel(this.level()));
  private readonly counts = computed(() => categoryCounts(this.rows()));
  /** The classes with places, in the legend's order. */
  private readonly shown = computed(() => usedClasses(this.classes(), [...this.counts().keys()]));
  private readonly rowById = computed(() => new Map(this.rows().map((r) => [r.id, r] as const)));

  protected readonly hasBoundaries = computed(() =>
    this.catalog.boundaryLevels().includes(this.level()),
  );
  /** Each counted place's class as an index into the shown classes. */
  protected readonly values = computed<ReadonlyMap<string, number>>(() => {
    const shown = this.shown();
    const values = new Map<string, number>();
    for (const r of this.rows()) {
      const at = shown.findIndex((c) => c.category === r.category);
      if (at >= 0) {
        values.set(r.id, at);
      }
    }
    return values;
  });
  protected readonly scale = computed<ColorScale>(() => {
    const shown = this.shown();
    const noData = CHART_INK.noData;
    const scale: ColorScale = {
      classes: shown.map((c, i) => ({ color: c.color, from: i, to: i })),
      noDataColor: noData,
      colorFor: (value) => (value === undefined ? noData : (shown[value]?.color ?? noData)),
      unranked: true,
    };
    const split = this.split();
    return split ? withCoverageGaps(scale, split) : scale;
  });

  /** The legend entry pointed at: the map dims its other places. */
  protected readonly highlight = signal<MapHighlight>(null);
  protected hoverEntry(at: number | null): void {
    this.highlight.set(at === null ? null : (this.legend()[at]?.highlight ?? null));
  }
  readonly legend = computed((): LegendEntry[] => {
    const theme = this.theme();
    const counts = this.counts();
    const entries: LegendEntry[] = this.shown().map((c, index) => ({
      color: themedColor(c.color, theme),
      label: classLabel(c.category, c.sense),
      highlight: { kind: 'class', index },
      count: counts.get(c.category) ?? 0,
    }));
    const gaps = this.split()?.gaps.size ?? 0;
    const left = this.places().length - this.rows().length - gaps;
    if (left > 0) {
      entries.push({
        color: themedColor(CHART_INK.noData, theme),
        label: $localize`:Legend entry of the clusters map for places without a value or without a neighbour with one@@clusters.panel.notCounted:Not counted (no value, or no neighbour with one)`,
        highlight: { kind: 'noData' },
        count: left,
      });
    }
    return entries;
  });
  protected readonly describePlace = computed(() => {
    const byId = this.rowById();
    const classes = this.classes();
    const lines = this.placeLines();
    const gaps = this.split()?.gaps ?? new Set<string>();
    return (id: string): readonly string[] => {
      const r = byId.get(id);
      if (!r) {
        return [
          gaps.has(id)
            ? $localize`:Tooltip of a place of the clusters map whose value is a coverage gap@@clusters.panel.tooltipGap:Coverage gap: not counted`
            : $localize`:Tooltip of a place of the clusters map that is not counted@@clusters.panel.tooltipNotCounted:Not counted: no value, or no neighbour with one`,
        ];
      }
      return lines(
        r,
        classes.find((k) => k.category === r.category),
      );
    };
  });
  protected readonly placeName = (id: string): string | undefined => this.placeNames.known(id);
  protected readonly bbox = computed(() => this.catalog.country()?.bbox ?? null);
  protected readonly mapLabel = computed(
    () =>
      $localize`:Accessible name of the clusters map; NAME is the indicator, PLACES the level in the plural@@clusters.panel.mapLabel:Map of the local clusters of ${this.option()?.indicator.name ?? ''}:name: by ${lowerFirst(this.catalog.levelPlural(this.level()))}:places:`,
  );
  protected readonly attribution = computed(() => {
    const own = this.catalog.boundarySource(this.level())?.attribution ?? '';
    return mapAttribution(own, [this.option()?.dataset], (ids) => this.catalog.sources(ids));
  });
  private readonly tiles = computed<MapTileBoundaries | null>(() => {
    const tiles = this.catalog.boundaryTiles(this.level());
    return tiles
      ? {
          url: new URL(this.dataSource.artifactUrl(tiles.path), document.baseURI).href,
          layer: tiles.layer,
          ids: this.places().map((p) => p.id),
        }
      : null;
  });
  /** GeoJSON boundaries only when the level has boundaries and no tiles. */
  private readonly boundaryFile = rxResource({
    params: () => (this.hasBoundaries() && !this.tiles() ? this.level() : undefined),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly boundaries = computed<MapBoundaries | undefined>(
    () => this.tiles() ?? valueOf(this.boundaryFile),
  );
  /** The level the places lie in (the municipalities' counties), when it has boundaries: its borders are drawn on top. */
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
  /** What the lines are, under the legend; null without them. */
  protected readonly borders = computed(() => {
    if (!this.overlay()) {
      return null;
    }
    const places = lowerFirst(this.catalog.levelPlural(this.outerLevel()));
    return {
      color: themedColor(MAP_INK.line, this.theme()),
      text: $localize`:Under the legend of the clusters map, beside a sample of the line; PLACES is the level above in the plural, such as counties@@clusters.panel.borders:Thicker lines: the borders between ${places}:places:`,
    };
  });
  protected readonly boundariesFailed = computed(() => !!this.boundaryFile.error());
}
