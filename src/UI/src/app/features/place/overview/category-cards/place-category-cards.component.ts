import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatNumber } from '../../../../core/i18n/format';
import { pluralCategory } from '../../../../core/i18n/locale';
import { POPULATION_CONCEPTS } from '../../../../shared/indicators/indicator-concepts';
import { SparklineComponent } from '../../../../shared/charts/sparkline/sparkline.component';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { ValueFlagComponent } from '../../../../shared/ui/value-flag/value-flag.component';
import { MorphLinkDirective } from '../../../../shared/ui/view-transition/view-transition.directives';
import { RowView } from '../../place-dataset.component';
import { tabQuery } from '../../place-tabs';
import { CategoryHighlight } from '../place-overview';
import { PopulationWhoComponent } from '../population-who.component';

/**
 * The Overview's card per category (split out of the Overview to keep its styles within the budget): the category's
 * key values, each linked to its indicator, Explore and (with a map) a "Map it" button, and a link to its tab.
 */
@Component({
  selector: 'lx-place-category-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    MorphLinkDirective,
    RouterLink,
    SparklineComponent,
    PopulationWhoComponent,
    ValueFlagComponent,
  ],
  templateUrl: './place-category-cards.component.html',
  styleUrl: './place-category-cards.component.scss',
})
export class PlaceCategoryCardsComponent {
  readonly highlights = input.required<readonly CategoryHighlight[]>();
  /** The map draws the place's level: the "Map it" buttons show. */
  readonly hasMap = input(false);
  /** `dataset/indicator` of the value the map is coloured by, or null. */
  readonly mapKey = input<string | null>(null);
  /** A "Map it" button was pressed: colour the map with this value. */
  readonly mapIt = output<RowView>();

  protected readonly tabQuery = tabQuery;

  protected showOnMap(view: RowView): void {
    this.mapIt.emit(view);
  }

  /** The card shows people registered here and people living here: two numbers that need a word on why they differ. */
  protected hasBothPopulations(h: CategoryHighlight): boolean {
    return POPULATION_CONCEPTS.every((c) => h.metrics.some((m) => m.row.indicator.concept === c));
  }

  protected countValues(n: number): string {
    const count = formatNumber(n);
    switch (pluralCategory(n)) {
      case 'one':
        return $localize`:Link to a category's tab on a place's overview, with how many values it has; exactly one@@placeOverview.card.valuesOne:See the ${count}:count: value`;
      case 'few':
        return $localize`:Link to a category's tab on a place's overview, with how many values it has; a few (Romanian 2–19)@@placeOverview.card.valuesFew:See all ${count}:count: values`;
      default:
        return $localize`:Link to a category's tab on a place's overview, with how many values it has; many@@placeOverview.card.valuesOther:See all ${count}:count: values`;
    }
  }
}
