import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ContentStore } from '../../../../core/stores/content-store.service';
import { GeoEntity } from '../../../../interfaces/geography';
import { PlaceArtifact } from '../../../../interfaces/place';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { ViewStateComponent } from '../../../../shared/ui/view-state/view-state.component';
import { PLACE_VIEW_ICONS, placeViewTitle } from '../place-views';
import { trainSettings } from './train-to-work';
import { TrainTimesComponent } from './train-times.component';

/**
 * "By train to work" (view `train-to-work`, ADR-0104): the direct trains from the place to places with many jobs,
 * and back. The timetable (about 0.3 MB) loads only when this card comes on screen.
 */
@Component({
  selector: 'lx-place-train',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, TrainTimesComponent, ViewStateComponent],
  template: `
    @if (settings(); as s) {
      <section class="lx-card" aria-labelledby="place-train" data-testid="place-train">
        <h2 id="place-train"><lx-icon class="lx-head-icon" [name]="icon" />{{ title }}</h2>
        <p
          class="intro"
          i18n="
            First line of the view about direct trains to places with more jobs, on a place's
            page@@placeTrain.card.intro"
        >
          Direct trains from here to localities with many jobs for their size, or clearly more for
          their size than here, and the trains back.
        </p>
        @defer (on viewport) {
          <lx-train-times [place]="place()" [settings]="s" />
        } @placeholder {
          <div>
            <lx-view-state
              kind="loading"
              skeleton="table"
              message="Loading the timetable…"
              i18n-message="Shown while the timetable file loads@@timetable.panel.loading"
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
export class PlaceTrainComponent {
  readonly place = input.required<GeoEntity>();
  readonly file = input.required<PlaceArtifact>();

  private readonly content = inject(ContentStore);
  protected readonly settings = computed(() => trainSettings(this.content.view('train-to-work')));
  protected readonly title = placeViewTitle('train-to-work');
  protected readonly icon = PLACE_VIEW_ICONS['train-to-work'];
}
