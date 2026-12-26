import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { PlacePickerComponent } from '../../../shared/geography/place-picker/place-picker.component';
import { KeyMapCardComponent } from '../../../shared/map/key-map/key-map-card.component';
import { defaultMapLevel, mapLevels } from '../../../shared/map/map-levels';
import { PointedPlace } from '../../../shared/pointed-place/pointed-place.service';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { placeLink } from '../../../shared/url/app-links';
import { RankingView } from '../dashboard-views';
import { MyPlacesSectionComponent } from '../my-places/my-places-section.component';
import { RankingCardComponent } from '../ranking-card/ranking-card.component';
import { SavedViewsSectionComponent } from '../saved-views/saved-views-section.component';

/**
 * The dashboard's first screen: a search that leads to the reader's own place, and the first ranking the country
 * features beside a small map of the same figure (a place pointed at in one is lit in the other, ADR-0123). Without a
 * featured ranking only the search is here. Under them what this browser keeps: the places pinned and the views saved.
 */
@Component({
  selector: 'lx-home-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    KeyMapCardComponent,
    MyPlacesSectionComponent,
    PlacePickerComponent,
    RankingCardComponent,
    SavedViewsSectionComponent,
    ViewStateComponent,
  ],
  providers: [PointedPlace],
  templateUrl: './home-start.component.html',
  styleUrl: './home-start.component.scss',
})
export class HomeStartComponent {
  readonly ranking = input<RankingView | null>(null);
  /** The rankings are on their way: the map's room is kept. */
  readonly loading = input(false);

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly router = inject(Router);

  protected readonly levels = this.catalog.boundaryLevels;
  protected readonly searchLabel = $localize`:Label of the field on the dashboard where a visitor types their place; picking one opens its page@@dashboard.start.label:Find your place and see its published figures`;

  /** What the map shows: the ranking's figure, at the level the ranking compares, where that level is one small file. */
  protected readonly map = computed(() => {
    const link = this.ranking()?.link;
    const option =
      link &&
      this.catalog.indicatorOption({ datasetId: link.dataset, indicatorId: link.indicator });
    const level = defaultMapLevel(mapLevels(this.levels()), option?.dataset.geoLevels);
    return option && level && !this.catalog.boundaryTiles(level) ? { value: option, level } : null;
  });
  private readonly level = computed(() => this.map()?.level);
  private readonly boundaries = rxResource({
    params: () => this.level(),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly features = computed(() => valueOf(this.boundaries)?.features ?? []);
  protected readonly failed = computed(() => !!this.boundaries.error());

  protected open(id: string): void {
    void this.router.navigate(placeLink(id).commands);
  }
}
