import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import {
  MatAutocomplete,
  MatAutocompleteModule,
  MatAutocompleteSelectedEvent,
  MatAutocompleteTrigger,
} from '@angular/material/autocomplete';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { formatNumber, unitLabel } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';
import {
  IndicatorEntry,
  IndicatorFacts,
  firstChoices,
  indicatorEntries,
  loadRecentIndicators,
  PickerGroup,
  pushRecentIndicator,
  recentChoices,
  resultCount,
  saveRecentIndicators,
  searchIndicators,
} from '../indicator-search';
import { KnowledgeService } from '../../knowledge/knowledge.service';
import { IconComponent } from '../../ui/icon/icon.component';
import { IconName } from '../../../core/config/icons.constants';
import { categoryIcon } from '../data-icons';
import { indicatorIcon } from '../topic-icons';

/** A picker group as the pages build it (`shared/indicators/indicator-groups.ts`): a label and its choices. */
export type SelectGroup = PickerGroup;

const RECENT_LABEL = $localize`:Group at the top of an indicator picker listing the indicators chosen last@@pickerUx.indicatorSelect.recent:Recently used`;
const PLACEHOLDER = $localize`:Placeholder of the indicator picker's text field@@pickerUx.indicatorSelect.placeholder:Type to search`;
const NO_MATCH = $localize`:Shown in an indicator picker when no indicator holds every typed word@@pickerUx.indicatorSelect.noMatch:No indicator matches these words. Try fewer or other words.`;

/** Choices drawn when the list opens or the query changes; more are drawn as the reader scrolls or moves down. */
const FIRST_ROWS = 60;
const ROWS_PER_STEP = 100;
/** More rows are drawn when the reader comes this close to the last one drawn (rows, or pixels of scroll). */
const NEAR_END_ROWS = 8;
const NEAR_END_PX = 400;

/** "12 indicators match", said by the live region while the reader types. */
function matchCount(n: number): string {
  const count = formatNumber(n);
  switch (pluralCategory(n)) {
    case 'one':
      return $localize`:Live status of an indicator picker, exactly one result@@pickerUx.indicatorSelect.countOne:${count}:count: indicator matches`;
    case 'few':
      return $localize`:Live status of an indicator picker, a few results (Romanian 2–19)@@pickerUx.indicatorSelect.countFew:${count}:count: indicators match`;
    default:
      return $localize`:Live status of an indicator picker, many results@@pickerUx.indicatorSelect.countOther:${count}:count: indicators match`;
  }
}

/**
 * Indicator picker: a searchable combobox (Material autocomplete on a text field) over the groups a page passes.
 * Typing filters by indicator name, dataset, category (and its parent), unit, tags and concept (ADR-0100), folded for diacritics, ranked
 * name first (`shared/indicators/indicator-search.ts`), the matched words marked. The field shows the chosen indicator; Escape
 * or leaving the field without choosing puts it back. When the field is focused and nothing is typed, the indicators
 * chosen last (`localStorage` `lx-recent-indicators`, keys only) come first, if the page still offers them.
 *
 * The page decides what is offered (traits rules, forbidden pairs): only the `groups` input is listed. Exception to
 * "shared components inject no services" (like `lx-indicator-description`): it reads `CatalogStore` and
 * `KnowledgeService`, only to find an indicator by its dataset, category, unit, tags and concept, so the pages' inputs stay as they were.
 */
@Component({
  selector: 'lx-indicator-select',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [MatFormFieldModule, MatInputModule, MatAutocompleteModule, IconComponent],
  templateUrl: './indicator-select.component.html',
  styleUrl: './indicator-select.component.scss',
})
export class IndicatorSelectComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly injector = inject(Injector);
  private readonly knowledge = inject(KnowledgeService);

  readonly groups = input.required<readonly SelectGroup[]>();
  readonly value = input<string | null>(null);
  readonly label = input(
    $localize`:Default label of an indicator picker@@places.indicatorSelect.label:Indicator`,
  );
  /** When set, a first choice that picks no indicator (God's Eye's "None"), with the value {@link noneValue}. */
  readonly noneLabel = input<string | null>(null);
  readonly noneValue = input('none');
  readonly valueChange = output<string>();

  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  private readonly trigger = viewChild.required(MatAutocompleteTrigger);
  private readonly panel = viewChild.required(MatAutocomplete);

  protected readonly recentLabel = RECENT_LABEL;
  protected readonly placeholder = PLACEHOLDER;
  protected readonly noMatch = NO_MATCH;

  /** What the reader typed since the field showed the chosen indicator; null while it shows it. */
  protected readonly query = signal<string | null>(null);
  protected readonly searching = computed(() => (this.query() ?? '').trim() !== '');

  /** The catalog's indicators by key and categories' parents, looked up once per choice. */
  private readonly optionsByKey = computed(
    () => new Map(this.catalog.indicatorOptions().map((o) => [o.key, o] as const)),
  );
  private readonly parents = computed(
    () => new Map(this.catalog.categoryInfos().map((c) => [c.id, c.parent] as const)),
  );

  /** Every choice with its texts folded once per catalog and page. */
  private readonly entries = computed(() =>
    indicatorEntries(this.groups(), (value) => this.facts(value)),
  );
  private readonly byValue = computed(
    () => new Map(this.entries().map((e) => [e.value, e] as const)),
  );

  protected readonly results = computed(() => searchIndicators(this.entries(), this.query() ?? ''));

  /**
   * The field's leading icon: the chosen indicator's own (`shared/indicators/topic-icons.ts`) while it shows a
   * choice, the magnifier while the reader types or nothing is chosen. Decoration: the field's text says the same.
   */
  protected readonly fieldIcon = computed<IconName>(() => {
    const value = this.value();
    return this.searching() || value === null || this.categoryOf(value) === undefined
      ? 'search'
      : this.iconOf(value);
  });
  protected readonly count = computed(() => resultCount(this.results()));

  /**
   * How many choices are drawn: {@link FIRST_ROWS} for new results, then more as the reader scrolls or moves towards
   * the end. 1,400 Material options take about a second to draw (and a quarter of one to remove on the next
   * keystroke), so drawing them all at once froze the field on open and while typing.
   */
  private readonly drawn = linkedSignal({ source: this.results, computation: () => FIRST_ROWS });
  protected readonly shown = computed(() =>
    firstChoices(this.results(), this.drawn()).map((g) => {
      // A group is one dataset: its category's icon and name come after the dataset's title.
      const category = g.items.length > 0 ? this.categoryOf(g.items[0].value) : undefined;
      return {
        ...g,
        icon: categoryIcon(category),
        category: category === undefined ? null : this.catalog.categoryName(category),
      };
    }),
  );
  private readonly onPanelScroll = (event: Event) => {
    const list = event.target as HTMLElement;
    if (list.scrollTop + list.clientHeight > list.scrollHeight - NEAR_END_PX) {
      this.drawMore();
    }
  };
  private scrolled: HTMLElement | null = null;

  private readonly recent = signal<readonly string[]>(loadRecentIndicators(this.storage()));
  /** The recent choices, shown while nothing is typed; only those this picker still offers. */
  protected readonly recentShown = computed<readonly IndicatorEntry[]>(() =>
    this.searching() ? [] : recentChoices(this.recent(), this.entries()),
  );

  /** The text of the chosen value: its indicator's name, the "none" label, or nothing. */
  protected readonly selectedLabel = computed(() => {
    const value = this.value();
    if (value === null) {
      return '';
    }
    const none = this.noneLabel();
    if (none !== null && value === this.noneValue()) {
      return none;
    }
    return this.byValue().get(value)?.label ?? '';
  });

  /** Said by the polite live region while the reader types: how many indicators match. */
  protected readonly status = computed(() => {
    if (!this.searching()) {
      return '';
    }
    const n = this.count();
    return n === 0 ? NO_MATCH : matchCount(n);
  });

  /** What the field shows for an option the autocomplete writes into it. */
  protected readonly displayWith = (value: string | null): string => {
    if (value === null) {
      return '';
    }
    const none = this.noneLabel();
    return none !== null && value === this.noneValue()
      ? none
      : (this.byValue().get(value)?.label ?? '');
  };

  constructor() {
    inject(DestroyRef).onDestroy(() => this.unwatchScroll());
    // The field follows the chosen value whenever the reader is not typing.
    effect(() => {
      const text = this.selectedLabel();
      const field = this.field()?.nativeElement;
      if (field && this.query() === null) {
        field.value = text;
      }
    });
  }

  protected onInput(text: string): void {
    this.query.set(text);
  }

  protected onFocus(field: HTMLInputElement): void {
    // What each indicator measures is searched too (ADR-0100), once the small file is read.
    this.knowledge.load();
    // The whole text is selected, so typing replaces the chosen name; a click keeps the caret where it lands after.
    requestAnimationFrame(() => {
      if (document.activeElement === field && this.query() === null) {
        field.select();
      }
    });
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Tab') {
      // The autocomplete listens for Tab only once its list is drawn: under a held Tab the focus has moved on by then,
      // and the list would stay open over the page.
      this.trigger().closePanel();
      return;
    }
    const modified = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
    if (event.key === 'Escape' && !modified) {
      this.restore();
      return;
    }
    if ((event.key === 'Home' || event.key === 'End') && !modified && this.trigger().panelOpen) {
      const keys = this.panel()._keyManager;
      event.preventDefault();
      if (event.key === 'Home') {
        keys.setFirstItemActive();
        this.scrollToActive('nearest');
      } else if (this.drawn() >= this.count()) {
        keys.setLastItemActive();
        this.scrollToActive('nearest');
      } else {
        // The last choice is not drawn yet: draw them all (a pause, asked for), then go there.
        this.drawn.set(this.count());
        this.afterOptionsChange(() => {
          this.panel()._keyManager.setLastItemActive();
          this.scrollToActive('nearest');
        });
      }
    }
  }

  protected onBlur(): void {
    // While the list is open, a click on an option blurs the field first: the list closes, then `closed` restores.
    if (!this.trigger().panelOpen) {
      this.restore();
    }
  }

  protected onOpened(): void {
    this.watchScroll();
    if (this.searching()) {
      return;
    }
    // Opened on the chosen indicator, as a select would, when it is among the first rows drawn or the recent ones.
    afterNextRender(
      () => {
        const value = this.value();
        const current = this.panel()
          .options.toArray()
          .filter((o) => o.value === value)
          .at(-1);
        if (current && this.trigger().panelOpen) {
          this.panel()._keyManager.setActiveItem(current);
          this.scrollToActive('center');
        }
      },
      { injector: this.injector },
    );
  }

  protected onClosed(): void {
    this.unwatchScroll();
    this.drawn.set(FIRST_ROWS);
    // After a choice nothing is typed any more (the field shows it); otherwise what was typed is dropped.
    if (this.query() !== null) {
      this.restore();
    }
  }

  protected onSelected(event: MatAutocompleteSelectedEvent): void {
    const value = event.option.value as string;
    this.query.set(null);
    const field = this.field()?.nativeElement;
    if (field) {
      field.value = this.displayWith(value);
    }
    if (value !== this.noneValue() || this.noneLabel() === null) {
      const recent = pushRecentIndicator(this.recent(), value);
      this.recent.set(recent);
      saveRecentIndicators(this.storage(), recent);
    }
    if (value !== this.value()) {
      this.valueChange.emit(value);
    }
    // A picker that only adds keeps no value: its field is empty again, ready for the next one.
    afterNextRender(
      () => {
        if (this.value() === null && this.query() === null) {
          this.restore();
        }
      },
      { injector: this.injector },
    );
  }

  /** Moving down the list draws more before the last drawn row is reached (the list would wrap to the top). */
  protected onActivated(): void {
    const index = this.panel()._keyManager.activeItemIndex ?? -1;
    if (index >= this.panel().options.length - NEAR_END_ROWS) {
      this.drawMore();
    }
  }

  private drawMore(): void {
    if (this.drawn() >= this.count()) {
      return;
    }
    const active = this.panel()._keyManager.activeItem;
    this.drawn.update((n) => n + ROWS_PER_STEP);
    // The autocomplete forgets the active option when its options change: the reader keeps their place.
    this.afterOptionsChange(() => {
      if (active && this.trigger().panelOpen) {
        this.panel()._keyManager.setActiveItem(active);
      }
    });
  }

  /** Runs `fn` after the autocomplete's own reaction to a change of options (a task after the render). */
  private afterOptionsChange(fn: () => void): void {
    afterNextRender(() => setTimeout(fn), { injector: this.injector });
  }

  private watchScroll(): void {
    this.unwatchScroll();
    afterNextRender(
      () => {
        const list = this.panel().panel?.nativeElement as HTMLElement | undefined;
        if (list && this.trigger().panelOpen) {
          list.addEventListener('scroll', this.onPanelScroll, { passive: true });
          this.scrolled = list;
        }
      },
      { injector: this.injector },
    );
  }

  private unwatchScroll(): void {
    this.scrolled?.removeEventListener('scroll', this.onPanelScroll);
    this.scrolled = null;
  }

  /** Opens the list from the arrow (a pointer convenience; the keyboard opens it with ↓ or by typing). */
  protected openList(): void {
    this.field()?.nativeElement.focus();
    this.trigger().openPanel();
  }

  /** Back to the chosen indicator's name, nothing typed. */
  private restore(): void {
    this.query.set(null);
    const field = this.field()?.nativeElement;
    if (field) {
      field.value = this.selectedLabel();
    }
  }

  private scrollToActive(block: 'nearest' | 'center'): void {
    const option = this.panel()._keyManager.activeItem?._getHostElement();
    const list = this.panel().panel?.nativeElement as HTMLElement | undefined;
    if (!option || !list) {
      return;
    }
    const o = option.getBoundingClientRect();
    const l = list.getBoundingClientRect();
    if (block === 'center') {
      list.scrollTop += o.top - l.top - (l.height - o.height) / 2;
    } else if (o.top < l.top) {
      list.scrollTop -= l.top - o.top;
    } else if (o.bottom > l.bottom) {
      list.scrollTop += o.bottom - l.bottom;
    }
  }

  /** The catalog category of an indicator's dataset; undefined for a value the catalog does not hold ("none"). */
  protected categoryOf(value: string): string | undefined {
    return this.optionsByKey().get(value)?.dataset.category;
  }

  /** What an indicator counts, as a picture; its category's when no word of its id says it. */
  protected iconOf(value: string): IconName {
    const option = this.optionsByKey().get(value);
    return indicatorIcon(option?.indicator.id, option?.dataset.category, option?.dataset.id);
  }

  /** The texts an indicator is also found by: its dataset, category and parent, unit and tags. */
  private facts(value: string): IndicatorFacts | undefined {
    const option = this.optionsByKey().get(value);
    if (!option) {
      return undefined;
    }
    const category = option.dataset.category;
    const parent = this.parents().get(category);
    const unit = option.indicator.unit;
    const concept = this.knowledge.concept(option.ref);
    return {
      dataset: option.dataset.title,
      categories: [category, ...(parent ? [parent] : [])].map((id) =>
        this.catalog.categoryName(id),
      ),
      others: [
        ...new Set([unit, unitLabel(unit)]),
        ...option.dataset.tags,
        ...(concept ? [this.knowledge.text(concept.name)] : []),
      ],
    };
  }

  private storage(): Storage | undefined {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  }
}
