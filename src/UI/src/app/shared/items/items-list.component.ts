import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatNumber } from '../../core/i18n/format';
import { fold } from '../../core/i18n/text';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { repeatedNameLabels } from '../geography/place-names';
import { parentNameOf } from '../hover-card/parent-name';
import { PlacePreviewDirective } from '../place-preview/place-preview.directive';
import { IconComponent } from '../ui/icon/icon.component';
import { SourceChipComponent } from '../ui/source-chip/source-chip.component';
import { CountLayers, recordMapLink } from '../map/count-layers';
import { placeLink } from '../url/app-links';
import { itemFields, itemTitle, safeHref } from './item-fields';
import { ItemsSelection, itemMatches } from './items-select';

/** At first this many records are drawn; "Show all" draws the rest. */
const FIRST = 100;

/**
 * The records behind a count (ADR-0083), as the value details dialog shows them (ADR-0084): each with its name as the
 * source writes it, its fields, the source's id and links; a higher level's grouped by the place inside it; a filter
 * above 10 records; the first 100, then "Show more"; the dataset's sources. The caller picks the records
 * (`selectItems`) and says what they add up to.
 */
@Component({
  selector: 'lx-items-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, PlacePreviewDirective, RouterLink, SourceChipComponent],
  templateUrl: './items-list.component.html',
  styleUrl: './items-list.component.scss',
})
export class ItemsListComponent {
  readonly selection = input.required<ItemsSelection>();
  /** The dataset that lists the records: its sources are credited under the list. */
  readonly datasetId = input.required<string>();
  readonly indicatorId = input.required<string>();
  /** The period the records are counted in. */
  readonly period = input.required<string>();
  /** The map layers that show them (ADR-0120); null: none does. */
  readonly onMap = input<CountLayers | null>(null);
  /** A link of the list was followed: what holds the list closes. */
  readonly followed = output<void>();

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);

  protected readonly sources = computed(() =>
    this.catalog.sources(this.catalog.dataset(this.datasetId())?.sourceIds ?? []),
  );

  protected readonly filter = signal('');
  protected readonly showAll = signal(false);

  /** The records grouped by place (a county's by its UATs, by name), filtered. */
  protected readonly groups = computed(() => {
    const s = this.selection();
    const needle = fold(this.filter().trim());
    const byPlace = new Map<string, { item: (typeof s.items)[number]['item']; i: number }[]>();
    s.items.forEach((p, i) => {
      if (itemMatches(p.item, needle, fold)) {
        byPlace.set(p.place, [...(byPlace.get(p.place) ?? []), { item: p.item, i }]);
      }
    });
    // The list lies in one place: only names repeated in it need their parent.
    const listed = [...byPlace.keys()].flatMap((id) => this.geography.entity(id) ?? []);
    const labels = repeatedNameLabels(listed, parentNameOf(this.geography));
    return [...byPlace.entries()]
      .map(([id, items]) => ({
        id,
        name: labels.get(id) ?? this.geography.name(id),
        items: items.map(({ item, i }) => {
          const title = itemTitle(item);
          return {
            key: `${id}-${i}`,
            title: title.text,
            described: title.described,
            fields: itemFields(item, title.used),
            url: safeHref(item.url),
            ref: item.ref ?? null,
            map: this.mapLink(item.ref, id),
            weight:
              item.weight !== undefined && item.weight !== 1 ? formatNumber(item.weight) : null,
          };
        }),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });
  protected readonly shownCount = computed(() =>
    this.groups().reduce((n, g) => n + g.items.length, 0),
  );
  /** The groups cut to the first {@link FIRST} records until "Show all". */
  protected readonly visible = computed(() => {
    if (this.showAll()) {
      return this.groups();
    }
    let left = FIRST;
    return this.groups()
      .map((g) => {
        const items = g.items.slice(0, Math.max(0, left));
        left -= items.length;
        return { ...g, items };
      })
      .filter((g) => g.items.length > 0);
  });
  protected readonly hidden = computed(() =>
    this.showAll() ? 0 : Math.max(0, this.shownCount() - FIRST),
  );
  protected readonly manyPlaces = computed(() => this.selection().places > 1);
  /** A place of the list, at the count its records make up. */
  protected readonly link = (id: string) =>
    placeLink(id, { datasetId: this.datasetId(), indicatorId: this.indicatorId() });

  /** The map with one record selected, framed on its place when the map draws that; null when no layer has it. */
  private mapLink(ref: string | undefined, placeId: string) {
    const onMap = this.onMap();
    const level = this.geography.entity(placeId)?.level;
    const drawn = level && this.catalog.boundaryLevels().includes(level) ? placeId : null;
    return onMap && ref ? recordMapLink(onMap, this.period(), ref, drawn) : null;
  }

  protected mapLabel(record: string): string {
    return $localize`:Accessible name of the link from a record in the list behind a count to its point on the map; RECORD its name@@items.dialog.onMapLabel:On the map: ${record}:record:`;
  }

  protected onFilter(event: Event): void {
    this.filter.set((event.target as HTMLInputElement).value);
  }
}
