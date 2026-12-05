import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, map, Observable, of } from 'rxjs';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButton } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { CatalogStore } from '../../services/catalog-store.service';
import { GeographyStore } from '../../services/geography-store.service';
import { ObservationStore } from '../../services/observation-store.service';
import { PlaceStore } from '../../services/place-store.service';
import { PlaceArtifact } from '../../interfaces/place';
import { placeFilesSeries } from '../../utils/place-file-profile';
import { parseIndicatorKey } from '../../interfaces/catalog';
import { LineChartComponent, LineSeries } from '../charts/line-chart/line-chart.component';
import { IconComponent } from '../icon/icon.component';
import { IndicatorSelectComponent } from '../indicator-select/indicator-select.component';
import { RouterLink } from '@angular/router';
import { SourceChipComponent } from '../source-chip/source-chip.component';
import { OpenInComponent } from '../open-in/open-in.component';
import { placeLink } from '../../utils/app-links';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { ValueFlagComponent } from '../value-flag/value-flag.component';
import { downloadCsv, slug } from '../../utils/export';
import { FlaggedPoint, flaggedSeries, flagLegend, ValueFlag } from '../../utils/flags';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { nameCompare } from '../../utils/collation';
import { GeoLevel } from '../../interfaces/geography';
import { creditLines, credits, datasetCredit, dataDisclaimer } from '../../utils/download-credits';
import { formatPeriod, formatValue } from '../../utils/format';
import { bandNote, categoryLabel, isCategorical, traitNotes } from '../../utils/indicator-traits';
import { CATEGORICAL, themedColor } from '../../utils/palette';
import { COLOR_THEME } from '../../services/theme.service';
import { featuredFirst, groupIndicators } from '../../utils/indicator-groups';
import { valueOf } from '../../utils/resource-value';
import { fold } from '../../utils/text';
import {
  choiceNotice,
  CompareUrlState,
  formatList,
  MAX_COMPARED,
  PanelUrlReport,
  parseList,
  placeNotices,
  resolveChoice,
  resolvePlaces,
} from '../../utils/analytics-url-state';
import { ImageExportComponent } from '../image-export/image-export.component';
import { ImageFooter } from '../../utils/image-credits';

/**
 * Compare one indicator over time for up to {@link MAX_COMPARED} entities. The state comes from the page's
 * query parameters (`indicator`, `places`) and goes back to it through `stateChange` once the data has loaded.
 */
@Component({
  selector: 'lx-compare-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ImageExportComponent,
    MatAutocompleteModule,
    MatButton,
    MatChipsModule,
    MatFormFieldModule,
    IconComponent,
    IndicatorSelectComponent,
    LineChartComponent,
    RouterLink,
    SourceAttributionComponent,
    SourceChipComponent,
    OpenInComponent,
    ValueFlagComponent,
    ViewStateComponent,
  ],
  templateUrl: './compare-panel.component.html',
  styleUrl: './compare-panel.component.scss',
})
export class ComparePanelComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly placeStore = inject(PlaceStore);
  private readonly config = inject(APP_CONFIG);
  private readonly byName = nameCompare(this.config.countryContent.collation);
  protected readonly max = MAX_COMPARED;
  protected readonly maximumReached = $localize`:Placeholder of the place search when the maximum number of places is chosen@@data.comparePanel.maximumReached:Maximum reached`;
  protected readonly typeToAdd = $localize`:Placeholder of the place search in the time comparison@@data.comparePanel.typeToAdd:Type to add a place…`;

  /** Indicator key from the URL (`<dataset>/<indicator>`). */
  readonly indicator = input<string>();
  /** Comma-separated place ids from the URL. */
  readonly places = input<string>();
  /** The resolved state, emitted once the catalog and the places are loaded and whenever it changes. */
  readonly stateChange = output<PanelUrlReport<CompareUrlState>>();

  protected readonly groups = computed(() => groupIndicators(this.catalog.indicatorOptions()));
  private readonly keys = computed(() => this.groups().flatMap((g) => g.items.map((i) => i.value)));
  /**
   * The requested indicator if it is published, else the country's first featured one, else the first that may be
   * ranked (ADR-0048; wave 16: chosen from the catalog, never by id).
   */
  private readonly indicatorChoice = computed(() => {
    const f = this.catalog.featured();
    const featured = [...(f?.kpis ?? []), ...(f?.rankings ?? [])];
    return resolveChoice(
      this.indicator(),
      this.keys(),
      featuredFirst(this.keys(), featured, (k) =>
        this.catalog.indicatorOption(parseIndicatorKey(k)),
      )[0] ?? null,
    );
  });
  protected readonly indicatorKey = linkedSignal<string | null>(() => this.indicatorChoice().value);
  protected readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.indicatorKey() ?? '')),
  );
  protected placeCommands(id: string): readonly string[] {
    return placeLink(id).commands;
  }

  protected readonly sources = computed(() =>
    this.catalog.sources(this.option()?.dataset.sourceIds ?? []),
  );

  /** What a downloaded image of the chart says under it (wave 11, agent E; owner, question 6). */
  protected readonly imageFooter = computed<ImageFooter | null>(() => {
    const o = this.option();
    const series = this.series();
    if (!o || series.length === 0) {
      return null;
    }
    const periods = series.flatMap((s) => s.points.map((p) => p.period)).sort();
    const names = series.map((s) => s.name).join(', ');
    const range =
      periods.length > 1 && periods[0] !== periods.at(-1)
        ? `${formatPeriod(periods[0])}–${formatPeriod(periods.at(-1))}`
        : formatPeriod(periods[0]);
    const indicator = o.indicator.name;
    return {
      title: $localize`:Title in the footer of a downloaded comparison chart; INDICATOR, then PLACES and the PERIOD range@@exports.image.compareTitle:${indicator}:indicator:, ${range}:period:: ${names}:places:`,
      computed: false,
      notes: [],
      caveats: [
        ...this.notes(),
        ...(o.indicator.band && series.some((s) => s.band) ? [bandNote(o.indicator.band)] : []),
      ],
      attributions: [
        ...new Set(
          this.sources()
            .map((s) => s.attribution)
            .filter((a) => !!a),
        ),
      ],
      disclaimer: dataDisclaimer(this.config.appName),
    };
  });

  /** Which periods the dataset has; it says whether the dataset is published per year (ADR-0009 amendment). */
  protected readonly outline = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  private readonly perYear = computed(() => {
    const outline = valueOf(this.outline);
    return outline && outline.datasetId === this.option()?.dataset.id ? outline.perYear : undefined;
  });

  /**
   * The compared places' files (ADR-0037), read instead of every year of a dataset published per year: at most
   * {@link MAX_COMPARED} small files, shared by every indicator. A place without one (no files for its level, or a
   * file that fails) is null and the dataset is read instead.
   */
  private readonly filesRequest = computed(
    () => (this.perYear() ? [...this.selection()] : undefined),
    { equal: (a, b) => a?.join() === b?.join() },
  );
  protected readonly placeFiles = rxResource({
    params: () => this.filesRequest(),
    stream: ({ params }) =>
      params.length === 0
        ? of(new Map<string, PlaceArtifact | null>())
        : forkJoin(
            params.map((id) => this.placeFile(id).pipe(map((file) => [id, file] as const))),
          ).pipe(map((entries) => new Map(entries))),
  });
  /** The files last loaded, kept while a newly added place's file loads so the chart does not blink. */
  private readonly files = linkedSignal<
    {
      readonly loading: boolean;
      readonly value: ReadonlyMap<string, PlaceArtifact | null> | undefined;
    },
    ReadonlyMap<string, PlaceArtifact | null> | undefined
  >({
    source: () => ({ loading: this.placeFiles.isLoading(), value: valueOf(this.placeFiles) }),
    computation: (now, previous) => (now.loading ? previous?.value : now.value),
  });
  /** Each compared place's series from its file; null when the dataset is read instead. */
  private readonly fileSeries = computed(() => {
    const option = this.option();
    const files = this.files();
    if (!option || !files || !this.perYear()) {
      return null;
    }
    return placeFilesSeries(
      files,
      // A place added a moment ago joins once its file is in.
      this.selection().filter((id) => files.has(id)),
      option.dataset,
      option.indicator.id,
    );
  });
  /** Every observation of the dataset: a dataset in one file, or one whose places' files cannot give the series. */
  private readonly readDataset = computed(
    () =>
      this.perYear() === false ||
      (this.perYear() === true &&
        !this.placeFiles.isLoading() &&
        (!!this.placeFiles.error() || this.fileSeries() === null)),
  );
  protected readonly index = rxResource({
    params: () => (this.readDataset() ? this.option()?.dataset.id : undefined),
    stream: ({ params }) => this.observations.index(params),
  });
  protected readonly loadError = computed(() => !!this.outline.error() || !!this.index.error());
  protected readonly loading = computed(
    () =>
      this.outline.isLoading() ||
      this.index.isLoading() ||
      (this.placeFiles.isLoading() && this.series().length === 0),
  );

  private placeFile(id: string): Observable<PlaceArtifact | null> {
    const entity = this.geography.entity(id);
    return entity
      ? this.placeStore.place(entity.level, id).pipe(catchError(() => of(null)))
      : of(null);
  }

  /**
   * Entities of the levels the dataset is published at. A place whose parent is at a level with published boundaries
   * is labelled with it ("Florești, Cluj"), so same-named places can be told apart; no level is named here.
   */
  protected readonly entityOptions = computed(() => {
    const levels = this.option()?.dataset.geoLevels ?? [];
    const order = this.catalog.country()?.levels.map((l) => l.id) ?? [];
    const mapped = this.catalog.boundaryLevels();
    return this.geography
      .entities()
      .filter((e) => levels.includes(e.level))
      .map((e) => {
        const parent = this.geography.entity(e.parentId);
        const label =
          parent && mapped.includes(parent.level) ? `${e.name}, ${parent.name}` : e.name;
        return { value: e.id, level: order.indexOf(e.level), label, search: fold(label) };
      })
      .sort((a, b) => a.level - b.level || this.byName(a.label, b.label));
  });

  /**
   * The requested places that have data for the indicator (so compatible places are kept when the indicator
   * changes, as the URL echoes the selection); the country when none is left, unless the user removed them all
   * (`places=`).
   */
  private readonly placeResolution = computed(() =>
    resolvePlaces(
      // A former id (ADR-0023) stands for its place; the URL is rewritten to the current id.
      (parseList(this.places()) ?? []).map((id) => this.geography.currentId(id)),
      (id) => !!this.geography.entity(id),
      new Set(this.entityOptions().map((o) => o.value)),
    ),
  );
  protected readonly selection = linkedSignal<string[]>(() => {
    const ids = this.placeResolution().ids;
    if (ids.length > 0 || this.places() === '') {
      return [...ids];
    }
    const options = untracked(this.entityOptions);
    return options.some((o) => o.value === this.geography.countryCode)
      ? [this.geography.countryCode]
      : options.slice(0, 1).map((o) => o.value);
  });

  private readonly ready = computed(
    () => !!this.catalog.catalog() && this.geography.entities().length > 0,
  );
  /** Last state sent to the page: parameters that merely echo it are not reported again (see notices). */
  private lastEmitted: CompareUrlState | null = null;

  /** Colour slot per entity, kept while it stays selected (colour follows the entity, never its position). */
  private readonly slots = linkedSignal<string[], ReadonlyMap<string, number>>({
    source: this.selection,
    computation: (ids, previous) => {
      const slots = new Map<string, number>();
      for (const id of ids) {
        const slot = previous?.value.get(id);
        if (slot !== undefined) {
          slots.set(id, slot);
        }
      }
      for (const id of ids) {
        if (!slots.has(id)) {
          const used = new Set(slots.values());
          slots.set(
            id,
            CATEGORICAL.findIndex((_, i) => !used.has(i)),
          );
        }
      }
      return slots;
    },
  });

  protected readonly query = signal('');
  private readonly labels = computed(
    () => new Map(this.entityOptions().map((o) => [o.value, o.label] as const)),
  );

  /** Up to 50 matches for the typed text, ignoring case and diacritics (ș/ş, ț/ţ, ă, â, î). */
  protected readonly suggestions = computed(() => {
    const q = fold(this.query().trim());
    const selected = new Set(this.selection());
    return this.entityOptions()
      .filter((o) => !selected.has(o.value) && (!q || o.search.includes(q)))
      .slice(0, 50);
  });

  constructor() {
    effect(() => {
      if (!this.ready()) {
        return;
      }
      const query = { indicator: this.indicator(), places: this.places() };
      const state: CompareUrlState = { indicator: this.indicatorKey(), places: this.selection() };
      const notices = this.notices();
      untracked(() => {
        this.lastEmitted = state;
        this.stateChange.emit({ state, notices, query });
      });
    });
  }

  /**
   * Why parts of the URL were not used. A parameter that equals what this panel last emitted is the echo of the
   * user's own choice (e.g. places left behind by a new indicator) and is not reported.
   */
  private notices(): string[] {
    const last = untracked(() => this.lastEmitted);
    const notices: string[] = [];
    const indicator = this.indicatorChoice();
    if (indicator.rejected && indicator.rejected !== last?.indicator) {
      notices.push(
        choiceNotice(
          $localize`:Noun in the notice that a link's indicator is not available@@data.comparePanel.indicatorNoun:indicator`,
          indicator.rejected,
          this.indicatorLabel(indicator.value),
        ),
      );
    }
    if (!last || this.places() !== formatList(last.places)) {
      notices.push(...placeNotices(this.placeResolution(), (id) => this.entityName(id)));
    }
    return notices;
  }

  private indicatorLabel(key: string | null): string | null {
    const o = this.catalog.indicatorOption(parseIndicatorKey(key ?? ''));
    return o ? `${o.indicator.name} (${o.dataset.title})` : null;
  }

  protected entityName(id: string): string {
    return this.labels().get(id) ?? this.geography.name(id);
  }

  protected removeLabel(name: string): string {
    return $localize`:Accessible name of the button that removes a place from the time comparison@@data.comparePanel.remove:Remove ${name}:place:`;
  }

  /** The theme drawn (D12): swatches show the colours the chart draws. */
  private readonly theme = inject(COLOR_THEME);

  protected ink(color: string): string {
    return themedColor(color, this.theme());
  }

  protected colorOf(id: string): string {
    return CATEGORICAL[this.slots().get(id) ?? 0];
  }

  protected add(id: string): void {
    this.selection.update((ids) =>
      ids.includes(id) || ids.length >= MAX_COMPARED ? ids : [...ids, id],
    );
  }

  protected remove(id: string): void {
    this.selection.update((ids) => ids.filter((x) => x !== id));
  }

  protected readonly series = computed<LineSeries[]>(() => {
    const option = this.option();
    const fromFiles = this.fileSeries();
    const index = valueOf(this.index);
    if (!option || (!fromFiles && (!index || index.datasetId !== option.dataset.id))) {
      return [];
    }
    const pointsOf = (id: string) =>
      fromFiles
        ? (fromFiles.get(id) ?? [])
        : flaggedSeries(index!, option.dataset, option.indicator.id, id);
    // The model band around each line (ADR-0041 amendment), from the dataset's bound indicators.
    const band = option.indicator.band;
    const files = this.files();
    const boundOf = (indicatorId: string): ((id: string) => FlaggedPoint[]) => {
      const fromBoundFiles =
        fromFiles && files
          ? placeFilesSeries(
              files,
              this.selection().filter((id) => files.has(id)),
              option.dataset,
              indicatorId,
            )
          : null;
      return (id) =>
        fromBoundFiles
          ? (fromBoundFiles.get(id) ?? [])
          : index
            ? flaggedSeries(index, option.dataset, indicatorId, id)
            : [];
    };
    const low = band ? boundOf(band.low) : null;
    const high = band ? boundOf(band.high) : null;
    return this.selection()
      .map((id) => {
        const lows = low?.(id) ?? [];
        const highs = high?.(id) ?? [];
        return {
          id,
          name: this.geography.name(id),
          color: this.colorOf(id),
          points: pointsOf(id),
          ...(band && lows.length > 0 && highs.length > 0
            ? { band: { label: band.label, low: lows, high: highs } }
            : {}),
        };
      })
      .filter((s) => s.points.length > 0);
  });
  /** Category codes make no line (ADR-0048): the comparison is the table only. */
  protected readonly categorical = computed(() => isCategorical(this.option()?.indicator));
  /** The sensitivity note and money basis of the values (ADR-0048, ADR-0046), under the table and in the CSV. */
  protected readonly notes = computed(() => traitNotes(this.option()?.indicator));

  private readonly lookup = computed(
    () =>
      new Map(
        this.series().map(
          (s) => [s.id, new Map(s.points.map((p) => [p.period, p.value]))] as const,
        ),
      ),
  );
  /** Place id → period → the source's flag on that value (ADR-0009 amendment). */
  private readonly flags = computed(
    () =>
      new Map(
        this.series().map(
          (s) =>
            [
              s.id,
              new Map(s.points.flatMap((p) => (p.flag ? [[p.period, p.flag] as const] : []))),
            ] as const,
        ),
      ),
  );
  /** "b = break in time series; p = provisional" for the values in the table, or null. */
  protected readonly flagLegend = computed(() =>
    flagLegend([...this.flags().values()].flatMap((m) => [...m.values()])),
  );
  protected readonly tablePeriods = computed(() =>
    [...new Set(this.series().flatMap((s) => s.points.map((p) => p.period)))].sort().reverse(),
  );

  protected cell(id: string, period: string): string {
    const o = this.option();
    const value = this.lookup().get(id)?.get(period);
    return (
      (value !== undefined && categoryLabel(o?.indicator, value)) ||
      formatValue(value, o?.indicator.unit ?? '', o?.indicator.decimals ?? 0)
    );
  }

  protected flagAt(id: string, period: string): ValueFlag | undefined {
    return this.flags().get(id)?.get(period);
  }

  protected period(p: string): string {
    return formatPeriod(p);
  }

  protected exportCsv(): void {
    const o = this.option();
    if (!o) {
      return;
    }
    const series = this.series();
    // A flag column after each place's values when the source flags any compared value, as in dataset CSVs.
    const flags = this.flags();
    const flagged = [...flags.values()].some((m) => m.size > 0);
    const rows = this.tablePeriods().map((p) => [
      p,
      ...series.flatMap((s) => {
        const value = this.lookup().get(s.id)?.get(p) ?? null;
        return flagged ? [value, flags.get(s.id)?.get(p)?.label ?? null] : [value];
      }),
    ]);
    // Sources, licences (the dataset's own one included, e.g. ODbL) and computed values of the places compared.
    const appName = this.config.appName;
    const levels = [...new Set(series.map((s) => this.geography.entity(s.id)?.level))].filter(
      (l): l is GeoLevel => !!l,
    );
    const levelName = (l: GeoLevel) => this.catalog.levelName(l);
    const notes = [
      `${o.dataset.title}; ${o.indicator.name} (${o.indicator.unit})`,
      ...this.notes(),
      ...creditLines(
        credits(
          [
            datasetCredit(o.dataset, this.sources(), {
              appName,
              indicatorIds: [o.indicator.id],
              levels,
              levelName,
            }),
          ],
          appName,
        ),
      ),
    ];
    downloadCsv(
      `${slug(o.indicator.id)}-comparison.csv`,
      [
        'period',
        ...series.flatMap((s) =>
          flagged ? [`${s.name} (${s.id})`, `${s.name} (${s.id}) flag`] : [`${s.name} (${s.id})`],
        ),
      ],
      rows,
      notes,
    );
  }
}
