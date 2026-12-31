import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/ui/icon/icon.component';

/** A dataset published at the place's level without a value for the place; linked when the catalog lists it. */
export interface MissingDataset {
  readonly id: string;
  readonly title: string;
  readonly listed: boolean;
}

/** "Data gaps" on the Data tab of a place's page: the datasets of the level that have no value for the place. */
@Component({
  selector: 'lx-place-gaps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  template: `
    <section class="lx-card" aria-labelledby="place-gaps">
      <h2 id="place-gaps">
        <lx-icon class="lx-head-icon" name="area_chart" /><ng-container
          i18n="Heading of the datasets without a value for a place@@placePage.page.gaps"
        >
          Data gaps
        </ng-container>
      </h2>
      @if (missing().length > 0) {
        <p
          i18n="
            Before the list of datasets published at the level without a value for the
            place@@placePage.page.gapsIntro"
        >
          These datasets are published for this level but have no value for this place:
        </p>
        <ul class="gaps">
          @for (m of missing(); track m.id) {
            <li>
              @if (m.listed) {
                <a [routerLink]="['/datasets', m.id]">{{ m.title }}</a>
              } @else {
                {{ m.title }}
              }
            </li>
          }
        </ul>
      } @else {
        <p
          class="lx-muted"
          i18n="Every dataset of the level has a value for the place@@placePage.page.noGaps"
        >
          Every dataset published for this level has a value for this place.
        </p>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .gaps {
      margin: 0;
      padding-left: 20px;
      /* 24 px from link to link: the least a touch target may have. */
      line-height: 1.75;
    }
  `,
})
export class PlaceGapsComponent {
  readonly missing = input.required<readonly MissingDataset[]>();
}
