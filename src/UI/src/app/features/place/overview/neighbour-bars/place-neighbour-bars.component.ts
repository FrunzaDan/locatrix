import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatValue } from '../../../../core/i18n/format';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import { RowView } from '../../place-dataset.component';
import { NeighbourBar } from '../place-overview';

/**
 * "Next to its neighbours" on the Overview (2026-12-09): the place and its neighbours on the value the map shows, as
 * published for the map's period, largest first; the place in the brand colours, each neighbour linking to its page.
 */
@Component({
  selector: 'lx-place-neighbour-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, SourceChipComponent],
  templateUrl: './place-neighbour-bars.component.html',
  styleUrl: './place-neighbour-bars.component.scss',
})
export class PlaceNeighbourBarsComponent {
  readonly bars = input.required<readonly NeighbourBar[]>();
  /** The place's row of the value shown: its indicator, unit and sources. */
  readonly view = input.required<RowView>();
  readonly period = input('');

  private readonly catalog = inject(CatalogStore);
  protected readonly sources = computed(() =>
    this.catalog.sources(this.view().row.dataset.sourceIds),
  );

  protected format(value: number): string {
    const indicator = this.view().row.indicator;
    return formatValue(value, indicator.unit, indicator.decimals);
  }
}
