import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ContentStore } from '../../../core/stores/content-store.service';
import { PlaceArtifact } from '../../../interfaces/place';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { tabQuery } from '../place-tabs';
import { hasPlaceView } from './place-views';
import { PlaceViewsService } from './place-views.service';

/** On the Overview: a link to each written view of the place, on the tab that holds it (ADR-0104). */
@Component({
  selector: 'lx-place-view-links',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  template: `
    @if (links().length > 0 || claims()) {
      <nav class="lx-card no-print" [attr.aria-label]="label" data-testid="place-view-links">
        <h2>{{ label }}</h2>
        <ul>
          @for (v of links(); track v.id) {
            <li>
              <a
                [routerLink]="[]"
                [queryParams]="{ tab: query(v.tab) }"
                queryParamsHandling="merge"
                [fragment]="v.anchor"
                ><lx-icon [name]="v.icon" [size]="18" />{{ v.title }}</a
              >
            </li>
          }
          @if (claims(); as id) {
            <li>
              <a routerLink="/claims" [queryParams]="{ place: id }"
                ><lx-icon name="fact_check" [size]="18" />{{ checkClaim }}</a
              >
            </li>
          }
        </ul>
      </nav>
    }
  `,
  styleUrl: './place-view-links.component.scss',
})
export class PlaceViewLinksComponent {
  readonly file = input.required<PlaceArtifact | null>();
  private readonly views = inject(PlaceViewsService);
  private readonly content = inject(ContentStore);
  protected readonly links = computed(() => this.views.of(this.file()));
  /** The place's id when what is said about it can be checked: a page of its own (`claims/`). */
  protected readonly claims = computed(() => {
    const file = this.file();
    return file && hasPlaceView(this.content.view('claims'), file) ? file.id : null;
  });
  protected readonly checkClaim = $localize`:Link from a place's Overview to the page that sets what people say about it beside the figures@@placeClaims.link:Check a claim`;
  protected readonly query = tabQuery;
  protected readonly label = $localize`:Heading of the links from a place's Overview to its written views (where the budget goes, your generation)@@placeViews.links.heading:Told in plain words`;
}
