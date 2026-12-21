import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatValue } from '../../../../core/i18n/format';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import { RowView } from '../../place-dataset.component';
import { NeighbourBar } from '../place-overview';
import { PlacePreviewDirective } from '../../../../shared/place-preview/place-preview.directive';
import { MorphLinkDirective } from '../../../../shared/ui/view-transition/view-transition.directives';

/**
 * "Next to its neighbours" on the Overview (2026-12-09): the place and its neighbours on the value the map shows, as
 * published for the map's period, largest first; the bars in the map's colours, the place in bold, each neighbour linking to its page.
 */
@Component({
  selector: 'lx-place-neighbour-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    MorphLinkDirective,
    PlacePreviewDirective,
    RouterLink,
    SourceChipComponent,
  ],
  templateUrl: './place-neighbour-bars.component.html',
  styleUrl: './place-neighbour-bars.component.scss',
})
export class PlaceNeighbourBarsComponent {
  readonly bars = input.required<readonly NeighbourBar[]>();
  /** The place's row of the value shown: its indicator, unit and sources. */
  readonly view = input.required<RowView>();
  readonly period = input('');
  /** A value's colour on the map, in the theme on screen. */
  readonly color = input.required<(value: number) => string>();

  private readonly catalog = inject(CatalogStore);
  protected readonly sources = computed(() =>
    this.catalog.sources(this.view().row.dataset.sourceIds),
  );

  /** "in 2023": the period the bars show, which follows the map's period control. */
  protected readonly inPeriod = computed(() => {
    const period = this.period();
    return $localize`:Beside the heading of a place's neighbours chart; period is the one the map and the bars show, e.g. 2023@@overviewTime.neighbours.inPeriod:in ${period}:period:`;
  });

  protected format(value: number): string {
    const indicator = this.view().row.indicator;
    return formatValue(value, indicator.unit, indicator.decimals);
  }
}
