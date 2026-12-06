import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  MatAutocompleteModule,
  MatAutocompleteSelectedEvent,
  MatAutocompleteTrigger,
} from '@angular/material/autocomplete';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconButton } from '@angular/material/button';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { GeoEntity } from '../../interfaces/geography';
import { IconName } from '../../core/config/icons.constants';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { formatLocale, pluralCategory } from '../../core/i18n/locale';
import { formatNumber } from '../../core/i18n/format';
import { isTypingTarget } from '../shortcuts-sheet/shortcuts';
import { loadRecent, pushRecent, RecentItem, saveRecent } from './recent-items';
import { search, SEARCH_LIMIT, SearchEntry, searchEntry } from '../../shared/indicators/search';

/** One option of the search: what it shows and where it leads. */
export interface SearchHit {
  readonly kind: 'place' | 'dataset' | 'indicator';
  /** Unique within the list (`kind:id`). */
  readonly key: string;
  readonly name: string;
  /** Muted text after the name: a place's level and parent, a dataset's category, an indicator's dataset. */
  readonly detail: string;
  /** Router commands and query parameters of the page it opens. */
  readonly commands: readonly string[];
  readonly queryParams?: Readonly<Record<string, string>>;
}

const SEARCH_KIND_ICONS: Readonly<Record<SearchHit['kind'], IconName>> = {
  place: 'location_on',
  dataset: 'database',
  indicator: 'show_chart',
};

/** Below this width the field folds into a search button (the same query as the component's SCSS). */
const COMPACT_QUERY = '(max-width: 600px)';

/**
 * The shell's search (roadmap D1): places at every level, datasets and indicators, as one Material autocomplete
 * combobox with a group per kind. `/` focuses it from anywhere but a text field; on small screens it folds into a
 * search button. Choosing a result opens the place page, the dataset page or Explore with the indicator.
 */
@Component({
  selector: 'lx-global-search',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatAutocompleteModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconButton,
    IconComponent,
  ],
  templateUrl: './global-search.component.html',
  styleUrl: './global-search.component.scss',
  host: {
    '[class.open]': 'open()',
    '(document:keydown)': 'onDocumentKey($event)',
  },
})
export class GlobalSearchComponent {
  private readonly catalogStore = inject(CatalogStore);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);

  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private readonly toggle = viewChild.required('toggle', { read: ElementRef<HTMLButtonElement> });
  private readonly trigger = viewChild.required(MatAutocompleteTrigger);

  /** Set by the shell when `/` was pressed before this component had loaded: focus the field once rendered. */
  readonly autoFocus = input(false);

  protected readonly query = signal('');
  /** Small screens, where the field folds into a button. */
  private readonly compact = signal(false);
  /** Small screens: the field is unfolded (it is always shown on wider screens). */
  protected readonly open = signal(false);

  /**
   * The places list (entities.json) is loaded the first time the search is used, not with every page: the shell
   * is on every page and most never need it.
   */
  private readonly geography = signal<GeographyStore | null>(null);

  private readonly collator = new Intl.Collator(formatLocale());

  private readonly placeEntries = computed(() => {
    const geography = this.geography();
    if (!geography) {
      return [];
    }
    const levels = this.catalogStore.country()?.levels.map((l) => l.id) ?? [];
    return geography.entities().map((e) => {
      const level = this.catalogStore.levelName(e.level);
      const parent = this.shownParent(geography, e);
      const index = levels.indexOf(e.level);
      return searchEntry<SearchHit>(
        this.placeHit(geography, e),
        e.name,
        [],
        parent ? [parent, level] : [level],
        index < 0 ? levels.length : index,
      );
    });
  });

  private readonly datasetEntries = computed(() =>
    this.catalogStore.datasets().map((d) => {
      const category = this.catalogStore.categoryName(d.category);
      return searchEntry<SearchHit>(this.datasetHit(d.id, d.title, category), d.title, [
        ...d.tags,
        category,
      ]);
    }),
  );

  private readonly indicatorEntries = computed(() =>
    this.catalogStore.indicatorOptions().map(({ dataset, indicator }) =>
      searchEntry<SearchHit>(
        {
          kind: 'indicator',
          key: `indicator:${dataset.id}/${indicator.id}`,
          name: indicator.name,
          detail: dataset.title,
          commands: ['/explore'],
          queryParams: { dataset: dataset.id, indicator: indicator.id },
        },
        indicator.name,
        [],
        [dataset.title],
      ),
    ),
  );

  /** The last places and datasets chosen here (ids only), newest first. */
  private readonly recent = signal<readonly RecentItem[]>(
    loadRecent(typeof localStorage === 'undefined' ? undefined : localStorage),
  );

  /** The recent choices that can be resolved (a place only once the places list is loaded). */
  protected readonly recentHits = computed<readonly SearchHit[]>(() => {
    const geography = this.geography();
    const hits: SearchHit[] = [];
    for (const item of this.recent()) {
      if (item.kind === 'place') {
        const e = geography?.entity(item.id);
        if (geography && e) {
          hits.push(this.placeHit(geography, e));
        }
      } else {
        const d = this.catalogStore.dataset(item.id);
        if (d) {
          hits.push(this.datasetHit(d.id, d.title, this.catalogStore.categoryName(d.category)));
        }
      }
    }
    return hits;
  });

  /** Recent choices are offered while the field is empty. */
  protected readonly showRecent = computed(
    () => !this.query().trim() && this.recentHits().length > 0,
  );

  protected readonly clearOption = CLEAR_OPTION;
  protected readonly recentLabel = RECENT_LABEL;
  protected readonly clearLabel = CLEAR_RECENT_LABEL;

  protected readonly groups = computed(() => {
    const q = this.query();
    const find = (entries: readonly SearchEntry<SearchHit>[]) =>
      search(entries, q, SEARCH_LIMIT, this.collator).items;
    return [
      { kind: 'place', label: PLACES_LABEL, hits: find(this.placeEntries()) },
      { kind: 'dataset', label: DATASETS_LABEL, hits: find(this.datasetEntries()) },
      { kind: 'indicator', label: INDICATORS_LABEL, hits: find(this.indicatorEntries()) },
    ].filter((g) => g.hits.length > 0);
  });

  /** Said by the polite live region while there is a query: how many results are listed. */
  protected readonly status = computed(() => {
    if (!this.query().trim()) {
      return '';
    }
    const count = this.groups().reduce((sum, g) => sum + g.hits.length, 0);
    return count === 0 ? NO_RESULTS : resultCount(count);
  });

  /** The field never shows the chosen option's text: it is emptied for the next search. */
  protected readonly displayNothing = (): string => '';

  constructor() {
    afterNextRender(() => {
      if (this.autoFocus()) {
        this.open.set(this.compact());
        this.focusField();
      }
    });
    const query = typeof window !== 'undefined' ? window.matchMedia?.(COMPACT_QUERY) : undefined;
    if (query) {
      this.compact.set(query.matches);
      const update = (event: MediaQueryListEvent) => {
        this.compact.set(event.matches);
        if (!event.matches) {
          this.open.set(false);
        }
      };
      query.addEventListener('change', update);
      inject(DestroyRef).onDestroy(() => query.removeEventListener('change', update));
    }
  }

  /** Loads the places list on first use. */
  protected activate(): void {
    if (!this.geography()) {
      this.geography.set(this.injector.get(GeographyStore));
    }
  }

  /** Small screens: the search button shows the field and moves the focus into it. */
  protected expand(): void {
    this.open.set(true);
    this.focusField();
  }

  protected onInput(value: string): void {
    this.query.set(value);
  }

  protected onSelected(event: MatAutocompleteSelectedEvent): void {
    const hit = event.option.value as SearchHit | typeof CLEAR_OPTION;
    if (hit === CLEAR_OPTION) {
      this.recent.set([]);
      saveRecent(localStorage, []);
      return;
    }
    if (hit.kind === 'place' || hit.kind === 'dataset') {
      const id = hit.key.slice(hit.kind.length + 1);
      this.recent.update((list) => pushRecent(list, { kind: hit.kind as 'place' | 'dataset', id }));
      saveRecent(localStorage, this.recent());
    }
    this.clear();
    this.open.set(false);
    void this.router.navigate([...hit.commands], { queryParams: hit.queryParams });
  }

  /**
   * Escape: the open list closes first (Material, from its overlay's keydown, after this handler), then the text is
   * cleared, then the small-screen field folds. Material prevents the default of every Escape, so that is not checked.
   */
  protected onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || this.trigger().panelOpen) {
      return;
    }
    if (this.input().nativeElement.value) {
      event.preventDefault();
      this.clear();
    } else if (this.compact() && this.open()) {
      event.preventDefault();
      this.open.set(false);
      this.toggle().nativeElement.focus();
    }
  }

  /** Small screens: leaving an empty field folds it back into the button. */
  protected onBlur(): void {
    if (!this.input().nativeElement.value) {
      this.open.set(false);
    }
  }

  /** `/` anywhere but in a text field or an open list focuses the search (single-key shortcut, like GitHub's). */
  protected onDocumentKey(event: KeyboardEvent): void {
    if (
      event.key !== '/' ||
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      isTypingTarget(event.target)
    ) {
      return;
    }
    event.preventDefault();
    this.open.set(this.compact());
    this.focusField();
  }

  /** Focuses the field once it is rendered (on small screens it may only now be unfolded). */
  private focusField(): void {
    this.activate();
    const field = this.input().nativeElement;
    field.focus();
    if (document.activeElement !== field) {
      afterNextRender(() => field.focus(), { injector: this.injector });
    }
  }

  /** The icon of a result's type (place, dataset, indicator): decoration, the group label names the type. */
  protected hitIcon(kind: SearchHit['kind']): IconName {
    return SEARCH_KIND_ICONS[kind];
  }

  private placeHit(geography: GeographyStore, e: GeoEntity): SearchHit {
    const level = this.catalogStore.levelName(e.level);
    const parent = this.shownParent(geography, e);
    return {
      kind: 'place',
      key: `place:${e.id}`,
      name: e.name,
      detail: parent ? `${level} · ${parent}` : level,
      commands: ['/places', e.id],
    };
  }

  private datasetHit(id: string, title: string, category: string): SearchHit {
    return {
      kind: 'dataset',
      key: `dataset:${id}`,
      name: title,
      detail: category,
      commands: ['/datasets', id],
    };
  }

  private clear(): void {
    this.input().nativeElement.value = '';
    this.query.set('');
  }

  /** A place's parent name, unless the parent is the top of the hierarchy (the country says nothing new). */
  private shownParent(geography: GeographyStore, entity: GeoEntity): string | undefined {
    const parent = geography.entity(entity.parentId);
    return parent?.parentId ? parent.name : undefined;
  }
}

const CLEAR_OPTION = Symbol('clear-recent');
export const RECENT_LABEL = $localize`:Heading of the recently chosen places and datasets in the search@@nav.search.recent:Recent`;
export const CLEAR_RECENT_LABEL = $localize`:Option that forgets the recently chosen places and datasets@@nav.search.clearRecent:Clear recent`;
const PLACES_LABEL = $localize`:Heading of the places group in the search results@@search.globalSearch.places:Places`;
const DATASETS_LABEL = $localize`:Heading of the datasets group in the search results@@search.globalSearch.datasets:Datasets`;
const INDICATORS_LABEL = $localize`:Heading of the indicators group in the search results@@search.globalSearch.indicators:Indicators`;
const NO_RESULTS = $localize`:Said to screen readers when the search finds nothing@@search.globalSearch.noResults:No results`;

/** "1 result", "5 results" in the build's plural forms (Romanian one / few / other). */
function resultCount(count: number): string {
  const n = formatNumber(count);
  switch (pluralCategory(count)) {
    case 'one':
      return $localize`:Number of search results said to screen readers, plural form "one"@@search.globalSearch.resultsOne:${n}:count: result`;
    case 'few':
      return $localize`:Number of search results, plural form "few" (Romanian 0, 2–19, 101–119…; unused in English)@@search.globalSearch.resultsFew:${n}:count: results`;
    default:
      return $localize`:Number of search results, plural form "other" (English 2+; Romanian 20+, which takes "de")@@search.globalSearch.resultsOther:${n}:count: results`;
  }
}
