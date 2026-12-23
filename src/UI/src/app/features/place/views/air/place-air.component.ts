import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ContentStore } from '../../../../core/stores/content-store.service';
import { GeoEntity } from '../../../../interfaces/geography';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { ViewStateComponent } from '../../../../shared/ui/view-state/view-state.component';
import { PLACE_VIEW_ICONS, placeViewTitle } from '../place-views';
import { AirStationsComponent } from './air-stations.component';
import { airSettings } from './nearest-air';

/**
 * "The air at the nearest station" (view `air`, ADR-0108): measured yearly means, never an estimate for the place. The
 * stations' file loads only when this card comes on screen.
 */
@Component({
  selector: 'lx-place-air',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AirStationsComponent, IconComponent, ViewStateComponent],
  template: `
    @if (settings(); as s) {
      <section class="lx-card" aria-labelledby="place-air" data-testid="place-air">
        <h2 id="place-air"><lx-icon class="lx-head-icon" [name]="icon" />{{ title }}</h2>
        <p
          class="intro"
          i18n="
            First line of the view about the air at the nearest measuring station, on a place's
            page@@placeAir.card.intro"
        >
          What the official stations closest to here measured, year by year, beside the EU limits.
        </p>
        @defer (on viewport) {
          <lx-air-stations [place]="place()" [settings]="s" />
        } @placeholder {
          <div>
            <lx-view-state
              kind="loading"
              skeleton="table"
              message="Loading the stations…"
              i18n-message="Shown while the air stations' file loads@@placeAir.card.loading"
            />
          </div>
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
      &:empty {
        display: none;
      }
    }
    h2 {
      margin: 0 0 8px;
    }
    .intro {
      margin: 0 0 8px;
    }
  `,
})
export class PlaceAirComponent {
  readonly place = input.required<GeoEntity>();

  private readonly content = inject(ContentStore);
  protected readonly settings = computed(() => airSettings(this.content.view('air')));
  protected readonly title = placeViewTitle('air');
  protected readonly icon = PLACE_VIEW_ICONS['air'];
}
