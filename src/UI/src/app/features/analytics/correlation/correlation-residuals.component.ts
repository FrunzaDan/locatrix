import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { DatasetInfo, IndicatorDirection, SourceInfo } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import {
  differenceDecimals,
  differenceUnit,
  formatDifference,
  isPercentUnit,
} from '../../../shared/analytics/value-view-difference';
import { placeLink } from '../../../shared/url/app-links';
import { mapAttribution } from '../../../shared/map/attribution';
import { ColorScale } from '../../../shared/colour/color-scale';
import { MoreRowsComponent, rowsShown } from '../more-rows.component';
import type { ReadingPoint } from './correlation-reading';
import {
  PlaceResidual,
  ResidualClass,
  residualRows,
  residualScale,
  residualsFromTrend,
} from './correlation-residuals';
import { downloadCsv, slug } from '../../../shared/export/export';
import { formatNumber, formatValue } from '../../../core/i18n/format';
import { formatLocale } from '../../../core/i18n/locale';
import { CHART_INK, themedColor } from '../../../core/theme/palette';
import { valueOf } from '../../../core/stores/resource-value';
import type { LinearFit } from '../../../shared/analytics/stats';
import { lowerFirst } from '../../../core/i18n/text';
import type { AxisSpec } from '../../../shared/charts/scatter-chart/scatter-chart.component';
import { ChoroplethMapComponent } from '../../../shared/map/choropleth-map/choropleth-map.component';
import { MapHighlight } from '../../../shared/map/map-highlight';
import {
  SwatchEntry,
  SwatchLegendComponent,
} from '../../../shared/map/swatch-legend/swatch-legend.component';
import type {
  MapBoundaries,
  MapTileBoundaries,
} from '../../../shared/map/choropleth-map/choropleth-map.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import {
  residualClassLabel,
  residualMapLabel,
  residualPlaceLines,
  residualSideText,
  signed,
} from './residual-texts';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { PlaceNames } from '../../../shared/geography/place-names';
import { PointsAtDirective } from '../../../shared/pointed-place/points-at.directive';

/**
 * "Above or below the trend" under the 2D correlation chart (wave 19, agent R): a collapsible map of the level's places
 * coloured by their standardised distance from the chart's trend line (utils/correlation-residuals.ts), a legend in
 * words, a table (place, X, Y, expected Y, difference, SD) and a CSV with the credits. Nothing loads until it is opened.
 * Without boundaries for the level only the table is shown. Sensitive data (ADR-0048): only the places the chart names
 * as far from the trend are coloured and listed, alphabetically. Not used for a two-source chart (no trend).
 */
@Component({
  selector: 'lx-correlation-residuals',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PointsAtDirective,
    ScrollHintDirective,
    ChoroplethMapComponent,
    IconComponent,
    MatButton,
    MoreRowsComponent,
    RouterLink,
    SourceAttributionComponent,
    SwatchLegendComponent,
  ],
  templateUrl: './correlation-residuals.component.html',
  styleUrl: './correlation-residuals.component.scss',
})
export class CorrelationResidualsComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly theme = inject(COLOR_THEME);

  /** The places with both values, as published or computed (never log10). */
  readonly points = input.required<readonly ReadingPoint[]>();
  /** The chart's trend, in plotted values. */
  readonly fit = input.required<LinearFit>();
  readonly logX = input(false);
  readonly logY = input(false);
  /** Y's direction; undefined when it has none. */
  readonly direction = input<IndicatorDirection | undefined>(undefined);
  /** Either axis is sensitive (ADR-0048): only `named` places are coloured and listed. */
  readonly sensitive = input(false);
  /** The places the chart names as far from the trend (the reading's ≥ 2 SD outliers). */
  readonly named = input<readonly string[]>([]);
  readonly level = input.required<GeoLevel>();
  readonly x = input.required<AxisSpec>();
  readonly y = input.required<AxisSpec>();
  /** The axes' names for the map's accessible name and the file name. */
  readonly xName = input('');
  readonly yName = input('');
  /** The datasets on the axes (a dataset's own licence goes into the map's attribution). */
  readonly datasets = input<readonly (DatasetInfo | undefined)[]>([]);
  readonly sources = input<readonly SourceInfo[]>([]);
  /** Lines the CSV ends with: the axes' notes, computed values and the credits (from the panel). */
  readonly csvNotes = input<readonly string[]>([]);

  /** Open or closed; the panel keeps it, so the section stays open from one case to the next. */
  readonly open = model(false);
  protected readonly placesNotPeople = PLACES_NOT_PEOPLE;

  protected readonly residuals = computed(() =>
    residualsFromTrend(this.points(), this.fit(), { logX: this.logX(), logY: this.logY() }),
  );
  private readonly namedIds = computed(() => new Set(this.named()));
  private readonly scaleOf = computed(() => {
    const r = this.residuals();
    return r
      ? residualScale(r, {
          direction: this.direction(),
          sensitive: this.sensitive(),
          named: this.namedIds(),
        })
      : null;
  });
  private readonly byId = computed(
    () => new Map((this.residuals()?.places ?? []).map((p) => [p.id, p] as const)),
  );

  protected readonly hasBoundaries = computed(() =>
    this.catalog.boundaryLevels().includes(this.level()),
  );
  protected readonly levelName = computed(() => this.catalog.levelName(this.level()));
  protected readonly levelNoun = computed(() => lowerFirst(this.levelName()));
  private readonly places = computed(() => this.geography.atLevel(this.level()));

  /** The legend: each class with places, in words, and "no value" when a place of the level has none. */
  /** The legend entry pointed at: the map dims its other places. */
  protected readonly highlight = signal<MapHighlight>(null);
  protected hoverEntry(at: number | null): void {
    this.highlight.set(at === null ? null : (this.legend()[at]?.highlight ?? null));
  }
  protected readonly legend = computed((): (SwatchEntry & { highlight: MapHighlight })[] => {
    const scale = this.scaleOf();
    if (!scale) {
      return [];
    }
    const theme = this.theme();
    const counts = new Map<number, number>();
    for (const i of this.mapValues().values()) {
      counts.set(i, (counts.get(i) ?? 0) + 1);
    }
    const entries: (SwatchEntry & { highlight: MapHighlight })[] = scale.classes.map(
      (c, index) => ({
        color: themedColor(c.color, theme),
        label: residualClassLabel(c),
        highlight: { kind: 'class', index },
        count: counts.get(index) ?? 0,
      }),
    );
    const missing = this.places().filter((p) => !this.byId().has(p.id)).length;
    return missing > 0 && this.hasBoundaries()
      ? [
          ...entries,
          {
            color: themedColor(scale.noDataColor, theme),
            label: $localize`:Legend entry of the residual map for places without both values@@residuals.panel.noValue:At least one of the two values is missing`,
            highlight: { kind: 'noData' } as const,
            count: missing,
          },
        ]
      : entries;
  });

  /** Each place's class as an index into the scale's classes: the map colours by it, its tooltip says it in words. */
  protected readonly mapValues = computed<ReadonlyMap<string, number>>(() => {
    const scale = this.scaleOf();
    const values = new Map<string, number>();
    if (!scale) {
      return values;
    }
    for (const p of this.residuals()?.places ?? []) {
      const c = scale.classOf(p);
      const i = c ? scale.classes.indexOf(c) : -1;
      if (i >= 0) {
        values.set(p.id, i);
      }
    }
    return values;
  });
  protected readonly mapScale = computed<ColorScale>(() => {
    const classes = this.scaleOf()?.classes ?? [];
    const noData = this.scaleOf()?.noDataColor ?? CHART_INK.noData;
    return {
      classes: classes.map((c, i) => ({ color: c.color, from: i, to: i })),
      noDataColor: noData,
      colorFor: (value) => (value === undefined ? noData : (classes[value]?.color ?? noData)),
      unranked: true,
    };
  });
  /** The tooltip of a place: where it is from the trend in words, and its values. */
  protected readonly describePlace = computed(() => {
    const byId = this.byId();
    const scale = this.scaleOf();
    const sensitive = this.sensitive();
    return (id: string): readonly string[] => {
      const p = byId.get(id);
      const c = scale?.classOf(p);
      return residualPlaceLines(
        p && c ? { place: p, cls: c } : null,
        {
          y: (v) => this.formatY(v),
          sd: (v) => signed(v, 1),
        },
        sensitive,
      );
    };
  });
  protected readonly placeName = (id: string): string | undefined => this.placeNames.known(id);
  protected readonly bbox = computed(() => this.catalog.country()?.bbox ?? null);
  protected readonly mapLabel = computed(() =>
    residualMapLabel(this.yName(), this.xName(), this.levelNoun()),
  );
  protected readonly attribution = computed(() => {
    const own = this.catalog.boundarySource(this.level())?.attribution ?? '';
    return mapAttribution(own, this.datasets(), (ids) => this.catalog.sources(ids));
  });

  private readonly tiles = computed<MapTileBoundaries | null>(() => {
    const level = this.level();
    const tiles = this.catalog.boundaryTiles(level);
    return tiles
      ? {
          url: new URL(this.dataSource.artifactUrl(tiles.path), document.baseURI).href,
          layer: tiles.layer,
          ids: this.places().map((p) => p.id),
        }
      : null;
  });
  /** GeoJSON boundaries only when the section is open, the level has boundaries and no tiles. */
  private readonly boundaryFile = rxResource({
    params: () => (this.open() && this.hasBoundaries() && !this.tiles() ? this.level() : undefined),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly boundaries = computed<MapBoundaries | undefined>(
    () => this.tiles() ?? valueOf(this.boundaryFile),
  );
  protected readonly boundariesFailed = computed(() => !!this.boundaryFile.error());

  /** The table's rows: every place farthest above first; for sensitive data only the named places, A–Z. */
  protected readonly rows = computed(() => {
    const r = this.residuals();
    return r
      ? residualRows(r, {
          sensitive: this.sensitive(),
          named: this.namedIds(),
          locale: formatLocale(),
        })
      : [];
  });
  protected readonly ratio = computed(() => this.residuals()?.ratio ?? false);
  /** How many rows are drawn; back to one page when the rows change. */
  protected readonly rowsShown = rowsShown(this.rows);
  /** The rows drawn, as written. */
  protected readonly tableRows = computed(() =>
    this.rows()
      .slice(0, this.rowsShown())
      .map((p) => ({
        id: p.id,
        name: p.name,
        link: placeLink(p.id),
        x: this.formatX(p.x),
        y: this.formatY(p.y),
        expected: this.formatY(p.expected),
        difference: this.formatDifference(p),
        sd: signed(p.sd, 1),
        side: residualSideText(p.sd > 0 ? 'above' : 'below'),
      })),
  );

  protected toggled(event: Event): void {
    this.open.set((event.target as HTMLDetailsElement).open);
  }

  private formatX(value: number): string {
    return formatValue(value, this.x().unit, this.x().decimals);
  }

  private formatY(value: number): string {
    return formatValue(value, this.y().unit, this.y().decimals);
  }

  private formatDifference(p: PlaceResidual): string {
    if (this.ratio()) {
      return signed(p.difference * 100, 0, (v) => `${formatNumber(v, 0)} %`);
    }
    const y = this.y();
    // A difference of two percentages is in percentage points, "%" only for a relative change (the ratio above).
    return isPercentUnit(y.unit)
      ? formatDifference(
          p.difference,
          differenceUnit(y.unit),
          differenceDecimals(y.unit, y.decimals),
        )
      : signed(p.difference, y.decimals, (v) => this.formatY(v));
  }

  protected classOf(p: PlaceResidual): ResidualClass | undefined {
    return this.scaleOf()?.classOf(p);
  }

  protected exportCsv(): void {
    const r = this.residuals();
    if (!r) {
      return;
    }
    const sensitive = this.sensitive();
    const x = this.x();
    const y = this.y();
    const header = [
      'geo_id',
      lowerFirst(this.levelName()) || 'name',
      `${x.label} [${x.unit}]`,
      `${y.label} [${y.unit}]`,
      `expected_y [${y.unit}]`,
      r.ratio
        ? 'y_over_expected_minus_1'
        : `difference [${isPercentUnit(y.unit) ? differenceUnit(y.unit) : y.unit}]`,
      sensitive ? 'side' : 'residual_sd',
    ];
    const rows = this.rows().map((p) => [
      p.id,
      this.geography.name(p.id),
      p.x,
      p.y,
      p.expected,
      p.difference,
      sensitive ? (p.sd > 0 ? 'above' : 'below') : Number(p.sd.toFixed(4)),
    ]);
    const fit = this.fit();
    const notes = [
      $localize`:CSV note of the residual table; the trend line is in the values as plotted (log10 on a log axis)@@residuals.panel.csvTrend:Trend line (least squares, as drawn on the chart): Y = ${fit.intercept.toPrecision(6)}:intercept: + ${fit.slope.toPrecision(6)}:slope: × X; expected_y is the line's Y at the place's X.`,
      $localize`:CSV note of the residual table on the standard deviation@@residuals.panel.csvSd:residual_sd = (Y − expected Y) divided by the standard deviation of all places' distances from the line (${r.spread.toPrecision(6)}:sd:), in the values as plotted.`,
      ...(this.logX() || this.logY()
        ? [
            $localize`:CSV note of the residual table when an axis has a log scale@@residuals.panel.csvLog:A log axis is plotted as log10 of its values: the line and the distances are computed on those, the columns keep the values.`,
          ]
        : []),
      ...(sensitive
        ? [
            $localize`:CSV note of the residual table for sensitive data (ADR-0048)@@residuals.panel.csvSensitive:Sensitive data: only the places the chart names as far from the trend (2 standard deviations or more), in alphabetical order; places are not ranked.`,
          ]
        : []),
      PLACES_NOT_PEOPLE,
      ...this.csvNotes(),
    ];
    downloadCsv(`${slug(`${this.yName()}-vs-${this.xName()}-trend`)}.csv`, header, rows, notes);
  }
}

export const PLACES_NOT_PEOPLE = $localize`:Caveat of the residual map and table (ecological fallacy)@@residuals.panel.placesNotPeople:These are places, not people: a place above or below the trend says nothing about any person living there, and not why it differs.`;
