import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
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
import { MatButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { isNotPublished } from '../../../core/data/catalog-files';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { formatNumber } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { parseIndicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { EvidenceGrade } from '../../../shared/analytics/evidence';
import { isDenominator } from '../../../shared/indicators/indicator-concepts';
import { featuredFirst } from '../../../shared/indicators/indicator-groups';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { MIN_PAIR_PLACES } from '../../../shared/analytics/analytics-questions';
import { AnalyticsQuery, choiceNotice, PanelUrlReport } from '../analytics-url-state';
import { exampleCards } from '../example-gallery/example-cards';
import { ExampleGalleryComponent } from '../example-gallery/example-gallery.component';
import { ExampleNoteComponent } from '../example-gallery/example-note.component';
import {
  MAX_EXPLAIN,
  parseRelations,
  RelationsMode,
  RelationsSort,
  RelationsUrlState,
} from '../relations-url-state';
import {
  FILTER_GRADES,
  hasParents,
  PreparedRelations,
  prepareSteps,
  relationForbidden,
} from './relations-data';
import { RelationsExplainComponent } from './relations-explain.component';
import {
  availableRelationsTemplates,
  shownRelationsExample,
  relationsTemplateParams,
} from './relations-templates';
import { RelationsWithComponent } from './relations-with.component';
import { runInSlices } from './slices';

/** What the panel resolved from the URL and the file: the state written back and the notices. */
interface Resolved {
  readonly indicator: string | null;
  readonly y: string | null;
  readonly xs: readonly string[];
  readonly categories: readonly string[] | null;
  readonly grades: readonly EvidenceGrade[] | null;
  readonly notices: readonly string[];
}

/**
 * Analytics "Relations" tab (ADR-0090): loads `relations/<CC>/<level>.json` for the level chosen (default the finest
 * level with at least 30 places) and shows one of two modes, What goes with… (one indicator against every other) and
 * Explain… (an outcome against up to six at once). Everything is computed in the browser from the file; the state comes
 * from the page's query parameters and goes back through `stateChange` once the file is read (or failed).
 */
@Component({
  selector: 'lx-relations-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [
    ExampleGalleryComponent,
    ExampleNoteComponent,
    IconComponent,
    MatButton,
    MatFormFieldModule,
    MatSelectModule,
    RelationsExplainComponent,
    RelationsWithComponent,
    ViewStateComponent,
  ],
  templateUrl: './relations-panel.component.html',
  styleUrl: './relations-panel.component.scss',
})
export class RelationsPanelComponent {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly geography = inject(GeographyStore);
  private readonly config = inject(APP_CONFIG);

  readonly rmode = input<string>();
  readonly rlevel = input<string>();
  readonly rind = input<string>();
  readonly rcat = input<string>();
  readonly rgrade = input<string>();
  readonly rsort = input<string>();
  readonly ry = input<string>();
  readonly rx = input<string>();
  readonly rwithin = input<string>();
  readonly rctl = input<string>();

  readonly stateChange = output<PanelUrlReport<RelationsUrlState>>();

  private readonly query = computed<AnalyticsQuery>(() => ({
    rmode: this.rmode(),
    rlevel: this.rlevel(),
    rind: this.rind(),
    rcat: this.rcat(),
    rgrade: this.rgrade(),
    rsort: this.rsort(),
    ry: this.ry(),
    rx: this.rx(),
    rwithin: this.rwithin(),
    rctl: this.rctl(),
  }));
  private readonly requested = computed(() => parseRelations(this.query()));

  /** The choices on screen: the URL's, until the reader changes one. */
  protected readonly mode = linkedSignal<RelationsMode>(() => this.requested().mode);
  protected readonly levelChoice = linkedSignal(() => this.requested().level);
  protected readonly indicatorChoice = linkedSignal(() => this.requested().indicator);
  protected readonly categoryChoice = linkedSignal(() => this.requested().categories);
  protected readonly gradeChoice = linkedSignal(() => this.requested().grades);
  protected readonly sortChoice = linkedSignal<RelationsSort>(() => this.requested().sort);
  protected readonly yChoice = linkedSignal(() => this.requested().y);
  protected readonly xsChoice = linkedSignal<readonly string[]>(() => this.requested().xs);
  protected readonly withinChoice = linkedSignal(() => this.requested().within);
  protected readonly controlsChoice = linkedSignal(() => this.requested().controls);

  /**
   * Levels with a relations file: those with boundaries and at least 30 places (the file's own rule), coarse first;
   * every boundary level while the places are loading.
   */
  protected readonly levels = computed<readonly GeoLevel[]>(() => {
    const levels = this.catalog.boundaryLevels();
    if (this.geography.entities().length === 0) {
      return levels;
    }
    return levels.filter((l) => this.geography.atLevel(l).length >= MIN_PAIR_PLACES);
  });
  protected readonly levelOptions = computed(() =>
    this.levels().map((id) => ({ id, name: this.catalog.levelName(id) })),
  );
  /** The level on screen: the chosen one when offered, else the finest. */
  protected readonly level = computed<GeoLevel | null>(() => {
    const levels = this.levels();
    const chosen = this.levelChoice();
    return levels.find((l) => l === chosen) ?? levels.at(-1) ?? null;
  });

  protected readonly relations = rxResource({
    params: () => this.level() ?? undefined,
    stream: ({ params }) => this.dataSource.relations(this.config.defaultCountry, params),
  });

  /** The file is there but did not load; one the build did not publish has its own words. */
  protected readonly failed = computed(
    () =>
      !this.relations.isLoading() &&
      !!this.relations.error() &&
      !isNotPublished(this.relations.error()),
  );

  /** The file of the level on screen; null while it loads. */
  private readonly artifact = computed(() => {
    const artifact = valueOf(this.relations);
    return artifact && artifact.level === this.level() ? artifact : null;
  });
  /** The last file sorted, in slices (the real lau file: about a fifth of a second). */
  private readonly prepared = signal<PreparedRelations | null>(null);
  /** The level's file, sorted; null while it loads or is being sorted, never another level's. */
  protected readonly set = computed<PreparedRelations | null>(() => {
    const prepared = this.prepared();
    return prepared && prepared.artifact === this.artifact() ? prepared : null;
  });

  private readonly ready = computed(
    () => !!this.catalog.catalog() && (!!this.set() || !!this.relations.error()),
  );

  private readonly resolved = computed<Resolved>(() => this.resolve());

  protected readonly indicator = computed(() => this.resolved().indicator);
  protected readonly y = computed(() => this.resolved().y);
  protected readonly xs = computed(() => this.resolved().xs);
  protected readonly categories = computed(() => this.resolved().categories);
  protected readonly grades = computed(() => this.resolved().grades);

  // ---- Examples (ADR-0145) ----

  /** The country's examples the tab can open, judged by the file of the level on screen where they are of that level. */
  private readonly examples = computed(() =>
    availableRelationsTemplates(
      this.content.relationsTemplates() ?? [],
      this.catalog.indicatorOptions(),
      this.levels(),
      this.set(),
    ),
  );
  protected readonly cards = computed(() =>
    exampleCards(
      this.examples(),
      relationsTemplateParams,
      (t) => this.catalog.indicatorOption(t.indicator)?.indicator,
      (l) => this.catalog.levelPlural(l),
    ),
  );
  /** The example the view is or was changed from, also from a shared link; the level is the one on screen, even where the link has none. */
  protected readonly shown = computed(() =>
    shownRelationsExample(this.examples(), {
      ...this.requested(),
      mode: this.mode(),
      level: this.level(),
      indicator: this.indicator(),
      categories: this.categories(),
      y: this.y(),
      xs: this.xs(),
    }),
  );

  constructor() {
    this.content.loadExamples();
    effect((onCleanup) => {
      const artifact = this.artifact();
      if (artifact && untracked(this.prepared)?.artifact !== artifact) {
        onCleanup(runInSlices(prepareSteps(artifact), (set) => this.prepared.set(set), true));
      }
    });
    effect(() => {
      if (!this.ready()) {
        return;
      }
      const query = this.query();
      const resolved = this.resolved();
      const level = this.levelChoice();
      const state: RelationsUrlState = {
        mode: this.mode(),
        level: level && this.levels().includes(level as GeoLevel) ? level : null,
        indicator: resolved.indicator,
        categories: resolved.categories,
        grades: resolved.grades,
        sort: this.sortChoice(),
        y: resolved.y,
        xs: resolved.xs,
        // Dropped where no place has a parent to compare inside: the box is off there, and says why.
        within: this.withinChoice() && (!this.set() || hasParents(this.set()!)),
        controls: this.controlsChoice(),
      };
      const notices = [...resolved.notices, ...this.levelNotices()];
      untracked(() => this.stateChange.emit({ state, notices, query }));
    });
  }

  private optionOf(key: string) {
    return this.catalog.indicatorOption(parseIndicatorKey(key));
  }

  private nameOf(key: string): string {
    return this.optionOf(key)?.indicator.name ?? key;
  }

  /** The default indicator: the country's headline ones first, never a denominator while another exists. */
  private defaultKey(keys: readonly string[]): string | null {
    const featured = this.catalog.featured();
    const ordered = featuredFirst(
      keys,
      [...(featured?.kpis ?? []), ...(featured?.rankings ?? [])],
      (k) => this.optionOf(k),
    );
    return (
      ordered.find((k) => {
        const o = this.optionOf(k);
        return !!o && !isDenominator(o.indicator);
      }) ??
      ordered[0] ??
      null
    );
  }

  private resolve(): Resolved {
    const set = this.set();
    const indicatorChoice = this.indicatorChoice();
    const yChoice = this.yChoice();
    const xsChoice = this.xsChoice();
    const categoryChoice = this.categoryChoice();
    const gradeChoice = this.gradeChoice();
    if (!set) {
      return {
        indicator: indicatorChoice,
        y: yChoice,
        xs: xsChoice,
        categories: categoryChoice,
        grades: gradeChoice ? FILTER_GRADES.filter((g) => gradeChoice.includes(g)) : null,
        notices: [],
      };
    }
    const notices: string[] = [];
    const keys = set.indicators.map((p) => p.key);
    const known = new Set(keys);
    const fallback = this.defaultKey(keys);
    const indicatorNoun = $localize`:Noun in the notice that an indicator of the link is not in the relations of the level@@relations.panel.indicatorNoun:indicator of these places`;

    let indicator = fallback;
    if (indicatorChoice && known.has(indicatorChoice)) {
      indicator = indicatorChoice;
    } else if (indicatorChoice) {
      notices.push(
        choiceNotice(indicatorNoun, indicatorChoice, fallback ? this.nameOf(fallback) : null),
      );
    }

    let y: string | null = null;
    if (yChoice && known.has(yChoice)) {
      y = yChoice;
    } else if (yChoice) {
      notices.push(choiceNotice(indicatorNoun, yChoice, null));
    }
    const xs: string[] = [];
    for (const key of xsChoice) {
      if (!known.has(key)) {
        notices.push(choiceNotice(indicatorNoun, key, null));
        continue;
      }
      if (key === y || xs.includes(key)) {
        continue;
      }
      const side = set.byKey.get(key)!.indicator;
      const against = [y, ...xs].filter((k): k is string => !!k);
      const clash = against.find((k) => relationForbidden(side, set.byKey.get(k)!.indicator));
      if (clash) {
        const name = this.nameOf(key);
        const other = this.nameOf(clash);
        notices.push(
          $localize`:Notice of the Relations tab, an indicator of the link was refused because the pair is never compared (justice data against election or census identity data, ADR-0048)@@relations.panel.forbidden:${name}:indicator: is never compared with ${other}:other:; left out.`,
        );
        continue;
      }
      if (xs.length >= MAX_EXPLAIN) {
        const left = this.nameOf(key);
        const max = formatNumber(MAX_EXPLAIN);
        notices.push(
          $localize`:Notice of the Relations tab, too many indicators in the link@@relations.panel.tooMany:The main indicator is compared with at most ${max}:max: indicators; left out: ${left}:indicator:.`,
        );
        continue;
      }
      xs.push(key);
    }

    const present = new Set(set.indicators.map((p) => p.indicator.category));
    let categories: string[] | null = null;
    if (categoryChoice) {
      const ok = categoryChoice.filter((c) => present.has(c));
      for (const c of categoryChoice.filter((c) => !present.has(c))) {
        notices.push(
          choiceNotice(
            $localize`:Noun in the notice that a category of the link is not available@@relations.panel.categoryNoun:category`,
            c,
            null,
          ),
        );
      }
      categories = ok.length > 0 ? ok : null;
    }
    let grades: EvidenceGrade[] | null = null;
    if (gradeChoice) {
      const ok = FILTER_GRADES.filter((g) => gradeChoice.includes(g));
      for (const g of gradeChoice.filter((c) => !FILTER_GRADES.some((o) => o === c))) {
        notices.push(
          choiceNotice(
            $localize`:Noun in the notice that an evidence grade of the link is not available@@relations.panel.gradeNoun:evidence grade`,
            g,
            null,
          ),
        );
      }
      grades = ok.length > 0 ? ok : null;
    }
    return { indicator, y, xs, categories, grades, notices };
  }

  private levelNotices(): string[] {
    const wanted = this.requested().level;
    const levels = this.levels();
    if (!wanted || levels.length === 0 || levels.includes(wanted as GeoLevel)) {
      return [];
    }
    const shown = this.level();
    return [
      choiceNotice(
        $localize`:Noun in the notice that the level of the link has no relations@@relations.panel.levelNoun:level of places`,
        wanted,
        shown ? this.catalog.levelName(shown) : null,
      ),
    ];
  }

  protected setMode(mode: RelationsMode): void {
    this.mode.set(mode);
    // Explain opens on the indicator of What goes with… when no outcome is chosen yet.
    if (mode === 'explain' && !this.yChoice() && this.indicator()) {
      this.yChoice.set(this.indicator());
    }
  }

  protected setLevel(level: string): void {
    this.levelChoice.set(level);
  }

  protected setIndicator(key: string): void {
    this.indicatorChoice.set(key);
  }

  protected setCategories(ids: readonly string[] | null): void {
    this.categoryChoice.set(ids);
  }

  protected setGrades(ids: readonly string[] | null): void {
    this.gradeChoice.set(ids);
  }

  protected setSort(sort: RelationsSort): void {
    this.sortChoice.set(sort);
  }

  protected setY(key: string): void {
    this.yChoice.set(key);
  }

  protected setXs(keys: readonly string[]): void {
    this.xsChoice.set(keys);
  }

  protected setWithin(on: boolean): void {
    this.withinChoice.set(on);
  }

  protected setControls(on: boolean): void {
    this.controlsChoice.set(on);
  }
}
