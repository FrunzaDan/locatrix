import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  signal,
  untracked,
} from '@angular/core';
import { DialogRef } from '@angular/cdk/dialog';
import { NavigationStart, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, map, of } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { ADMIN_ITEMS, NAV_ITEMS } from '../../../core/config/nav-items.constants';
import { IconName } from '../../../core/config/icons.constants';
import { formatLocale } from '../../../core/i18n/locale';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { PageTabsService } from '../../../core/stores/page-tabs.service';
import { PlaceStore } from '../../../core/stores/place-store.service';
import { GeoEntity } from '../../../interfaces/geography';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import { indicatorIcon, topicIcon } from '../../../shared/indicators/topic-icons';
import { populationsAt } from '../../../shared/indicators/indicator-concepts';
import { markMatches, queryWords } from '../../../shared/indicators/indicator-search';
import { searchEntry, SearchEntry } from '../../../shared/indicators/search';
import { PLACES_FAILED, PLACES_LOADING, PlaceSearch } from '../../../shared/geography/place-search';
import { ConceptSummary, conceptSummaries } from '../../../shared/knowledge/concepts';
import { KnowledgeService } from '../../../shared/knowledge/knowledge.service';
import { conceptCounts, CONCEPTS_LABEL } from '../../../shared/ui/connected-data/connected-texts';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { GO_KEY } from '../../shortcuts-sheet/shortcuts';
import { loadRecent, pushRecent, RecentItem, saveRecent } from '../recent-items';
import { IdleLoader } from './idle-loader';
import {
  categoryHit,
  clearHit,
  conceptHit,
  datasetHit,
  indicatorHit,
  PALETTE_ICONS,
  PaletteHit,
  PaletteLink,
  pageHit,
  placeHit,
  recentOf,
  tabHit,
} from './palette-hits';
import { followsLink } from '../../followed-link';
import { OPENS_PAGE, pathOf } from '../../page-scroll.service';
import { PalettePreviewComponent } from './palette-preview.component';
import {
  flatten,
  GROUP_LIMITS,
  groupStep,
  moveActive,
  orderGroups,
  PaletteGroup,
  rankedSearch,
  RankedGroup,
} from './palette-search';
import { PlaceFact, populationFact } from './place-facts';
import {
  CATEGORIES_LABEL,
  CLEAR_RECENT_LABEL,
  datasetCount,
  DATASETS_LABEL,
  INDICATORS_LABEL,
  NO_RESULTS,
  PAGES_LABEL,
  PLACES_LABEL,
  RECENT_LABEL,
  RESULTS_LABEL,
  resultCount,
  SEARCH_LABEL,
  TABS_LABEL,
} from './palette-texts';

/** Wide enough for the preview beside the list (narrower: the list alone, an indicator's Explore link below it). */
const WIDE_QUERY = '(min-width: 840px)';

/**
 * The command palette (UX wave 3, ADR-0079), shown in a CDK dialog (`open-palette.ts`): one field that finds places,
 * things measured (ADR-0100), indicators, datasets, categories, pages and the tabs of the page shown now, in groups ranked by their best match,
 * with the recent choices while the field is empty. The field is a combobox over a listbox (`aria-activedescendant`);
 * ↑ ↓ move, Page Up / Page Down jump between groups, Enter opens, Shift+Enter opens an indicator in Explore, Escape
 * closes (the dialog gives the focus back). On wide screens a preview of the active result sits beside the list.
 */
@Component({
  selector: 'lx-command-palette',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, PalettePreviewComponent],
  templateUrl: './command-palette.component.html',
  styleUrl: './command-palette.component.scss',
})
export class CommandPaletteComponent {
  private readonly dialogRef = inject(DialogRef, { optional: true });
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly places = inject(PlaceStore);
  private readonly placeSearch = inject(PlaceSearch);
  private readonly knowledge = inject(KnowledgeService);
  private readonly pageTabs = inject(PageTabsService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly countryCode = inject(APP_CONFIG).defaultCountry;
  private readonly collator = new Intl.Collator(formatLocale());

  protected readonly query = signal('');
  protected readonly activeIndex = signal(0);
  protected readonly wide = signal(matches(WIDE_QUERY));
  private readonly recent = signal<readonly RecentItem[]>(loadRecent(storage()));
  private closed = false;

  protected readonly label = SEARCH_LABEL;
  protected readonly resultsLabel = RESULTS_LABEL;

  private readonly placeEntries = computed(() =>
    this.geography
      .entities()
      .map((e) =>
        this.placeSearch.entry(
          e,
          placeHit(e, this.catalog.levelName(e.level), this.shownParent(e)),
        ),
      ),
  );

  private readonly datasetEntries = computed(() =>
    this.catalog.datasets().map((d) => {
      const category = this.catalog.categoryName(d.category);
      return searchEntry(datasetHit(d.id, d.title, category), d.title, [...d.tags, category]);
    }),
  );

  private readonly indicatorEntries = computed(() =>
    this.catalog
      .indicatorOptions()
      .map(({ dataset, indicator }) =>
        searchEntry(
          indicatorHit(dataset.id, dataset.title, indicator.id, indicator.name),
          indicator.name,
          [],
          [dataset.title, this.catalog.categoryName(dataset.category)],
        ),
      ),
  );

  /** The things measured (ADR-0100), each once whatever its versions and sources; none until the file is read. */
  protected readonly concepts = computed(() =>
    conceptSummaries(
      this.knowledge.index()?.artifact.concepts ?? [],
      this.catalog.indicatorOptions(),
      (text) => this.knowledge.text(text),
    ),
  );
  private readonly conceptEntries = computed(() =>
    this.concepts().map((c) => searchEntry(this.conceptHit(c), c.name)),
  );

  private readonly categoryEntries = computed(() =>
    this.catalog.categoryOptions().map((o) => {
      const hit = this.categoryHit(o.id);
      return searchEntry(hit, hit.name, [], hit.detail ? [hit.detail] : []);
    }),
  );

  private readonly pageEntries = computed(() =>
    [...NAV_ITEMS, ...ADMIN_ITEMS].map((item) => searchEntry(pageHit(item, GO_KEY), item.label)),
  );

  private readonly tabEntries = computed(() =>
    this.pageTabs.tabs().map((tab) => searchEntry(tabHit(tab), tab.label)),
  );

  /** The recent choices that still resolve (a place once the places list is loaded). */
  private readonly recentHits = computed<PaletteHit[]>(() =>
    this.recent().flatMap((item) => {
      const hit = this.resolveRecent(item);
      return hit ? [hit] : [];
    }),
  );

  protected readonly groups = computed<PaletteGroup[]>(() => {
    const q = this.query();
    if (!q.trim()) {
      const recent = this.recentHits();
      return [
        {
          kind: 'recent' as const,
          label: RECENT_LABEL,
          hits: recent.length > 0 ? [...recent, clearHit(CLEAR_RECENT_LABEL)] : [],
        },
        { kind: 'tab' as const, label: TABS_LABEL, hits: this.tabEntries().map((e) => e.item) },
        { kind: 'page' as const, label: PAGES_LABEL, hits: this.pageEntries().map((e) => e.item) },
      ].filter((g) => g.hits.length > 0);
    }
    const find = (
      kind: keyof typeof GROUP_LIMITS,
      label: string,
      entries: readonly SearchEntry<PaletteHit>[],
    ): RankedGroup => {
      const { items, best } = rankedSearch(entries, q, GROUP_LIMITS[kind], this.collator);
      return { kind, label, hits: items, best };
    };
    return orderGroups([
      find('tab', TABS_LABEL, this.tabEntries()),
      find('place', PLACES_LABEL, this.placeEntries()),
      find('concept', CONCEPTS_LABEL, this.conceptEntries()),
      find('indicator', INDICATORS_LABEL, this.indicatorEntries()),
      find('dataset', DATASETS_LABEL, this.datasetEntries()),
      find('category', CATEGORIES_LABEL, this.categoryEntries()),
      find('page', PAGES_LABEL, this.pageEntries()),
    ]);
  });

  private readonly options = computed(() => flatten(this.groups()));

  /** The groups as drawn: each option with its id, index, icon, name and the query's words marked in its name. */
  protected readonly view = computed(() => {
    const words = queryWords(this.query());
    let index = 0;
    return this.groups().map((g) => ({
      kind: g.kind,
      label: g.label,
      rows: g.hits.map((hit) => {
        const i = index++;
        return {
          hit,
          index: i,
          id: optionId(i),
          icon: this.iconOf(hit),
          segments: markMatches(hit.name, words),
        };
      }),
    }));
  });

  protected readonly active = computed<PaletteHit | null>(() => {
    const options = this.options();
    return options[Math.min(this.activeIndex(), options.length - 1)] ?? null;
  });

  protected readonly activeId = computed(() =>
    this.active() ? optionId(Math.min(this.activeIndex(), this.options().length - 1)) : null,
  );

  /** Why no place is among the results: the list of places is on its way, or could not be read; '' once it is here. */
  protected readonly placesNote = computed(() =>
    !this.query().trim() || this.geography.ready()
      ? ''
      : this.geography.failed()
        ? PLACES_FAILED
        : PLACES_LOADING,
  );

  /** Said by the polite live region while there is a query: how many results are listed. */
  protected readonly status = computed(() => {
    if (!this.query().trim()) {
      return '';
    }
    const count = this.options().length;
    const note = this.placesNote();
    return count === 0 ? note || NO_RESULTS : [resultCount(count), note].filter(Boolean).join('. ');
  });

  /** The active place's population, loaded from its file once the reader rests on it (wide screens only). */
  private readonly population = new IdleLoader<PlaceFact | null>((id) => {
    const entity = this.geography.entity(id);
    if (!entity) {
      return of(null);
    }
    const candidates = populationsAt(this.catalog.datasets(), this.countryCode, entity.level).map(
      (c) => c.ref,
    );
    return this.places
      .place(entity.level, id)
      .pipe(map((file) => populationFact(file, candidates)));
  });

  protected readonly placeFact = computed(() => {
    const hit = this.active();
    return hit?.kind === 'place' ? this.population.state(hit.id) : undefined;
  });

  /** The active concept with its figures, for the preview. */
  protected readonly activeConcept = computed(() => {
    const hit = this.active();
    return hit?.kind === 'concept' ? this.concepts().find((c) => c.id === hit.id) : undefined;
  });

  constructor() {
    if (this.recent().some((r) => r.kind === 'concept')) {
      this.knowledge.load();
    }
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => this.population.destroy());
    effect(() => {
      const hit = this.active();
      const id = hit?.kind === 'place' && this.wide() ? hit.id : null;
      // Untracked: a load's own progress must not restart the wait for the next one.
      untracked(() => this.population.want(id));
    });
    // The active option stays in view.
    effect(() => {
      const id = this.activeId();
      afterNextRender(
        () => {
          const option = id ? document.getElementById(id) : null;
          option?.scrollIntoView?.({ block: 'nearest' });
        },
        { injector: this.injector },
      );
    });
    // Another page opens under the palette (Back, a key): it closes. Not when the page shown writes its own query (a
    // play, the first values that arrive), nor for the site's first page; a link of the preview closes it by itself.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationStart),
        filter((e) => this.router.navigated && pathOf(e.url) !== pathOf(this.router.url)),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.close());
    const query = typeof window !== 'undefined' ? window.matchMedia?.(WIDE_QUERY) : undefined;
    if (query) {
      const update = (event: MediaQueryListEvent) => this.wide.set(event.matches);
      query.addEventListener('change', update);
      destroyRef.onDestroy(() => query.removeEventListener('change', update));
    }
  }

  protected onInput(value: string): void {
    this.knowledge.load();
    this.query.set(value);
    this.activeIndex.set(0);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const count = this.options().length;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        this.activeIndex.set(
          moveActive(this.activeIndex(), count, event.key === 'ArrowDown' ? 1 : -1),
        );
        break;
      case 'PageDown':
      case 'PageUp':
        event.preventDefault();
        this.activeIndex.set(
          groupStep(this.groups(), this.activeIndex(), event.key === 'PageDown' ? 1 : -1),
        );
        break;
      case 'Enter': {
        const hit = this.active();
        if (hit && !event.isComposing) {
          event.preventDefault();
          this.choose(hit, event.shiftKey);
        }
        break;
      }
    }
  }

  /** Opens the result (its secondary link with `secondary`, when it has one); "Clear recent" forgets the list. */
  protected choose(hit: PaletteHit, secondary = false): void {
    if (hit.kind === 'clear') {
      this.recent.set([]);
      saveRecent(storage(), []);
      this.activeIndex.set(0);
      return;
    }
    const recent = recentOf(hit);
    if (recent) {
      this.recent.update((list) => pushRecent(list, recent));
      saveRecent(storage(), this.recent());
    }
    const link = (secondary && hit.secondary) || hit.link;
    if (link) {
      this.go(link);
    }
  }

  protected hover(index: number): void {
    if (index !== this.activeIndex()) {
      this.activeIndex.set(index);
    }
  }

  /** A link of the preview was followed: the palette closes, also when it leads to the page shown. */
  protected onPreviewClick(event: MouseEvent): void {
    if (followsLink(event)) {
      this.close();
    }
  }

  private go(link: PaletteLink): void {
    this.close();
    void this.router.navigate([...link.commands], {
      queryParams: link.queryParams,
      fragment: link.fragment,
      info: OPENS_PAGE,
    });
  }

  private close(): void {
    if (!this.closed) {
      this.closed = true;
      this.dialogRef?.close();
    }
  }

  /** What the result is about, from what the search has read already; for a place, a page or a tab, its kind. */
  private iconOf(hit: PaletteHit): IconName {
    switch (hit.kind) {
      case 'category':
        return categoryIcon(hit.id);
      case 'dataset':
        return categoryIcon(this.catalog.dataset(hit.id)?.category);
      case 'indicator': {
        const [datasetId, indicatorId] = hit.id.split('/');
        return indicatorIcon(indicatorId, this.catalog.dataset(datasetId)?.category, datasetId);
      }
      case 'concept': {
        const first = this.concepts().find((c) => c.id === hit.id)?.indicators[0];
        return topicIcon(hit.id) ?? categoryIcon(first?.dataset.category);
      }
      default:
        return PALETTE_ICONS[hit.kind];
    }
  }

  private conceptHit(c: ConceptSummary): PaletteHit {
    return conceptHit(c, conceptCounts(c.indicators.length, c.datasets));
  }

  private categoryHit(id: string): PaletteHit {
    const info = this.catalog.categoryInfos().find((c) => c.id === id);
    const parent = info?.parent ? this.catalog.categoryName(info.parent) : '';
    const scope = new Set(this.catalog.categoryScope(id));
    const count = this.catalog.datasets().filter((d) => scope.has(d.category)).length;
    return categoryHit(
      id,
      this.catalog.categoryName(id),
      parent ? `${parent} · ${datasetCount(count)}` : datasetCount(count),
    );
  }

  private resolveRecent(item: RecentItem): PaletteHit | null {
    switch (item.kind) {
      case 'place': {
        const e = this.geography.entity(item.id);
        return e ? placeHit(e, this.catalog.levelName(e.level), this.shownParent(e)) : null;
      }
      case 'concept': {
        const c = this.concepts().find((x) => x.id === item.id);
        return c ? this.conceptHit(c) : null;
      }
      case 'dataset': {
        const d = this.catalog.dataset(item.id);
        return d ? datasetHit(d.id, d.title, this.catalog.categoryName(d.category)) : null;
      }
      case 'indicator': {
        const [datasetId, indicatorId] = item.id.split('/');
        const o = this.catalog.indicatorOption({ datasetId, indicatorId: indicatorId ?? '' });
        return o
          ? indicatorHit(o.dataset.id, o.dataset.title, o.indicator.id, o.indicator.name)
          : null;
      }
      case 'category':
        return this.catalog.categoryOptions().some((o) => o.id === item.id)
          ? this.categoryHit(item.id)
          : null;
    }
  }

  /** A place's parent name, unless the parent is the top of the hierarchy (the country says nothing new). */
  private shownParent(entity: GeoEntity): string | undefined {
    const parent = this.geography.entity(entity.parentId);
    return parent?.parentId ? parent.name : undefined;
  }
}

function optionId(index: number): string {
  return `lx-palette-option-${index}`;
}

function matches(query: string): boolean {
  return typeof window !== 'undefined' && (window.matchMedia?.(query).matches ?? false);
}

function storage(): Storage | undefined {
  return typeof localStorage === 'undefined' ? undefined : localStorage;
}
