import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, Observable, of } from 'rxjs';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButton } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { PlaceStore } from '../../../core/stores/place-store.service';
import { PlaceArtifact } from '../../../interfaces/place';
import { IndicatorOption, parseIndicatorKey } from '../../../interfaces/catalog';
import {
  LineChartComponent,
  LineSeries,
} from '../../../shared/charts/line-chart/line-chart.component';
import { compareCsvNotes, exportComparisonCsv, exportRanksCsv } from './compare-csv-export';
import {
  aloneNote,
  compareImageFooter,
  movedSpan,
  moverText,
  rankChartLabel,
  rankNote,
} from './compare-words';
import { compareSeries } from './compare-series';
import { colourSlots, entityOptions } from './compare-places';
import { compareRankHistory, peersByLevel } from './compare-ranks';
import { flagLookup, valueLookup } from './compare-table';
import { compareData } from './compare-data';
import { RankPlayback } from './compare-playback';
import {
  RankChartComponent,
  RankSeries,
} from '../../../shared/charts/rank-chart/rank-chart.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import { RouterLink } from '@angular/router';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { OpenInComponent } from '../../../shared/ui/open-in/open-in.component';
import { placeLink } from '../../../shared/url/app-links';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { ValueFlagComponent } from '../../../shared/ui/value-flag/value-flag.component';
import { flagLegend, ValueFlag } from '../../../shared/analytics/flags';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { ContentStore } from '../../../core/stores/content-store.service';
import { GeoLevel } from '../../../interfaces/geography';
import { formatPeriod, formatValue } from '../../../core/i18n/format';
import { rankSteps } from './compare-motion';
import { sinceMethodText } from '../../../shared/analytics/series-breaks';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import {
  categoryLabel,
  isCategorical,
  traitNotes,
  rankDirection,
} from '../../../shared/indicators/indicator-traits';
import { CATEGORICAL, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { featuredFirst, groupIndicators } from '../../../shared/indicators/indicator-groups';
import { valueOf } from '../../../core/stores/resource-value';
import { fold } from '../../../core/i18n/text';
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
} from '../analytics-url-state';
import { ImageExportComponent } from '../../../shared/export/image-export/image-export.component';
import { ImageFooter } from '../../../shared/export/image-credits';
import { isModelled } from '../../../core/data/indicator-kind';
import { isSensitive } from '../../../shared/indicators/indicator-traits';
import { rankOrder } from '../../../shared/analytics/insights';
import {
  moverColor,
  offersRanks,
  placesRankedVary,
  RankHistory,
  rankMovers,
  rankPeriods,
  RankPoint,
} from '../../../shared/analytics/rank-history';
import { PlacePreviewDirective } from '../../../shared/place-preview/place-preview.directive';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { comparisonSense } from '../../../shared/colour/color-scale';
import { PlaceNames } from '../../../shared/geography/place-names';
import { parentNameOf } from '../../../shared/hover-card/parent-name';

/** The two views of the comparison chart. */
type CompareView = 'values' | 'ranks';

/**
 * Compare one indicator over time for up to {@link MAX_COMPARED} entities. The state comes from the page's
 * query parameters (`indicator`, `places`) and goes back to it through `stateChange` once the data has loaded.
 */
@Component({
  selector: 'lx-compare-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScrollHintDirective,
    PlacePreviewDirective,
    ImageExportComponent,
    MatAutocompleteModule,
    MatButton,
    MatChipsModule,
    MatFormFieldModule,
    IconComponent,
    IndicatorSelectComponent,
    LineChartComponent,
    RankChartComponent,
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
  private readonly placeNames = inject(PlaceNames);
  private readonly observations = inject(ObservationStore);
  private readonly placeStore = inject(PlaceStore);
  private readonly config = inject(APP_CONFIG);
  private readonly content = inject(ContentStore);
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
    return o && series.length > 0
      ? compareImageFooter(o, series, this.notes(), this.sources(), this.config.appName)
      : null;
  });
  /** The compared places' data: which periods the dataset has, the places' files or the whole dataset. */
  private readonly data = compareData({
    option: this.option,
    selection: () => this.selection(),
    observations: this.observations,
    placeFile: (id) => this.placeFile(id),
    seriesCount: () => this.series().length,
  });
  protected readonly loadError = this.data.loadError;
  protected readonly loading = this.data.loading;

  private placeFile(id: string): Observable<PlaceArtifact | null> {
    const entity = this.geography.entity(id);
    return entity
      ? this.placeStore.place(entity.level, id).pipe(catchError(() => of(null)))
      : of(null);
  }

  /** The places the search offers ({@link entityOptions}). */
  protected readonly entityOptions = computed(() =>
    entityOptions({
      levels: this.option()?.dataset.geoLevels ?? [],
      levelOrder: this.catalog.country()?.levels.map((l) => l.id) ?? [],
      entities: this.geography.entities(),
      parentName: parentNameOf(this.geography),
      byName: this.content.byName(),
    }),
  );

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
    computation: (ids, previous) => colourSlots(ids, previous?.value),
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
    inject(DestroyRef).onDestroy(() => this.playback.pause());
    // A new indicator, place or view starts the play over: the chart shows every period again.
    effect(() => {
      this.history();
      untracked(() => this.showAll());
    });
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

  protected readonly series = computed<LineSeries[]>(() =>
    compareSeries({
      option: this.option(),
      fromFiles: this.data.fileSeries(),
      files: this.data.files(),
      index: valueOf(this.data.index),
      selection: this.selection(),
      name: (id) => this.placeNames.name(id),
      color: (id) => this.colorOf(id),
    }),
  );

  // ---- Ranks over the years (wave 17, agent R) ----
  /** The switch's state: set on the click, so the pressed button shows in the same frame. */
  protected readonly view = signal<CompareView>('values');
  /** The view drawn: follows `view` one frame later, so the heavy chart work never delays the click's feedback. */
  private readonly drawn = signal<CompareView>('values');
  protected readonly switching = computed(() => this.view() !== this.drawn());
  /** The rank view is offered for ranked, observed indicators only (ADR-0048, ADR-0041). */
  protected readonly canRank = computed(() => offersRanks(this.option()?.indicator));
  protected readonly showRanks = computed(() => this.drawn() === 'ranks' && this.canRank());
  /** Whether the switch shows Ranks as chosen. */
  protected readonly ranksChosen = computed(() => this.view() === 'ranks' && this.canRank());
  /** Why the rank view is not offered, in a sentence; null for a categorical indicator (it has no chart at all). */
  protected readonly noRanksReason = computed(() => {
    const indicator = this.option()?.indicator;
    if (!indicator || this.canRank() || isCategorical(indicator)) {
      return null;
    }
    return isSensitive(indicator)
      ? $localize`:Why the rank view is missing for sensitive data (ADR-0048)@@compareUx.rank.noRanksSensitive:Ranks are not shown for this indicator: places are not ranked by sensitive data.`
      : isModelled(indicator)
        ? $localize`:Why the rank view is missing for a projection (ADR-0041)@@compareUx.rank.noRanksModelled:Ranks are not shown for this indicator: its later periods are projections, not measurements.`
        : $localize`:Why the rank view is missing, general@@compareUx.rank.noRanks:Ranks are not shown for this indicator: places are not ranked by it.`;
  });
  protected setView(view: CompareView): void {
    if (view === this.view()) {
      return;
    }
    this.view.set(view);
    this.playback.showAll();
    // Paint the pressed button first, then draw the other chart (a frame, then a task).
    requestAnimationFrame(() => setTimeout(() => this.drawn.set(this.view()), 0));
  }

  /** Every observation of the dataset, read only while the rank view is open (ranks need all places of a level). */
  protected readonly rankIndex = rxResource({
    params: () => (this.showRanks() ? this.option()?.dataset.id : undefined),
    stream: ({ params }) => this.observations.index(params),
  });
  protected readonly rankLoading = computed(() => this.showRanks() && this.rankIndex.isLoading());
  protected readonly rankError = computed(() => this.showRanks() && !!this.rankIndex.error());

  /** Entity ids of each level: the places a compared place is ranked among. */
  private readonly peersByLevel = computed(() => peersByLevel(this.geography.entities()));

  /** Each compared place's rank per period, among the places of its level (same rules as the place page). */
  protected readonly history = computed<readonly RankHistory[]>(() => {
    const option = this.option();
    const index = valueOf(this.rankIndex);
    if (!this.showRanks() || !option || !index || index.datasetId !== option.dataset.id) {
      return [];
    }
    return compareRankHistory(option, index, this.selection(), this.peersByLevel(), (id) =>
      this.geography.entity(id),
    );
  });
  /** Compared places that are the only place of their level (the country), so they are not ranked. */
  protected readonly unrankedAlone = computed(() => {
    const peers = this.peersByLevel();
    return this.selection().filter((id) => {
      const level = this.geography.entity(id)?.level;
      return !!level && (peers.get(level)?.length ?? 0) < 2;
    });
  });
  protected readonly aloneNote = computed(() =>
    aloneNote(
      this.unrankedAlone()
        .map((id) => this.geography.name(id))
        .join(', '),
    ),
  );
  protected readonly rankSeries = computed<RankSeries[]>(() =>
    this.history().map((h) => ({
      ...h,
      name: this.placeNames.name(h.id),
      color: this.colorOf(h.id),
    })),
  );
  protected readonly rankPeriodList = computed(() => rankPeriods(this.history()));
  private readonly rankLookup = computed(
    () =>
      new Map(
        this.history().map(
          (h) => [h.id, new Map(h.points.map((p) => [p.period, p] as const))] as const,
        ),
      ),
  );
  protected readonly rankTablePeriods = computed(() => [...this.rankPeriodList()].reverse());
  protected readonly rankVaries = computed(() => placesRankedVary(this.history()));
  private readonly ranksBy = computed(() => rankDirection(this.option()?.indicator));
  protected readonly rankNote = computed(() => rankNote(rankOrder(this.ranksBy()) === 'best'));
  protected readonly movers = computed(() => rankMovers(this.history(), this.ranksBy()));
  protected readonly rankChartLabel = computed(() =>
    rankChartLabel(this.option()?.indicator.name ?? ''),
  );

  protected readonly sinceMethodText = sinceMethodText;
  protected rankPoint(id: string, period: string): RankPoint | undefined {
    return this.rankLookup().get(id)?.get(period);
  }
  /** Each place's step in rank against its previous ranked period (direction only; the table words it). */
  private readonly stepLookup = computed(
    () => new Map(this.history().map((h) => [h.id, rankSteps(h.points)] as const)),
  );
  protected rankStep(id: string, period: string): number {
    return this.stepLookup().get(id)?.get(period) ?? 0;
  }
  /** The compared indicator's category: its icon (one picture per category, everywhere) and name. */
  protected readonly categoryIconName = computed(() =>
    categoryIcon(this.option()?.dataset.category),
  );
  protected readonly categoryText = computed(() => {
    const id = this.option()?.dataset.category;
    return id ? this.catalog.categoryName(id) : '';
  });
  protected rankCell(id: string, period: string): string {
    const p = this.rankPoint(id, period);
    return p
      ? $localize`:A cell of the rank table, RANK of places RANKED@@compareUx.rank.cell:${p.rank}:rank: of ${p.of}:ranked:`
      : '–';
  }

  protected moverName(id: string): string {
    return this.entityName(id);
  }
  protected readonly moverText = moverText;
  protected moverInk(word: Parameters<typeof moverColor>[0]): string {
    return moverColor(word, this.theme(), comparisonSense(this.option()?.indicator ?? {}));
  }
  protected moverIcon(places: number): 'arrow_upward' | 'arrow_downward' {
    return places > 0 ? 'arrow_upward' : 'arrow_downward';
  }
  protected readonly movedSpan = movedSpan;

  // ---- Play: the periods appear one at a time, at real periods only ----
  private readonly playback = new RankPlayback();
  protected readonly playAt = this.playback.at;
  protected readonly playing = this.playback.playing;
  protected readonly reducedMotion = this.playback.reducedMotion;
  /** What the polite live region says: the period just shown. */
  protected readonly playAnnouncement = computed(() => {
    const at = this.playAt();
    const period = at === null ? undefined : this.rankPeriodList()[at - 1];
    return period
      ? $localize`:Spoken while the rank chart plays, PERIOD just shown@@compareUx.rank.playAnnounce:Showing up to ${this.period(period)}:period:`
      : '';
  });

  protected play(): void {
    this.playback.play(this.rankPeriodList().length);
  }
  protected showAll(): void {
    this.playback.showAll();
  }

  /** Category codes make no line (ADR-0048): the comparison is the table only. */
  protected readonly categorical = computed(() => isCategorical(this.option()?.indicator));
  /** The sensitivity note and money basis of the values (ADR-0048, ADR-0046), under the table and in the CSV. */
  protected readonly notes = computed(() => traitNotes(this.option()?.indicator));

  private readonly lookup = computed(() => valueLookup(this.series()));
  /** Place id → period → the source's flag on that value (ADR-0009 amendment). */
  private readonly flags = computed(() => flagLookup(this.series()));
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

  /** The notes under the table and in the CSVs: sources, licences and computed values of the places compared. */
  private csvNotes(o: IndicatorOption, series: readonly { readonly id: string }[]): string[] {
    return compareCsvNotes({
      option: o,
      appName: this.config.appName,
      levels: [...new Set(series.map((s) => this.geography.entity(s.id)?.level))].filter(
        (l): l is GeoLevel => !!l,
      ),
      levelName: (l) => this.catalog.levelName(l),
      sources: this.sources(),
      traitNotes: this.notes(),
    });
  }

  /** The CSV columns carry the place's id, so their names stay as published. */
  private plainName<S extends { readonly id: string }>(series: S): S {
    return { ...series, name: this.geography.name(series.id) };
  }

  protected exportRanksCsv(): void {
    const o = this.option();
    const series = this.rankSeries().map((s) => this.plainName(s));
    if (o && series.length > 0) {
      exportRanksCsv(
        o,
        series,
        this.rankTablePeriods(),
        (id, p) => this.rankPoint(id, p),
        this.csvNotes(o, series),
      );
    }
  }

  protected exportCsv(): void {
    const o = this.option();
    if (o) {
      const series = this.series().map((s) => this.plainName(s));
      exportComparisonCsv(
        o,
        series,
        this.tablePeriods(),
        this.lookup(),
        this.flags(),
        this.csvNotes(o, series),
      );
    }
  }
}
