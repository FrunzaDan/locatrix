import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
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
import { CatalogStore } from '../../services/catalog-store.service';
import { GeographyStore } from '../../services/geography-store.service';
import { GeoEntity } from '../../interfaces/geography';
import { IconComponent } from '../icon/icon.component';
import { formatLocale, pluralCategory } from '../../utils/locale';
import { formatNumber } from '../../utils/format';
import { search, SEARCH_LIMIT, SearchEntry, searchEntry } from '../../utils/search';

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

/** Below this width the field folds into a search button (the same query as the component's SCSS). */
const COMPACT_QUERY = '(max-width: 600px)';

/** Elements where `/` is typed as text or handled by the control itself. */
const TYPING_ROLES = new Set(['textbox', 'searchbox', 'combobox', 'listbox', 'menu', 'option']);

/** True when a key pressed in `target` belongs to that element (a text field, a select, an open list). */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    TYPING_ROLES.has(target.getAttribute('role') ?? '')
  );
}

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
        {
          kind: 'place',
          key: `place:${e.id}`,
          name: e.name,
          detail: parent ? `${level} · ${parent}` : level,
          commands: ['/places', e.id],
        },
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
      return searchEntry<SearchHit>(
        {
          kind: 'dataset',
          key: `dataset:${d.id}`,
          name: d.title,
          detail: category,
          commands: ['/datasets', d.id],
        },
        d.title,
        [...d.tags, category],
      );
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
    const hit = event.option.value as SearchHit;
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
