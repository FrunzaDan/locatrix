import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatValue } from '../../../../core/i18n/format';
import { listInWords } from '../../../../core/i18n/text';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { ValueFlag } from '../../../../shared/analytics/flags';
import { IndicatorGroup } from '../../../../shared/indicators/indicator-groups';
import { IndicatorSelectComponent } from '../../../../shared/indicators/indicator-select/indicator-select.component';
import { ValueFlagComponent } from '../../../../shared/ui/value-flag/value-flag.component';
import { ViewStateComponent } from '../../../../shared/ui/view-state/view-state.component';
import { figureKey } from '../place-figure';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import { RowView } from '../../place-dataset.component';
import { NeighbourBar } from '../place-overview';
import { PlacePreviewDirective } from '../../../../shared/place-preview/place-preview.directive';
import { MorphLinkDirective } from '../../../../shared/ui/view-transition/view-transition.directives';
import { AppLink, compareLink, placeLink } from '../../../../shared/url/app-links';
import { PointsAtDirective } from '../../../../shared/pointed-place/points-at.directive';

/**
 * "Next to its neighbours" on the Overview: the place and its neighbours on the figure the reader picks here (ADR-0121),
 * which the map shows too: as published for the map's period, largest first, in the map's colours, the place in bold. Each
 * neighbour links to its page at the figure and to the two places' figure over time. Neighbours without a value are named.
 */
@Component({
  selector: 'lx-place-neighbour-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PointsAtDirective,
    IconComponent,
    IndicatorSelectComponent,
    MorphLinkDirective,
    PlacePreviewDirective,
    RouterLink,
    SourceChipComponent,
    ValueFlagComponent,
    ViewStateComponent,
  ],
  templateUrl: './place-neighbour-bars.component.html',
  styleUrl: './place-neighbour-bars.component.scss',
})
export class PlaceNeighbourBarsComponent {
  readonly bars = input.required<readonly NeighbourBar[]>();
  /** The place's row of the value shown: its indicator, unit and sources. */
  readonly view = input.required<RowView>();
  readonly placeId = input.required<string>();
  readonly period = input('');
  /** The figures of the place to pick from. */
  readonly figures = input.required<readonly IndicatorGroup[]>();
  /** The name of a figure the address asks for that the place has no value for; null for none. */
  readonly notHere = input<string | null>(null);
  /** The neighbours without a value. */
  readonly without = input<readonly { readonly name: string }[]>([]);
  readonly loading = input(false);
  readonly flagOf = input<(id: string) => ValueFlag | null>();
  readonly figurePicked = output<string>();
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

  protected readonly figure = computed(() => figureKey(this.view()));
  protected readonly pickerLabel = $localize`:Label of the field in a place's neighbours card that picks the figure compared@@placeOverview.neighbours.figure:Figure to compare`;
  /** "No value for Albota, Bascov."; empty when every neighbour has one. */
  protected readonly withoutText = computed(() => {
    const names = listInWords(this.without().map((n) => n.name));
    return names
      ? $localize`:Under a place's neighbours chart, the neighbours the source gives no value for; NAMES is a list of places@@placeOverview.neighbours.without:No value for ${names}:names:.`
      : '';
  });
  protected readonly notHereText = computed(() => {
    const figure = this.notHere();
    return figure
      ? $localize`:In a place's neighbours card when a link asked for a figure the place has no value for; FIGURE its name@@placeOverview.neighbours.notHere:“${figure}:figure:” has no value for this place, so another figure is shown.`
      : '';
  });
  /** A value below zero has no length to draw: said once under the bars. */
  protected readonly belowZero = computed(() => this.bars().some((b) => b.value < 0));

  protected format(value: number): string {
    const indicator = this.view().row.indicator;
    return formatValue(value, indicator.unit, indicator.decimals);
  }

  /** A neighbour's page, at the value drawn. */
  protected link(id: string): AppLink {
    const { dataset, indicator } = this.view().row;
    return placeLink(id, { datasetId: dataset.id, indicatorId: indicator.id });
  }

  /** The figure of the two places over time. */
  protected compare(id: string): AppLink {
    const { dataset, indicator } = this.view().row;
    return compareLink({ datasetId: dataset.id, indicatorId: indicator.id }, [this.placeId(), id]);
  }

  protected compareLabel(name: string): string {
    const figure = this.view().row.indicator.name;
    return $localize`:Accessible name of the link that compares one figure of a place with a neighbour's over time; FIGURE e.g. Population, NAME the neighbour@@placeOverview.neighbours.compareLabel:${figure}:figure: over time, with ${name}:name:`;
  }
}
