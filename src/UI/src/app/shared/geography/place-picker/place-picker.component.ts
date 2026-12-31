import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { formatNumber } from '../../../core/i18n/format';
import { formatLocale } from '../../../core/i18n/locale';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { GeoLevel } from '../../../interfaces/geography';
import { search } from '../../indicators/search';
import { PlacePreviewDirective } from '../../place-preview/place-preview.directive';
import { IconComponent } from '../../ui/icon/icon.component';
import { PLACES_FAILED, PLACES_LOADING, PlaceSearch } from '../place-search';

let nextId = 0;

/** A place the picker offers. */
interface Choice {
  readonly id: string;
  readonly name: string;
  readonly parent: string | null;
  /** The level's name, shown while no level is chosen yet. */
  readonly level: string | null;
}

/**
 * Finds one place by typing its name (the Compare page's "Add a place", Find's "near which place"): a search over the places of `levels` (the global search's matching, `PlaceSearch`); each result is a button that emits
 * the place's id, and Enter in the field takes the first.
 */
@Component({
  selector: 'lx-place-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, PlacePreviewDirective],
  templateUrl: './place-picker.component.html',
  styleUrl: './place-picker.component.scss',
})
export class PlacePickerComponent {
  /** The label over the field ("Add a place"). */
  readonly label = input.required<string>();
  /** The levels searched, e.g. the chosen places' level. */
  readonly levels = input.required<readonly GeoLevel[]>();
  /** Places not offered (those already chosen). */
  readonly exclude = input<readonly string[]>([]);
  /** `data-testid` of the field, for a page with two of them. */
  readonly testId = input('place-picker');
  readonly picked = output<string>();

  private readonly geography = inject(GeographyStore);
  private readonly catalog = inject(CatalogStore);
  private readonly placeSearch = inject(PlaceSearch);
  private readonly collator = new Intl.Collator(formatLocale());

  protected readonly fieldId = `lx-place-picker-${nextId++}`;
  protected readonly query = signal('');
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  private readonly entries = computed(() => {
    const levels = this.levels();
    const exclude = new Set(this.exclude());
    const withLevel = levels.length > 1;
    return this.geography
      .entities()
      .filter((e) => levels.includes(e.level) && !exclude.has(e.id))
      .map((e) => {
        const parent = e.parentId ? (this.geography.entity(e.parentId)?.name ?? null) : null;
        return this.placeSearch.entry<Choice>(e, {
          id: e.id,
          name: e.name,
          parent,
          level: withLevel ? lowerFirst(this.catalog.levelName(e.level)) : null,
        });
      });
  });
  protected readonly found = computed(() => search(this.entries(), this.query(), 8, this.collator));

  protected readonly failed = this.geography.failed;
  /** What the search found, for the live region: nothing until something is typed, or that there is nothing to search. */
  protected readonly status = computed(() => {
    if (this.failed()) {
      return PLACES_FAILED;
    }
    if (!this.query().trim()) {
      return '';
    }
    if (!this.geography.ready()) {
      return PLACES_LOADING;
    }
    const { items, total } = this.found();
    const shown = formatNumber(items.length);
    const all = formatNumber(total);
    if (total === 0) {
      return $localize`:Live status of the place picker of the Compare page when nothing matches@@comparePage.picker.none:No place matches. Check the spelling.`;
    }
    return total > items.length
      ? $localize`:Live status of the place picker of the Compare page; SHOWN of ALL matching places are listed@@comparePage.picker.some:${shown}:shown: of ${all}:all: matching places shown.`
      : $localize`:Live status of the place picker of the Compare page; COUNT matching places are listed@@comparePage.picker.all:${all}:count: matching places shown.`;
  });

  /** The field, for a page that puts the focus there after a change. */
  element(): HTMLElement {
    return this.field().nativeElement;
  }

  protected onInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  /** Enter takes the first result, as in the search palette. */
  protected onEnter(event: Event): void {
    const first = this.found().items[0];
    if (first && !(event as KeyboardEvent).isComposing) {
      event.preventDefault();
      this.pick(first.id);
    }
  }

  protected pick(id: string): void {
    this.query.set('');
    this.picked.emit(id);
  }
}
