import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import {
  creditLines,
  credits,
  dataDisclaimer,
  datasetCredit,
} from '../../../core/data/download-credits';
import { formatNumber, formatPeriod, formatValue, unitLabel } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { IndicatorOption, parseIndicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { BandSpread, DISTANCE_BANDS } from '../../../shared/analytics/distance-bands';
import { changeBreak } from '../../../shared/analytics/series-breaks';
import { CHANGE_DECIMALS } from '../../../shared/analytics/value-view-change';
import { downloadCsv, slug } from '../../../shared/export/export';
import { ImageFooter } from '../../../shared/export/image-credits';
import { ImageExportComponent } from '../../../shared/export/image-export/image-export.component';
import { PlaceNames } from '../../../shared/geography/place-names';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import { categoryLabel } from '../../../shared/indicators/indicator-traits';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { OpenInComponent } from '../../../shared/ui/open-in/open-in.component';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { AnalyticsQuery, Choice, choiceNotice, PanelUrlReport } from '../analytics-url-state';
import { CHANGE, DistanceUrlState } from '../distance-url-state';
import { ExampleGalleryComponent } from '../example-gallery/example-gallery.component';
import { ExampleNoteComponent } from '../example-gallery/example-note.component';
import { DistanceChartComponent, DistanceLine } from './distance-chart.component';
import { DistanceMapComponent } from './distance-map.component';
import { distanceCsv, distanceNotes } from './distance-report';
import { DistanceSelection } from './distance-selection.service';
import {
  bandLabel,
  bandTick,
  CHANGE_NEEDS_FROM,
  changeName,
  chartLabel,
  chartTitle,
  CITY_NOUN,
  distanceLine,
  FROM_NOUN,
  INDICATOR_NOUN,
  LARGE_CITY,
  nearestLine,
  PERIOD_NOUN,
  SHOW_NOUN,
  tooFew,
  TOWN_LEFT_OUT,
  TOWNS_NOUN,
  VALUES,
  X_NAME,
} from './distance-texts';

/**
 * The Analytics "Distance" tab (ADR-0146): one ranked indicator by the distance of each place from the nearest large
 * city. A line of the middle place of each band at one or two periods, or of the middle % change between them; a table
 * with the places and the middle half of each band, a map of the bands, notes on what was left out. Which indicators
 * hold the distances, and what makes a city large, come from the country's written view. It opens on the first example.
 * Ask and point: computed numbers, never where "it stops". State in the URL (`distance-url-state.ts`).
 */
@Component({
  selector: 'lx-distance-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DistanceChartComponent,
    DistanceMapComponent,
    ExampleGalleryComponent,
    ExampleNoteComponent,
    IconComponent,
    ImageExportComponent,
    IndicatorSelectComponent,
    MatButton,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatSelectModule,
    OpenInComponent,
    ScrollHintDirective,
    SourceAttributionComponent,
    SourceChipComponent,
    ViewStateComponent,
  ],
  providers: [FORM_FIELD_DEFAULTS, DistanceSelection],
  templateUrl: './distance-panel.component.html',
  styleUrl: './distance-panel.component.scss',
})
export class DistancePanelComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly appName = inject(APP_CONFIG).appName;
  protected readonly selection = inject(DistanceSelection);

  readonly diind = input<string>();
  readonly diperiod = input<string>();
  readonly difrom = input<string>();
  readonly dishow = input<string>();
  readonly dicity = input<string>();
  readonly ditowns = input<string>();

  readonly stateChange = output<PanelUrlReport<DistanceUrlState>>();

  protected readonly valuesLabel = VALUES;
  protected readonly changeNeedsFrom = CHANGE_NEEDS_FROM;
  protected readonly xName = X_NAME;
  protected readonly tooFew = tooFew();
  protected readonly ticks = DISTANCE_BANDS.map((b) => ({
    short: bandTick(b),
    label: bandLabel(b),
  }));

  constructor() {
    this.selection.connect({
      diind: this.diind,
      diperiod: this.diperiod,
      difrom: this.difrom,
      dishow: this.dishow,
      dicity: this.dicity,
      ditowns: this.ditowns,
    });
    effect(() => {
      if (!this.ready()) {
        return;
      }
      const query: AnalyticsQuery = {
        diind: this.diind(),
        diperiod: this.diperiod(),
        difrom: this.difrom(),
        dishow: this.dishow(),
        dicity: this.dicity(),
        ditowns: this.ditowns(),
      };
      const state = this.selection.state();
      const notices = this.notices();
      untracked(() => {
        this.lastEmitted = state;
        this.stateChange.emit({ state, notices, query });
      });
    });
  }

  // ---- The link ----

  private readonly ready = computed(
    () =>
      !!this.selection.offer() &&
      this.geography.entities().length > 0 &&
      !this.selection.choosing() &&
      this.selection.periodsKnown(),
  );
  private lastEmitted: DistanceUrlState | null = null;

  /** Why parts of the link were not used; a value that echoes the panel's own last choice is not reported. */
  private notices(): string[] {
    const s = this.selection;
    const last = untracked(() => this.lastEmitted);
    const notice = (
      choice: Choice<string>,
      echo: string | null | undefined,
      noun: string,
      shown: (value: string) => string | null = (value) => value,
    ) =>
      choice.rejected && choice.rejected !== echo
        ? [choiceNotice(noun, choice.rejected, choice.value && shown(choice.value))]
        : [];
    const show = s.showChoice();
    const noChange = last?.show === CHANGE ? [] : [CHANGE_NEEDS_FROM];
    return [
      ...notice(s.indicatorChoice(), last?.indicator, INDICATOR_NOUN, (key) => {
        const o = this.catalog.indicatorOption(parseIndicatorKey(key));
        return o ? `${o.indicator.name} (${o.dataset.title})` : null;
      }),
      ...notice(s.periodChoice(), last?.period, PERIOD_NOUN, formatPeriod),
      ...notice(s.fromChoice(), last?.from, FROM_NOUN),
      ...(show.rejected === CHANGE ? noChange : notice(show, last?.show, SHOW_NOUN)),
      ...notice(s.cityChoice(), last?.city, CITY_NOUN),
      ...notice(s.townsChoice(), null, TOWNS_NOUN),
    ];
  }

  // ---- Words of the country's view ----

  protected readonly heading = computed(() => this.words('title'));
  protected readonly intro = computed(() => this.words('what', 'rule'));
  /** Said close to the last band, which holds the places around medium cities too. */
  protected readonly medium = computed(() => this.words('medium'));

  private words(...keys: readonly string[]): string {
    const view = this.selection.offer()?.view;
    return keys
      .map((key) => view?.text(key) ?? '')
      .filter((text) => text !== '')
      .join(' ');
  }

  // ---- Chart and table ----

  protected readonly chart = viewChild(DistanceChartComponent);

  private readonly indicator = computed(() => this.selection.option()?.indicator);
  protected readonly unit = computed(() =>
    this.selection.changeOn() ? 'percent' : (this.indicator()?.unit ?? ''),
  );
  protected readonly decimals = computed(() =>
    this.selection.changeOn() ? CHANGE_DECIMALS : (this.indicator()?.decimals ?? 0),
  );
  protected readonly unitText = computed(() => unitLabel(this.unit()));
  protected readonly title = computed(() => {
    const [from, period] = [this.selection.from(), this.selection.period()];
    return chartTitle(
      this.indicator()?.name ?? '',
      from && period ? [from, period] : [period ?? ''],
      this.selection.changeOn(),
      this.selection.cityName(),
    );
  });
  protected readonly chartLabel = computed(() => chartLabel(this.title()));
  protected readonly lines = computed<DistanceLine[]>(() =>
    this.selection.series().map((s) => ({
      name:
        s.kind === 'change'
          ? changeName(this.selection.from() ?? '', s.period)
          : formatPeriod(s.period),
      earlier: s.kind === 'earlier',
      values: s.spreads.map((b) => b.stats?.median ?? null),
    })),
  );
  /** Whether any band has enough places to be drawn. */
  protected readonly drawn = computed(() =>
    this.lines().some((l) => l.values.some((v) => v !== null)),
  );
  /** Why nothing is drawn when every change crosses a break in the series (ADR-0106); null otherwise. */
  protected readonly broken = computed(() => {
    const s = this.selection;
    const [from, period, changes] = [s.from(), s.period(), s.changes()];
    return from && period && changes && changes.broken > 0 && changes.values.size === 0
      ? changeBreak(s.crossed().breaks, from, period).text
      : null;
  });
  protected readonly rows = computed(() => {
    const series = this.selection.series();
    return DISTANCE_BANDS.map((band, i) => ({
      label: bandLabel(band),
      places: formatNumber(series[0]?.spreads[i].places ?? 0),
      cells: series.map((s) => s.spreads[i]),
    }));
  });

  protected num(value: number): string {
    return formatNumber(value, this.decimals());
  }

  protected half(cell: BandSpread): string {
    return cell.stats ? `${this.num(cell.stats.q1)} – ${this.num(cell.stats.q3)}` : '';
  }

  protected readonly notes = computed(() =>
    this.selection.series().length > 0
      ? distanceNotes(this.selection, DISTANCE_BANDS, (id) => this.placeNames.name(id))
      : [],
  );

  // ---- Map ----

  protected readonly describePlace = computed(() => {
    const s = this.selection;
    const [offer, distances] = [s.offer(), s.distances()];
    const [large, towns] = [new Set(s.banded().large), new Set(s.banded().towns)];
    return (id: string): readonly string[] => {
      if (large.has(id)) {
        return [LARGE_CITY];
      }
      const km = distances?.km.get(id);
      const city = categoryLabel(offer?.city.indicator, distances?.city.get(id));
      return [
        ...(towns.has(id) ? [TOWN_LEFT_OUT] : []),
        distanceLine(formatValue(km, 'km', offer?.km.indicator.decimals ?? 0)),
        ...(city ? [nearestLine(city)] : []),
      ];
    };
  });

  // ---- Sources and downloads ----

  protected readonly indicatorSources = computed(() =>
    this.catalog.sources(this.selection.option()?.dataset.sourceIds ?? []),
  );
  private readonly used = computed(() =>
    [this.selection.option(), this.selection.offer()?.km].filter((o): o is IndicatorOption => !!o),
  );
  /** The sources of the indicator and of the distances, each once. */
  private readonly valueSources = computed(() =>
    this.catalog.sources([...new Set(this.used().flatMap((o) => o.dataset.sourceIds))]),
  );
  /** Those and the boundaries' source, for the map. */
  protected readonly sources = computed(() => {
    const level = this.selection.level();
    const boundary = level ? this.catalog.boundarySource(level) : undefined;
    const own = this.valueSources();
    return boundary && !own.some((s) => s.id === boundary.id) ? [...own, boundary] : own;
  });

  protected readonly fileName = computed(() => {
    const parts = [this.indicator()?.id, this.selection.from(), this.selection.period()];
    return slug(['distance', ...parts.filter((p) => !!p)].join('-'));
  });

  /** What the screen says of the view beside its numbers, for the downloads. */
  private readonly said = computed(() =>
    [this.intro(), this.medium(), ...this.notes()].filter((n) => n !== ''),
  );

  protected readonly imageFooter = computed<ImageFooter | null>(() =>
    this.drawn()
      ? {
          title: this.title(),
          computed: true,
          notes: [],
          caveats: this.said(),
          attributions: [
            ...new Set(
              this.valueSources()
                .map((s) => s.attribution)
                .filter((a) => !!a),
            ),
          ],
          disclaimer: dataDisclaimer(this.appName),
        }
      : null,
  );

  protected exportCsv(): void {
    const level = this.selection.level();
    if (!level) {
      return;
    }
    const { header, rows } = distanceCsv(this.selection, DISTANCE_BANDS, this.unit());
    const parts = this.used().map((o) =>
      datasetCredit(o.dataset, this.catalog.sources(o.dataset.sourceIds), {
        appName: this.appName,
        indicatorIds: [o.indicator.id],
        levels: [level],
        levelName: (l: GeoLevel) => this.catalog.levelName(l),
      }),
    );
    downloadCsv(`${this.fileName()}.csv`, header, rows, [
      this.title(),
      ...this.said(),
      ...creditLines(credits(parts, this.appName)),
    ]);
  }
}
