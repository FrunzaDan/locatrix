import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { GeoEntity } from '../../../interfaces/geography';
import { PlaceArtifact } from '../../../interfaces/place';
import { PlaceAirComponent } from './air/place-air.component';
import { PlaceBudgetComponent } from './budget/place-budget.component';
import { PlaceChildhoodComponent } from './childhood/place-childhood.component';
import { PlaceGenerationsComponent } from './generations/place-generations.component';
import { PlaceTrainComponent } from './train/place-train.component';
import { PlaceViewsService } from './place-views.service';

/** The written views at the top of a place's category tab (ADR-0104); nothing where the tab has none. */
@Component({
  selector: 'lx-place-views',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PlaceAirComponent,
    PlaceBudgetComponent,
    PlaceChildhoodComponent,
    PlaceGenerationsComponent,
    PlaceTrainComponent,
  ],
  template: `
    @for (v of shown(); track v.id) {
      @defer (on immediate) {
        @switch (v.id) {
          @case ('budget') {
            <lx-place-budget [place]="place()" [file]="file()" />
          }
          @case ('generations') {
            <lx-place-generations [place]="place()" [file]="file()" />
          }
          @case ('childhood') {
            <lx-place-childhood [place]="place()" [file]="file()" />
          }
          @case ('air') {
            <lx-place-air [place]="place()" />
          }
          @case ('train-to-work') {
            <lx-place-train [place]="place()" [file]="file()" />
          }
        }
      }
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class PlaceViewsComponent {
  readonly place = input.required<GeoEntity>();
  readonly file = input.required<PlaceArtifact>();
  /** The tab's category. */
  readonly tab = input.required<string>();

  private readonly views = inject(PlaceViewsService);
  protected readonly shown = computed(() =>
    this.views.of(this.file()).filter((v) => v.tab === this.tab()),
  );
}
