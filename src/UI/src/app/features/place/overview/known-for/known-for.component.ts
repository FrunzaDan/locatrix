import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { indicatorIcon } from '../../../../shared/indicators/topic-icons';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { numberAndUnit } from '../../../../shared/ui/kpi-card/number-and-unit';
import { ScrollHintDirective } from '../../../../shared/ui/scroll-hint/scroll-hint.directive';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import type { SectionView, StandOutView } from '../../place-page.views';
import { knownFor } from './known-for';

/** The first facts of a place's Overview (`known-for.ts` picks them): the figure, where it stands, its source. */
@Component({
  selector: 'lx-place-known-for',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink, ScrollHintDirective, SourceChipComponent],
  templateUrl: './known-for.component.html',
  styleUrl: './known-for.component.scss',
})
export class PlaceKnownForComponent {
  readonly standOuts = input.required<readonly StandOutView[]>();
  readonly sections = input.required<readonly SectionView[]>();

  private readonly catalog = inject(CatalogStore);

  protected readonly facts = computed(() =>
    knownFor(this.standOuts(), this.sections(), new Date().getFullYear()).map(({ view }) => {
      const { dataset, indicator } = view.row;
      return {
        view,
        dataset,
        indicator,
        icon: indicatorIcon(indicator.id, dataset.category, dataset.id),
        value: numberAndUnit(view.value),
        sources: this.catalog.sources(dataset.sourceIds),
      };
    }),
  );
}
