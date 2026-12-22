import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import { MapLegendComponent } from '../../../shared/map/map-legend/map-legend.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ExploreSelection } from '../explore-selection.service';
import { ExploreValues } from '../explore-values.service';
import { ExploreWords } from '../explore-words.service';
import { ExploreSwipe } from './explore-swipe.service';
import { SwipeChoice } from './swipe-state';
import { rankDirection } from '../../../shared/indicators/indicator-traits';

/**
 * Under the swipe map (ADR-0080): what the left side compares (two periods or two indicators), its period or
 * indicator, "Stop comparing", and the legends: one for two periods (one colour scale over both), one per side for two
 * indicators, each named by its side.
 */
@Component({
  selector: 'lx-explore-swipe-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [
    MatButton,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatSelectModule,
    IndicatorSelectComponent,
    MapLegendComponent,
    IconComponent,
  ],
  templateUrl: './swipe-bar.component.html',
  styleUrl: './swipe-bar.component.scss',
})
export class SwipeBarComponent {
  protected readonly swipe = inject(ExploreSwipe);
  protected readonly selection = inject(ExploreSelection);
  protected readonly values = inject(ExploreValues);
  protected readonly words = inject(ExploreWords);
  /** "Stop comparing" was pressed: this bar and its focused button go, so the page says where focus goes next. */
  readonly stopped = output<void>();
  /** What the map's ranks follow: none for a total (ADR-0097). */
  protected readonly ranksBy = computed(() => rankDirection(this.values.scaleIndicator()));

  protected setMode(kind: SwipeChoice['kind']): void {
    this.swipe.setMode(kind);
  }

  protected stop(): void {
    this.swipe.stop();
    this.stopped.emit();
  }
}
