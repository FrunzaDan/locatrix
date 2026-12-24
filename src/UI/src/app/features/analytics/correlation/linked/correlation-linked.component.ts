import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { formatNumber, formatValue } from '../../../../core/i18n/format';
import { lowerFirst } from '../../../../core/i18n/text';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../../core/stores/geography-store.service';
import { valueOf } from '../../../../core/stores/resource-value';
import { CATEGORICAL, CHART_INK } from '../../../../core/theme/palette';
import { COLOR_THEME } from '../../../../core/theme/theme.service';
import { themedColor } from '../../../../core/theme/palette';
import { ColorScale } from '../../../../shared/colour/color-scale';
import { listSeparator } from '../../../../shared/geography/place-names';
import { mapAttribution } from '../../../../shared/map/attribution';
import { ChoroplethMapComponent } from '../../../../shared/map/choropleth-map/choropleth-map.component';
import { MapHighlight } from '../../../../shared/map/map-highlight';
import {
  SwatchEntry,
  SwatchLegendComponent,
} from '../../../../shared/map/swatch-legend/swatch-legend.component';
import type {
  MapBoundaries,
  MapTileBoundaries,
} from '../../../../shared/map/choropleth-map/choropleth-map.component';
import { PlacePreviewDirective } from '../../../../shared/place-preview/place-preview.directive';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { placeLink } from '../../../../shared/url/app-links';
import { CorrelationData } from '../correlation-data.service';
import { CorrelationSelection } from '../correlation-selection.service';
import { LinkPreset } from './correlation-linked';
import { CorrelationLink } from './correlation-link.service';
import { PlaceNames } from '../../../../shared/geography/place-names';
import { PointsAtDirective } from '../../../../shared/pointed-place/points-at.directive';

/** How many picked places are named before "and N more". */
const NAMED = 24;
/** Map colours: picked out in the first categorical colour, the rest grey (neither says better or worse). */
const PICKED = CATEGORICAL[0];
const NOT_PICKED = CHART_INK.axis;

/**
 * "Pick out places" under the 2D correlation chart (idea 5, ADR-0080 amendment): draw a box on the chart, or take the
 * places above or below its trend or the highest fifth on an axis; the picked places are named as links, their
 * medians set beside all places', and a map (loaded when opened) shows them, a click on a place adding or removing it.
 * Nothing is concluded: the chart's own reading stays the only result. Off for sensitive data (ADR-0048).
 */
@Component({
  selector: 'lx-correlation-linked',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PointsAtDirective,
    ChoroplethMapComponent,
    IconComponent,
    MatButton,
    PlacePreviewDirective,
    RouterLink,
    SwatchLegendComponent,
  ],
  templateUrl: './correlation-linked.component.html',
  styleUrl: './correlation-linked.component.scss',
  host: { '(document:keydown.escape)': 'link.boxing.set(false)' },
})
export class CorrelationLinkedComponent {
  protected readonly link = inject(CorrelationLink);
  private readonly data = inject(CorrelationData);
  private readonly selection = inject(CorrelationSelection);
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly theme = inject(COLOR_THEME);

  protected readonly is3d = this.selection.is3d;
  protected readonly xAxis = this.data.xAxis;
  protected readonly yAxis = this.data.yAxis;
  private readonly level = computed(() => this.selection.chosenLevel() ?? null);
  private readonly levelNoun = computed(() =>
    lowerFirst(this.catalog.levelPlural(this.level() ?? undefined)),
  );

  protected readonly status = computed(() => {
    const s = this.link.summary();
    const total = formatNumber(this.data.points().length);
    return s
      ? $localize`:How many places of the correlation chart are picked out; placeholders are two numbers and a plural noun such as counties@@linkedMap.status.some:${formatNumber(s.count)}:count: of ${total}:total: ${this.levelNoun()}:places: picked out.`
      : $localize`:Nothing of the correlation chart is picked out yet@@linkedMap.status.none:No place picked out.`;
  });

  /** The picked places A–Z, the first {@link NAMED} named. */
  protected readonly named = computed(() => {
    const picked = this.link.selected();
    const places = this.data
      .points()
      .filter((p) => picked.has(p.id))
      .sort((a, b) => a.name.localeCompare(b.name));
    const shown = places.slice(0, NAMED);
    return {
      shown,
      separator: listSeparator(shown.map((p) => p.name)),
      more: Math.max(0, places.length - NAMED),
    };
  });
  protected readonly moreText = computed(() => {
    const more = this.named().more;
    return more > 0
      ? $localize`:After the names of the picked places when not all are named; the placeholder is a number@@linkedMap.names.more:and ${formatNumber(more)}:count: more`
      : '';
  });

  protected formatX(value: number): string {
    return formatValue(value, this.xAxis().unit, this.xAxis().decimals);
  }

  protected formatY(value: number): string {
    return formatValue(value, this.yAxis().unit, this.yAxis().decimals);
  }

  protected preset(preset: LinkPreset): void {
    this.link.preset(preset);
  }

  protected placeCommands(id: string): readonly string[] {
    return placeLink(id).commands;
  }

  protected toggled(event: Event): void {
    this.link.mapOpen.set((event.target as HTMLDetailsElement).open);
  }

  // ---- The map ----

  protected readonly hasBoundaries = computed(() => {
    const level = this.level();
    return !!level && this.catalog.boundaryLevels().includes(level);
  });
  private readonly places = computed(() => {
    const level = this.level();
    return level ? this.geography.atLevel(level) : [];
  });
  private readonly onChart = computed(() => new Map(this.data.points().map((p) => [p.id, p])));
  /** 1 for a picked place, 0 for one on the chart that is not; places without both values have none. */
  protected readonly mapValues = computed<ReadonlyMap<string, number>>(() => {
    const picked = this.link.selected();
    return new Map(this.data.points().map((p) => [p.id, picked.has(p.id) ? 1 : 0]));
  });
  protected readonly mapScale: ColorScale = {
    classes: [
      { color: NOT_PICKED, from: 0, to: 0 },
      { color: PICKED, from: 1, to: 1 },
    ],
    noDataColor: CHART_INK.noData,
    colorFor: (value) =>
      value === undefined ? CHART_INK.noData : value === 1 ? PICKED : NOT_PICKED,
    unranked: true,
  };
  /** The legend entry pointed at: the map dims its other places. */
  protected readonly highlight = signal<MapHighlight>(null);
  protected hoverEntry(at: number | null): void {
    this.highlight.set(at === null ? null : (this.legend()[at]?.highlight ?? null));
  }
  protected readonly legend = computed((): (SwatchEntry & { highlight: MapHighlight })[] => {
    const theme = this.theme();
    const picked = this.link.selected().size;
    const onChart = this.data.points().length;
    return [
      {
        color: themedColor(PICKED, theme),
        label: $localize`:Legend entry of the linked map for the places picked out on the chart@@linkedMap.legend.picked:Picked out`,
        highlight: { kind: 'class', index: 1 },
        count: picked,
      },
      {
        color: themedColor(NOT_PICKED, theme),
        label: $localize`:Legend entry of the linked map for the places on the chart not picked out@@linkedMap.legend.notPicked:On the chart, not picked out`,
        highlight: { kind: 'class', index: 0 },
        count: Math.max(0, onChart - picked),
      },
      {
        color: themedColor(CHART_INK.noData, theme),
        label: $localize`:Legend entry of the linked map for places without both values@@linkedMap.legend.noValue:At least one of the two values is missing`,
        highlight: { kind: 'noData' },
        count: null,
      },
    ];
  });
  /** A place's tooltip: picked or not, and its two values. */
  protected readonly describePlace = computed(() => {
    const byId = this.onChart();
    const picked = this.link.selected();
    const x = this.xAxis();
    const y = this.yAxis();
    return (id: string): readonly string[] => {
      const p = byId.get(id);
      if (!p) {
        return [
          $localize`:Tooltip of a place of the linked map without both values@@linkedMap.tooltip.noValue:Not on the chart: at least one of the two values is missing.`,
        ];
      }
      return [
        picked.has(id)
          ? $localize`:Tooltip of a place picked out on the linked map, which a click removes@@linkedMap.tooltip.picked:Picked out. Click to remove it.`
          : $localize`:Tooltip of a place not picked out on the linked map, which a click adds@@linkedMap.tooltip.notPicked:Click to pick it out.`,
        `${x.label}: ${this.formatX(p.x)}`,
        `${y.label}: ${this.formatY(p.y)}`,
      ];
    };
  });
  protected readonly placeName = (id: string): string | undefined => this.placeNames.known(id);
  protected readonly bbox = computed(() => this.catalog.country()?.bbox ?? null);
  protected readonly mapLabel = computed(
    () =>
      $localize`:Accessible name of the linked map of the correlation chart; the placeholder is a plural noun such as counties@@linkedMap.map.label:Map of the ${this.levelNoun()}:places: picked out on the chart`,
  );
  protected readonly attribution = computed(() => {
    const level = this.level();
    const own = level ? (this.catalog.boundarySource(level)?.attribution ?? '') : '';
    return mapAttribution(
      own,
      [this.selection.xOption()?.dataset, this.selection.yOption()?.dataset],
      (ids) => this.catalog.sources(ids),
    );
  });
  private readonly tiles = computed<MapTileBoundaries | null>(() => {
    const level = this.level();
    const tiles = level ? this.catalog.boundaryTiles(level) : null;
    return tiles
      ? {
          url: new URL(this.dataSource.artifactUrl(tiles.path), document.baseURI).href,
          layer: tiles.layer,
          ids: this.places().map((p) => p.id),
        }
      : null;
  });
  /** GeoJSON boundaries only when the map is open, the level has boundaries and no tiles. */
  private readonly boundaryFile = rxResource({
    params: () =>
      this.link.mapOpen() && this.hasBoundaries() && !this.tiles()
        ? (this.level() ?? undefined)
        : undefined,
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly boundaries = computed<MapBoundaries | undefined>(
    () => this.tiles() ?? valueOf(this.boundaryFile),
  );
  protected readonly boundariesFailed = computed(() => !!this.boundaryFile.error());
}
