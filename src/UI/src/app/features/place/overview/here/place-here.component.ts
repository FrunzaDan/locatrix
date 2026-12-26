import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { topLevelCategory } from '../../../../core/stores/category-tree';
import { ContentStore } from '../../../../core/stores/content-store.service';
import { GeoEntity } from '../../../../interfaces/geography';
import { PlaceArtifact } from '../../../../interfaces/place';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import { ValueFlagComponent } from '../../../../shared/ui/value-flag/value-flag.component';
import { indicatorAnchor, mapLayersLink } from '../../../../shared/url/app-links';
import { PlaceTransportComponent } from '../../transport/place-transport.component';
import { HereItem, hereItems } from './here-items';

/**
 * "What is here" (view `what-is-here`, ADR-0104): under the map card, how many family doctors, pharmacies, children in
 * kindergarten and pupils the national sources count in the place, the length of its networks and its trains. Only at
 * the catalog's finest level: a county has all of them. A 0 and a missing value each say what the source counts or lacks.
 */
@Component({
  selector: 'lx-place-here',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    PlaceTransportComponent,
    RouterLink,
    SourceChipComponent,
    ValueFlagComponent,
  ],
  templateUrl: './place-here.component.html',
  styleUrl: './place-here.component.scss',
})
export class PlaceHereComponent {
  readonly place = input.required<GeoEntity>();
  readonly file = input.required<PlaceArtifact | null>();

  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);

  private readonly view = computed(() => this.content.view('what-is-here'));
  /** The catalog lists its levels coarse first. */
  private readonly isFinest = computed(
    () => this.catalog.country()?.levels.at(-1)?.id === this.place().level,
  );
  protected readonly items = computed(() =>
    this.isFinest() ? hereItems(this.view(), this.file(), this.catalog.datasets()) : [],
  );
  protected readonly note = computed(() => this.view()?.text('note') ?? '');
  protected readonly anyMissing = computed(() => this.items().some((i) => i.state === 'none'));
  protected readonly sources = computed(() =>
    this.catalog.sources([...new Set(this.items().flatMap((i) => i.sourceIds))]),
  );

  /** The link's name on its own: it says what it shows. */
  protected mapLabel(item: HereItem): string {
    return $localize`:Accessible name of the link from something counted in a place to the map that shows where they are@@placeHere.item.mapLabel:Show on the map: ${item.label}:what:`;
  }

  /** The map with the item's layers, those the catalog has; null without any. */
  protected mapLink(item: HereItem) {
    const known = new Set(this.catalog.overlays().map((o) => o.id));
    const layers = item.layers.filter((id) => known.has(id));
    return layers.length > 0 ? mapLayersLink(layers, this.place().id) : null;
  }

  /** Where the item is shown in full: its category's tab here, or its dataset's page when the place has no value. */
  protected link(item: HereItem) {
    const category = this.catalog.dataset(item.ref.datasetId)?.category;
    return item.onPage && category
      ? {
          commands: [],
          queryParams: { tab: topLevelCategory(category, this.catalog.categoryInfos()) },
          fragment: `place-ds-${item.ref.datasetId}`,
        }
      : {
          commands: ['/datasets', item.ref.datasetId],
          queryParams: {},
          fragment: indicatorAnchor(item.ref.indicatorId),
        };
  }
}
