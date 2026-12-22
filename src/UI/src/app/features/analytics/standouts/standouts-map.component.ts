import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { formatNumber } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { CHART_INK, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { DatasetInfo, IndicatorDirection } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { featureBounds } from '../../../shared/map/geometry';
import { standoutClasses, standoutClassOf } from '../../../shared/analytics/standouts';
import {
  rankTooltip,
  signedZ,
  standoutClassLabel,
  standoutSideText,
} from '../../../shared/analytics/standouts-texts';
import { ColorScale } from '../../../shared/colour/color-scale';
import { mapAttribution } from '../../../shared/map/attribution';
import {
  ChoroplethMapComponent,
  MapBoundaries,
  MapTileBoundaries,
} from '../../../shared/map/choropleth-map/choropleth-map.component';
import { MapHighlight } from '../../../shared/map/map-highlight';
import {
  SwatchEntry,
  SwatchLegendComponent,
} from '../../../shared/map/swatch-legend/swatch-legend.component';
import { StandoutRowData } from './standouts-report';
import { PlaceNames } from '../../../shared/geography/place-names';

/**
 * The Stand-outs tab's map (ADR-0087): the level's places coloured by their z class (within ±1, 1 to 3, 3 or more on
 * each side; `standoutClasses`), a legend in words with counts that focuses its places, a tooltip with the side, z, the
 * ranks and the value; grey where a place lacks the indicator or a control. Nothing without boundaries for the level.
 */
@Component({
  selector: 'lx-standouts-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChoroplethMapComponent, SwatchLegendComponent],
  template: `
    @if (hasBoundaries()) {
      <div class="map-block">
        <lx-swatch-legend
          class="legend"
          [entries]="legend()"
          label="Map colours"
          i18n-label="
            Accessible name of the legend of the stand-out map@@standouts.panel.legendLabel"
          (hovered)="hoverEntry($event)"
        />
        @if (boundariesFailed()) {
          <p
            class="lx-muted"
            role="status"
            i18n="
              Shown instead of the stand-out map when the boundaries could not be
              loaded@@standouts.panel.boundariesFailed"
          >
            The boundaries could not be loaded; the lists and the table below have the same places.
          </p>
        } @else {
          @defer (on immediate) {
            <lx-choropleth-map
              class="map"
              [boundaries]="boundaries()"
              [values]="mapValues()"
              [scale]="mapScale()"
              [bbox]="bbox()"
              [basemapStyle]="null"
              [showLegend]="false"
              [highlight]="highlight()"
              [selectedId]="selectedId()"
              (entitySelected)="placeSelected.emit($event)"
              [describePlace]="describePlace()"
              [placeName]="placeName"
              [attribution]="attribution()"
              [ariaLabel]="mapLabel()"
            />
          } @placeholder {
            <div class="map map-placeholder"></div>
          }
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .map-block {
      display: grid;
      grid-template-columns: 260px minmax(0, 1fr);
      gap: 16px;
      align-items: start;
      margin-bottom: 16px;
    }
    @media (max-width: 720px) {
      .map-block {
        grid-template-columns: 1fr;
      }
    }
    .map {
      display: block;
      height: 420px;
      border: 1px solid var(--lx-border);
      border-radius: var(--lx-radius-md);
      overflow: hidden;
    }
    .legend {
      display: block;
    }
  `,
})
export class StandoutsMapComponent {
  readonly level = input.required<GeoLevel>();
  /** The fitted places with their values. */
  readonly rows = input.required<readonly StandoutRowData[]>();
  /** The indicator's direction when it has a better side; undefined: above and below only. */
  readonly direction = input<IndicatorDirection | undefined>(undefined);
  /** What the ranks are worded by (`rankDirection`): absent for a total. */
  readonly ranksBy = input<IndicatorDirection | undefined>(undefined);
  /** The selected place (`soplace`): outlined and framed on the map; null: none. */
  readonly selectedId = input<string | null>(null);
  /** A place picked on the map. */
  readonly placeSelected = output<string>();
  readonly indicatorName = input('');
  /** The datasets of the indicator and the controls (their licences go into the map's attribution). */
  readonly datasets = input<readonly DatasetInfo[]>([]);
  /** Formats an indicator value for the tooltip. */
  readonly format = input<(value: number) => string>((v) => formatNumber(v));

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly theme = inject(COLOR_THEME);

  private readonly map = viewChild(ChoroplethMapComponent);
  private readonly classes = computed(() => standoutClasses(this.direction()));
  private readonly places = computed(() => this.geography.atLevel(this.level()));
  private readonly byId = computed(() => new Map(this.rows().map((r) => [r.id, r])));

  protected readonly hasBoundaries = computed(() =>
    this.catalog.boundaryLevels().includes(this.level()),
  );
  protected readonly highlight = signal<MapHighlight>(null);
  protected readonly mapValues = computed<ReadonlyMap<string, number>>(() => {
    const classes = this.classes();
    const values = new Map<string, number>();
    for (const p of this.rows()) {
      const c = standoutClassOf(p.z, classes);
      if (c) {
        values.set(p.id, classes.indexOf(c));
      }
    }
    return values;
  });
  protected readonly mapScale = computed<ColorScale>(() => {
    const classes = this.classes();
    return {
      classes: classes.map((c, i) => ({ color: c.color, from: i, to: i })),
      noDataColor: CHART_INK.noData,
      colorFor: (value) =>
        value === undefined ? CHART_INK.noData : (classes[value]?.color ?? CHART_INK.noData),
      unranked: true,
    };
  });
  protected readonly legend = computed((): (SwatchEntry & { highlight: MapHighlight })[] => {
    const theme = this.theme();
    const counts = new Map<number, number>();
    for (const i of this.mapValues().values()) {
      counts.set(i, (counts.get(i) ?? 0) + 1);
    }
    const entries = this.classes().map((c, index) => ({
      color: themedColor(c.color, theme),
      label: standoutClassLabel(c),
      highlight: { kind: 'class', index } as MapHighlight,
      count: counts.get(index) ?? 0,
    }));
    const missing = this.places().filter((p) => !this.mapValues().has(p.id)).length;
    return missing > 0
      ? [
          ...entries,
          {
            color: themedColor(CHART_INK.noData, theme),
            label: NO_VALUE,
            highlight: { kind: 'noData' } as MapHighlight,
            count: missing,
          },
        ]
      : entries;
  });
  protected hoverEntry(at: number | null): void {
    this.highlight.set(at === null ? null : (this.legend()[at]?.highlight ?? null));
  }
  protected readonly describePlace = computed(() => {
    const byId = this.byId();
    const classes = this.classes();
    const format = this.format();
    return (id: string): readonly string[] => {
      const r = byId.get(id);
      if (!r) {
        return [NO_VALUE];
      }
      const side = standoutSideText(standoutClassOf(r.z, classes)?.sense ?? 'neutral');
      const ranksBy = this.ranksBy();
      return [
        `${side} (z ${signedZ(r.z)})`,
        rankTooltip(r.rank, r.expectedRank, ranksBy),
        format(r.value),
      ];
    };
  });
  protected readonly placeName = (id: string): string | undefined => this.placeNames.known(id);
  protected readonly bbox = computed(() => this.catalog.country()?.bbox ?? null);
  protected readonly mapLabel = computed(() => {
    const indicator = this.indicatorName();
    const level = lowerFirst(this.catalog.levelPlural(this.level()));
    return $localize`:Accessible name of the stand-out map; INDICATOR e.g. Doctors per 1,000, LEVEL e.g. counties@@standouts.panel.mapLabel:Map of ${level}:level: by their distance from what their size and wealth predict on ${indicator}:indicator:`;
  });
  protected readonly attribution = computed(() =>
    mapAttribution(
      this.catalog.boundarySource(this.level())?.attribution ?? '',
      this.datasets(),
      (ids) => this.catalog.sources(ids),
    ),
  );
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
  private readonly boundaryFile = rxResource({
    params: () => (this.hasBoundaries() && !this.tiles() ? this.level() : undefined),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly boundaries = computed<MapBoundaries | undefined>(
    () => this.tiles() ?? valueOf(this.boundaryFile),
  );
  private readonly extents = rxResource({
    params: () => (this.tiles() ? this.level() : undefined),
    stream: ({ params }) => this.geography.bounds(params),
  });
  protected readonly boundariesFailed = computed(() => !!this.boundaryFile.error());

  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // Frame the selected place: from the level's extents (tiled boundaries) or from its polygon. The map may not be
    // drawn yet when the link arrives, so the camera move is retried for a few seconds.
    effect(() => {
      const id = this.selectedId();
      const map = this.map();
      const extents = valueOf(this.extents);
      const features = valueOf(this.boundaryFile)?.features;
      if (!id || !map) {
        return;
      }
      const feature = features?.find((f) => f.id === id);
      const bounds = extents?.bounds[id] ?? (feature ? featureBounds(feature) : null);
      if (!bounds) {
        return;
      }
      untracked(() => {
        let tries = 0;
        const attempt = (): void => {
          if (map.fitBox(bounds, 48, 11) || ++tries > 20) {
            return;
          }
          timer = setTimeout(attempt, 250);
        };
        let timer: ReturnType<typeof setTimeout> | undefined;
        attempt();
        this.destroyRef.onDestroy(() => clearTimeout(timer));
      });
    });
  }
}

const NO_VALUE = $localize`:Legend entry and tooltip of the stand-out map for places without the indicator or a control@@standouts.panel.noValue:No value of the indicator or of a factor held equal`;
