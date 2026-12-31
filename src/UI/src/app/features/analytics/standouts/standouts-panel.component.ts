import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { creditLines, credits, datasetCredit } from '../../../core/data/download-credits';
import { formatNumber, formatPeriod, formatValue } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { settledFor, valueOf } from '../../../core/stores/resource-value';
import { themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { IndicatorOption, parseIndicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { rankedValuesAt } from '../../../shared/analytics/coverage-gaps';
import { sameYearsRequest, yearsRequest } from '../../../shared/analytics/dataset-outline';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import {
  fitFromValues,
  controlNeeds,
  furthest,
  STANDOUT_LIST_SIZE,
  StandoutPlaceFit,
  standoutClasses,
  standoutClassOf,
} from '../../../shared/analytics/standouts';
import {
  controlName,
  pickLabel,
  rankText,
  rankWording,
  signedZ,
  STANDOUT_CAUTION,
  STANDOUT_COVERAGE,
  STANDOUT_METHOD,
  STANDOUT_PLACES,
  standoutSideText,
} from '../../../shared/analytics/standouts-texts';
import { downloadCsv, slug } from '../../../shared/export/export';
import { PlaceNames } from '../../../shared/geography/place-names';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import { sidesOf, traitNotes } from '../../../shared/indicators/indicator-traits';
import { placeLink } from '../../../shared/url/app-links';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { AnalyticsQuery, choiceNotice, PanelUrlReport } from '../analytics-url-state';
import { StandoutsUrlState } from '../standouts-url-state';
import { MoreRowsComponent, openedDetails, rowsShown } from '../more-rows.component';
import { ExampleGalleryComponent } from '../example-gallery/example-gallery.component';
import { ExampleNoteComponent } from '../example-gallery/example-note.component';
import { SIDES, StandoutsSelection } from './standouts-selection.service';
import { StandoutsMapComponent } from './standouts-map.component';
import {
  csvFitNote,
  listHeading,
  noFitReason,
  StandoutRowData,
  standoutRows,
  standoutsCsv,
} from './standouts-report';
import { PointedPlace } from '../../../shared/pointed-place/pointed-place.service';
import { PointsAtDirective } from '../../../shared/pointed-place/points-at.directive';
import { OpenInComponent } from '../../../shared/ui/open-in/open-in.component';

/**
 * The Analytics "Stand-outs" tab (ADR-0087): which places sit far from what their size and wealth predict on one
 * indicator? The browser fits the indicator's percentile ranks on the controls' ranks (`shared/analytics/standouts.ts`,
 * the build's method): chips R², n and residual SD, the controls with their periods and sources, a map of z (±1, ±3),
 * the places furthest above and below (`sodir` keeps one list), every place in a table behind a disclosure, and a CSV
 * with the credits. The controls are those of the level's published stand-outs (`standouts/<CC>/<level>.json`); a level
 * without any is not offered, with the reason.
 * Sensitive, categorical and modelled indicators and the controls themselves are never offered. Ask and point: numbers
 * only, never a verdict; the notes say a stand-out can be a data error, a one-off, a definition, or real.
 */
@Component({
  selector: 'lx-standouts-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OpenInComponent,
    PointsAtDirective,
    ExampleGalleryComponent,
    ExampleNoteComponent,
    IconComponent,
    IndicatorSelectComponent,
    MatButton,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatSelectModule,
    MoreRowsComponent,
    RouterLink,
    ScrollHintDirective,
    SourceAttributionComponent,
    SourceChipComponent,
    StandoutsMapComponent,
    ViewStateComponent,
  ],
  providers: [PointedPlace, StandoutsSelection],
  templateUrl: './standouts-panel.component.html',
  styleUrl: './standouts-panel.component.scss',
})
export class StandoutsPanelComponent {
  readonly soind = input<string>();
  readonly solevel = input<string>();
  readonly soperiod = input<string>();
  readonly sodir = input<string>();
  readonly soplace = input<string>();

  readonly stateChange = output<PanelUrlReport<StandoutsUrlState>>();

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly observations = inject(ObservationStore);
  private readonly selection = inject(StandoutsSelection);
  private readonly config = inject(APP_CONFIG);
  private readonly theme = inject(COLOR_THEME);

  protected readonly caution = STANDOUT_CAUTION;
  protected readonly notes = [STANDOUT_METHOD, STANDOUT_PLACES, STANDOUT_COVERAGE];
  protected readonly listSize = formatNumber(STANDOUT_LIST_SIZE);

  // ---- What the tab shows (`standouts-selection.service.ts`) ----

  protected readonly cards = this.selection.cards;
  protected readonly shown = this.selection.shown;
  protected readonly levelReasons = this.selection.levelReasons;
  protected readonly indicatorGroups = this.selection.indicatorGroups;
  protected readonly indicatorKey = this.selection.indicatorKey;
  protected readonly option = this.selection.option;
  protected readonly level = this.selection.level;
  protected readonly levelOptions = this.selection.levelOptions;
  protected readonly levelNoun = this.selection.levelNoun;
  protected readonly levelHeading = this.selection.levelHeading;
  protected readonly period = this.selection.period;
  protected readonly periodOptions = this.selection.periodOptions;
  protected readonly side = this.selection.side;
  protected readonly place = this.selection.place;
  protected readonly state = this.selection.state;

  // ---- Values and the fit ----

  /** The level's controls with their catalog entries (a control the catalog lacks is left out, and said). */
  protected readonly controls = computed(() =>
    this.selection.controlsOf(this.level()).map((c) => {
      const option = this.catalog.indicatorOption(c.indicator);
      return {
        id: c.id,
        period: c.indicator.period,
        option,
        label: `${controlName(c.id)}: ${option?.indicator.name ?? c.indicator.indicatorId}, ${formatPeriod(c.indicator.period)}`,
        sources: this.catalog.sources(option?.dataset.sourceIds ?? []),
      };
    }),
  );
  private readonly request = computed(
    () => yearsRequest(valueOf(this.selection.outline), this.option()?.dataset.id, [this.period()]),
    { equal: sameYearsRequest },
  );
  private readonly index = rxResource({
    params: () => this.request(),
    stream: ({ params }) => this.observations.request(params),
  });
  private readonly controlNeeds = computed(
    () =>
      controlNeeds(
        this.controls().map((c) => ({ datasetId: c.option?.dataset.id, period: c.period })),
      ),
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  private readonly controlIndexes = rxResource({
    params: () => (this.controlNeeds().length > 0 ? this.controlNeeds() : undefined),
    stream: ({ params }) => this.observations.viewInputs(params),
  });

  private readonly values = computed<ReadonlyMap<string, number> | null>(() => {
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.period();
    if (
      !index ||
      !option ||
      !period ||
      index.datasetId !== option.dataset.id ||
      !index.holds(period)
    ) {
      return null;
    }
    // As the pipeline's fit: without coverage gaps and small groups (ADR-0103).
    return rankedValuesAt(index, option, period, this.selection.placeIds());
  });
  private readonly controlValues = computed<ReadonlyMap<string, number>[] | null>(() => {
    const indexes = valueOf(this.controlIndexes);
    const controls = this.controls();
    if (!indexes || controls.length === 0 || controls.some((c) => !c.option)) {
      return null;
    }
    const values = controls.map((c) => {
      const index = indexes.get(c.option!.dataset.id);
      return index && index.holds(c.period)
        ? rankedValuesAt(index, c.option!, c.period, this.selection.placeIds())
        : null;
    });
    return values.every((v) => v !== null) ? (values as ReadonlyMap<string, number>[]) : null;
  });
  private readonly result = computed(() => {
    const y = this.values();
    const controls = this.controlValues();
    return y && controls ? fitFromValues(y, controls) : null;
  });
  protected readonly fit = computed(() => this.result()?.fit ?? null);
  /** Why there is no fit, in words; null while loading or with a fit. */
  protected readonly noFit = computed(() => {
    const r = this.result();
    return r && !r.fit ? noFitReason(r.n, r.reason) : null;
  });

  protected readonly direction = computed(() => sidesOf(this.option()?.indicator).direction);
  /** What the ranks are worded by: absent for a total (ADR-0097). */
  protected readonly ranksBy = computed(() => sidesOf(this.option()?.indicator).ranksBy);
  private readonly classes = computed(() => standoutClasses(this.direction()));

  protected readonly chips = computed(() => {
    const fit = this.fit();
    return fit
      ? {
          rSquared: formatNumber(fit.rSquared, 3),
          n: formatNumber(fit.n),
          sd: formatNumber(fit.residualSd, 2),
        }
      : null;
  });

  // ---- Lists and table ----

  protected readonly rows = computed<StandoutRowData[]>(() => {
    const fit = this.fit();
    const y = this.values();
    const controls = this.controlValues();
    return fit && y && controls
      ? standoutRows(fit, (id) => this.placeNames.name(id), y, controls)
      : [];
  });
  private readonly byId = computed(() => new Map(this.rows().map((r) => [r.id, r])));
  protected readonly lists = computed(() => {
    const fit = this.fit();
    const side = this.side();
    const ref = this.option()?.ref;
    if (!fit) {
      return [];
    }
    return SIDES.filter((s) => !side || s === side).map((s) => ({
      side: s,
      heading: listHeading(s),
      rows: furthest(fit.places, s).map((p) => ({
        ...this.byId().get(p.id)!,
        link: placeLink(p.id, ref),
      })),
    }));
  });

  private readonly usedOptions = computed(() =>
    [this.option(), ...this.controls().map((c) => c.option)].filter(
      (o): o is IndicatorOption => !!o,
    ),
  );
  protected readonly usedDatasets = computed(() => this.usedOptions().map((o) => o.dataset));
  protected readonly valueFormat = computed(() => {
    const indicator = this.option()?.indicator;
    return (value: number) => formatValue(value, indicator?.unit ?? '', indicator?.decimals ?? 0);
  });

  // ---- Sources and notes ----

  protected readonly indicatorSources = computed(() =>
    this.catalog.sources(this.option()?.dataset.sourceIds ?? []),
  );
  protected readonly sources = computed(() =>
    this.catalog.sources([...new Set(this.usedOptions().flatMap((o) => o.dataset.sourceIds))]),
  );
  protected readonly traitNotes = computed(() => traitNotes(this.option()?.indicator));

  // ---- State and the link ----

  protected readonly loading = computed(
    () =>
      this.selection.choosing() ||
      this.selection.filesLoading() ||
      [this.selection.outline, this.index, this.controlIndexes].some((r) => r.isLoading()),
  );
  protected readonly failed = computed(
    () =>
      this.selection.filesFailed() ||
      [this.selection.outline, this.index, this.controlIndexes].some((r) => !!r.error()),
  );
  protected readonly noFiles = this.selection.noFiles;
  private readonly ready = computed(() => {
    const id = this.option()?.dataset.id;
    return (
      !!this.catalog.catalog() &&
      this.geography.entities().length > 0 &&
      this.selection.filesSettled() &&
      !this.selection.choosing() &&
      (!id || settledFor(id, this.selection.outline))
    );
  });
  private lastEmitted: StandoutsUrlState | null = null;

  constructor() {
    this.selection.connect({
      soind: this.soind,
      solevel: this.solevel,
      soperiod: this.soperiod,
      sodir: this.sodir,
      soplace: this.soplace,
    });
    effect(() => {
      if (!this.ready()) {
        return;
      }
      const query: AnalyticsQuery = {
        soind: this.soind(),
        solevel: this.solevel(),
        soperiod: this.soperiod(),
        sodir: this.sodir(),
        soplace: this.soplace(),
      };
      const state = this.state();
      const notices = this.notices();
      untracked(() => {
        this.lastEmitted = state;
        this.stateChange.emit({ state, notices, query });
      });
    });
  }

  /** Why parts of the link were not used; a value that echoes the panel's own last choice is not reported. */
  private notices(): string[] {
    const last = untracked(() => this.lastEmitted);
    const notices: string[] = [];
    const push = (
      choice: { readonly value: string | null; readonly rejected: string | null },
      echo: string | null | undefined,
      noun: string,
      shown: (value: string) => string | null,
    ) => {
      if (choice.rejected && choice.rejected !== echo) {
        notices.push(
          choiceNotice(noun, choice.rejected, choice.value ? shown(choice.value) : null),
        );
      }
    };
    push(
      this.selection.indicatorChoice(),
      last?.indicator,
      $localize`:Noun in a link notice of the Stand-outs tab@@standouts.panel.indicatorNoun:indicator`,
      (v) => {
        const o = this.catalog.indicatorOption(parseIndicatorKey(v));
        return o ? `${o.indicator.name} (${o.dataset.title})` : null;
      },
    );
    push(
      this.selection.levelChoice(),
      last?.level,
      $localize`:Noun in a link notice of the Stand-outs tab@@standouts.panel.levelNoun:level of places`,
      (v) => lowerFirst(this.catalog.levelPlural(v as GeoLevel)),
    );
    push(
      this.selection.periodChoice(),
      last?.period,
      $localize`:Noun in a link notice of the Stand-outs tab@@standouts.panel.periodNoun:period`,
      formatPeriod,
    );
    push(
      this.selection.sideChoice(),
      last?.direction,
      $localize`:Noun in a link notice of the Stand-outs tab; the list shown, above or below@@standouts.panel.sideNoun:list`,
      () => null,
    );
    return notices;
  }

  // ---- Controls ----

  protected readonly setIndicator = (key: string): void => this.indicatorKey.set(key);

  protected setSide(value: string): void {
    this.side.set(value === 'above' || value === 'below' ? value : null);
  }

  // ---- Formatting ----

  protected readonly formatValue = (value: number): string => this.valueFormat()(value);

  private formatControl(value: number, index: number): string {
    const indicator = this.controls()[index]?.option?.indicator;
    return formatValue(value, indicator?.unit ?? '', indicator?.decimals ?? 0);
  }

  protected readonly wording = computed(() => rankWording(this.ranksBy()));
  protected readonly pickLabel = pickLabel;
  protected readonly rank = (value: number): string => rankText(value, this.ranksBy());
  protected readonly z = (value: number): string => signedZ(value);
  protected readonly sideOf = (p: StandoutPlaceFit): string =>
    standoutSideText(standoutClassOf(p.z, this.classes())?.sense ?? 'neutral');

  protected colorOf(p: StandoutPlaceFit): string {
    return themedColor(standoutClassOf(p.z, this.classes())?.color ?? '', this.theme());
  }

  // ---- Every place compared ----

  private readonly tableDetails = viewChild<ElementRef<HTMLDetailsElement>>('tableDetails');
  /** The table is drawn only once opened (thousands of rows); it starts closed each time the results come back. */
  protected readonly tableOpen = openedDetails(this.tableDetails);
  /** How many rows are drawn; back to one page when the rows change. */
  protected readonly rowsShown = rowsShown(this.rows);
  /**
   * The selected place, whose row is drawn wherever it stands. Kept once it is no longer selected, until another is or
   * the rows change: its row holds the button just pressed, and the focus.
   */
  private readonly keptPlace = linkedSignal<
    { readonly selected: string | null; readonly rows: readonly StandoutRowData[] },
    string | null
  >({
    source: () => ({ selected: this.place.selected(), rows: this.rows() }),
    computation: ({ selected, rows }, previous) =>
      selected ?? (previous?.source.rows === rows ? previous.value : null),
  });
  /** The rows drawn, as written: the first ones, then the selected place's when it is further down. */
  protected readonly tableRows = computed(() => {
    const ref = this.option()?.ref;
    const first = this.rows().slice(0, this.rowsShown());
    const kept = this.byId().get(this.keptPlace() ?? '');
    return (kept && !first.includes(kept) ? [...first, kept] : first).map((r) => ({
      id: r.id,
      name: r.name,
      link: placeLink(r.id, ref),
      value: this.formatValue(r.value),
      controls: r.controls.map((v, i) => this.formatControl(v, i)),
      rank: this.rank(r.rank),
      expectedRank: this.rank(r.expectedRank),
      z: this.z(r.z),
    }));
  });

  // ---- Download ----

  protected exportCsv(): void {
    const option = this.option();
    const fit = this.fit();
    const level = this.level();
    if (!option || !fit || !level) {
      return;
    }
    const controls = this.controls();
    const { header, rows } = standoutsCsv(this.rows(), (id) => this.geography.name(id), {
      levelNoun: this.levelNoun(),
      indicator: `${option.indicator.name} ${this.period() ?? ''}`.trim(),
      unit: option.indicator.unit,
      direction: this.ranksBy(),
      controls: controls.map((c) => ({
        label: `${controlName(c.id)}: ${c.option?.indicator.name ?? c.id} ${c.period}`,
        unit: c.option?.indicator.unit ?? '',
      })),
    });
    const parts = this.usedOptions().map((o) =>
      datasetCredit(o.dataset, this.catalog.sources(o.dataset.sourceIds), {
        appName: this.config.appName,
        indicatorIds: [o.indicator.id],
        levels: [level],
        levelName: (l: GeoLevel) => this.catalog.levelName(l),
      }),
    );
    downloadCsv(
      `${slug(`standouts-${option.indicator.id}-${level}-${this.period() ?? ''}`)}.csv`,
      header,
      rows,
      [
        csvFitNote(fit),
        STANDOUT_CAUTION,
        ...this.notes,
        ...this.traitNotes(),
        ...creditLines(credits(parts, this.config.appName)),
      ],
    );
  }
}
