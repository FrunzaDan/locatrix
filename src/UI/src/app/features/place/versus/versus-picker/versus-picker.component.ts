import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatNumber } from '../../../../core/i18n/format';
import { formatLocale } from '../../../../core/i18n/locale';
import { GeographyStore } from '../../../../core/stores/geography-store.service';
import { GeoEntity } from '../../../../interfaces/geography';
import { PlaceSearch } from '../../../../shared/geography/place-search';
import { PlacePreviewDirective } from '../../../../shared/place-preview/place-preview.directive';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { versusChoices, versusQuery } from '../versus';

let nextId = 0;

/**
 * "Compare with…": a search over the places of the page's place's level (the global search's ranking); each result
 * is a link that opens the side-by-side tab with that place. Only the same level is offered (owner question 7).
 */
@Component({
  selector: 'lx-versus-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, PlacePreviewDirective, RouterLink],
  templateUrl: './versus-picker.component.html',
  styleUrl: './versus-picker.component.scss',
})
export class VersusPickerComponent {
  /** The page's place: its level is searched, and it is never offered. */
  readonly place = input.required<GeoEntity>();
  /** Places not offered (the one shown beside it now). */
  readonly exclude = input<readonly string[]>([]);

  private readonly geography = inject(GeographyStore);
  private readonly places = inject(PlaceSearch);
  private readonly collator = new Intl.Collator(formatLocale());

  protected readonly fieldId = `lx-versus-picker-${nextId++}`;
  protected readonly query = signal('');
  protected readonly found = computed(() =>
    versusChoices(
      this.geography.entities(),
      this.place(),
      this.exclude(),
      this.query(),
      (id) => (id ? (this.geography.entity(id)?.name ?? null) : null),
      8,
      this.collator,
      (place, choice) => this.places.entry(place, choice),
    ),
  );
  protected readonly versusQuery = versusQuery;

  /** What the search found, for the live region: nothing until something is typed. */
  protected readonly status = computed(() => {
    if (!this.query().trim()) {
      return '';
    }
    const { items, total } = this.found();
    const shown = formatNumber(items.length);
    const all = formatNumber(total);
    if (total === 0) {
      return $localize`:Live status of the place picker of the side-by-side tab when nothing matches@@placeVersus.picker.none:No place of this level matches.`;
    }
    return total > items.length
      ? $localize`:Live status of the place picker; SHOWN of ALL matching places are listed@@placeVersus.picker.some:${shown}:shown: of ${all}:all: matching places shown.`
      : $localize`:Live status of the place picker; COUNT matching places are listed@@placeVersus.picker.all:${all}:count: matching places shown.`;
  });

  protected onInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }
}
