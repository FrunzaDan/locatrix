import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IndicatorConcept } from '../../../interfaces/catalog';

/**
 * Whom a population counts, in small words right after its value (ADR-0127): "497,221 people registered here",
 * "365,977 people living here". The two differ and stand on one page. Nothing for a figure that is not a population.
 */
@Component({
  selector: 'lx-population-who',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `{{ words() }}`,
  styles: `
    :host {
      font-size: var(--lx-fs-sm);
      color: var(--lx-text-secondary);
      &:empty {
        display: none;
      }
    }
  `,
})
export class PopulationWhoComponent {
  readonly concept = input<IndicatorConcept>();

  protected readonly words = computed(() => {
    switch (this.concept()) {
      case 'population.domicile':
        return $localize`:After a number of people counted by their official address (domicile), e.g. 497,221 people registered here@@placeOverview.population.registered:registered here`;
      case 'population.resident':
        return $localize`:After a number of people who usually live in the place, e.g. 365,977 people living here@@placeOverview.population.living:living here`;
      default:
        return '';
    }
  });
}
