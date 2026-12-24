import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { OverlayFeature, OverlayInfo } from '../../../interfaces/catalog';
import { PlaceNames } from '../../../shared/geography/place-names';
import { COUNT_LAYERS_VIEW, countOfFeature } from '../../../shared/map/count-layers';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { placeLink } from '../../../shared/url/app-links';

/**
 * From a point of the map to the figure it is counted in (ADR-0120): "Counted in: Pharmacies, Giurgiu" opens the
 * place's page at that row. Part of the point's card; nothing for a point no published count covers.
 */
@Component({
  selector: 'lx-counted-in',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  template: `
    @if (count(); as c) {
      <p>
        <lx-icon name="functions" [size]="16" />
        <span
          i18n="
            In a map point's details card, before the link to the count the point is part of
            (Pharmacies, Giurgiu)@@maps.countedIn.label"
          >Counted in:</span
        >
        <a [routerLink]="c.link.commands" [fragment]="c.link.fragment" data-testid="counted-in">{{
          c.text
        }}</a>
      </p>
    }
  `,
  styles: `
    :host:empty {
      display: none;
    }
    p {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
      margin: 0;
      font-size: var(--lx-fs-sm);
    }
  `,
})
export class CountedInComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly placeNames = inject(PlaceNames);

  readonly overlay = input.required<OverlayInfo>();
  readonly feature = input.required<Pick<OverlayFeature, 'properties'>>();

  protected readonly count = computed(() => {
    const counted = countOfFeature(
      this.content.view(COUNT_LAYERS_VIEW),
      this.overlay(),
      this.feature(),
      (id) => this.catalog.dataset(id)?.periods ?? [],
    );
    const indicator = counted && this.catalog.indicatorOption(counted.ref)?.indicator;
    const place = counted && this.placeNames.known(counted.place);
    return indicator && place
      ? { text: `${indicator.name}, ${place}`, link: placeLink(counted.place, counted.ref) }
      : null;
  });
}
