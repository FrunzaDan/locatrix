import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { defaultPeriod, withKindLabel } from '../../../core/data/indicator-kind';
import { formatPeriod, formatValue } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { BoundaryFeature, GeoLevel } from '../../../interfaces/geography';
import { splitCoverageGaps, withCoverageGaps } from '../../../shared/analytics/coverage-gaps';
import { sameYearsRequest, yearsRequest } from '../../../shared/analytics/dataset-outline';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { publishedValues } from '../../../shared/analytics/value-view';
import { indicatorScale, quantileScale } from '../../../shared/colour/color-scale';
import { traitFormat } from '../../../shared/indicators/indicator-traits';
import { indicatorIcon } from '../../../shared/indicators/topic-icons';
import { SmallMapComponent } from '../../../shared/map/small-multiples/small-map.component';
import { AppLink, datasetLink, exploreLink, placeLink } from '../../../shared/url/app-links';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { GeoEntity } from '../../../interfaces/geography';
import { InsideValue } from './inside-maps';
import { InsideMapLegendComponent } from './inside-map-legend.component';

/**
 * One of the Around tab's small maps (UX wave 4, ADR-0079): a key value of the place at its children's level, the
 * latest period the level has a value in (a modelled one is never picked), coloured on the scale Explore uses (against
 * the country's value or the average; red only for worse where the catalog gives a direction), so a colour means the
 * same as in Explore. Drawn by `lx-small-map` from the children's boundaries; a click opens that place. Title to
 * Explore at this indicator, level and period with the place picked; the place's own value as the reference line;
 * the dataset's page; the sources' chip.
 */
@Component({
  selector: 'lx-place-inside-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    InsideMapLegendComponent,
    RouterLink,
    SmallMapComponent,
    SourceChipComponent,
    ViewStateComponent,
  ],
  templateUrl: './inside-map-card.component.html',
  styleUrl: './inside-map-card.component.scss',
})
export class InsideMapCardComponent {
  readonly value = input.required<InsideValue>();
  /** The place whose inside is drawn (the reference line names it; Explore opens with it picked). */
  readonly place = input.required<GeoEntity>();
  readonly level = input.required<GeoLevel>();
  /** The boundary features of the place's children at the level, shared by every map of the tab. */
  readonly features = input.required<readonly BoundaryFeature[]>();

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);

  private readonly placeIds = computed(
    () => new Set(this.features().map((f) => f.properties?.id ?? f.id)),
  );
  private readonly outline = rxResource({
    params: () => this.value().dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  /** The indicator's periods at the level, latest first. */
  private readonly periods = computed(() => {
    const outline = valueOf(this.outline);
    const { dataset, indicator } = this.value();
    return outline && outline.datasetId === dataset.id
      ? outline.periods(indicator.id, this.level(), this.placeIds()).slice().reverse()
      : [];
  });
  protected readonly period = computed(() =>
    defaultPeriod(this.periods(), this.value().indicator, this.periods()[0]),
  );
  private readonly request = computed(
    () => yearsRequest(valueOf(this.outline), this.value().dataset.id, [this.period()]),
    { equal: sameYearsRequest },
  );
  private readonly index = rxResource({
    params: () => this.request(),
    stream: ({ params }) => this.observations.request(params),
  });
  private readonly viewed = computed(() => {
    const { dataset, indicator } = this.value();
    const level = this.level();
    const period = this.period();
    const index = valueOf(this.index);
    if (!period || !index || index.datasetId !== dataset.id) {
      return null;
    }
    const subject = { dataset, indicator, level, period };
    return publishedValues({
      ...subject,
      countryCode: this.geography.countryCode,
      placeIds: this.placeIds(),
      index,
      extra: new Map(),
      context: { subject, periods: this.periods(), datasets: this.catalog.datasets() },
    });
  });
  protected readonly values = computed<ReadonlyMap<string, number>>(
    () => this.viewed()?.values() ?? new Map(),
  );
  protected readonly scale = computed(() => {
    const viewed = this.viewed();
    const { dataset, indicator } = this.value();
    if (!viewed) {
      return quantileScale([]);
    }
    const measured = splitCoverageGaps(
      this.values(),
      valueOf(this.index),
      dataset,
      indicator.id,
      this.period(),
    );
    return withCoverageGaps(
      indicatorScale(
        [...measured.measured.values()],
        {
          direction: indicator.direction,
          aggregation: indicator.aggregation,
          sensitivity: indicator.sensitivity,
          categories: indicator.categories,
          moneyBasis: indicator.moneyBasis,
          ...(indicator.reference ? { reference: indicator.reference } : {}),
        },
        { value: viewed.countryValue, label: this.geography.country()?.name ?? '' },
        this.period(),
      ),
      measured,
    );
  });
  protected readonly format = computed(() => {
    const indicator = this.value().indicator;
    return traitFormat(indicator, (v: number) =>
      formatValue(v, indicator.unit, indicator.decimals),
    );
  });
  protected readonly icon = computed(() =>
    indicatorIcon(
      this.value().indicator.id,
      this.value().dataset.category,
      this.value().dataset.id,
    ),
  );
  protected readonly name = computed(() =>
    withKindLabel(this.value().indicator.name, this.value().indicator),
  );
  protected readonly periodText = computed(() => formatPeriod(this.period()));
  protected readonly explore = computed(() =>
    exploreLink(
      { datasetId: this.value().dataset.id, indicatorId: this.value().indicator.id },
      { level: this.level(), period: this.period(), place: this.place().id },
    ),
  );
  protected readonly datasetPage = computed(() =>
    datasetLink(this.value().dataset.id, this.value().indicator.id),
  );
  protected readonly sources = computed(() => this.catalog.sources(this.value().dataset.sourceIds));
  protected readonly placeLink = (id: string): AppLink =>
    placeLink(id, {
      datasetId: this.value().dataset.id,
      indicatorId: this.value().indicator.id,
    });
  protected readonly mapLabel = computed(() => {
    const places = this.catalog.levelPlural(this.level());
    const indicator = this.name();
    const period = this.periodText();
    return $localize`:Accessible name of the list of places of a small map on a place's page; places is the level's plural, indicator the value shown, period its period@@placeInside.card.label:${places}:places: by ${indicator}:indicator: (${period}:period:)`;
  });

  /** The place's own latest value (as its page shows it), the reference line under the map; null without one. */
  protected readonly own = computed(() => {
    const own = this.value().own;
    return own.latest ? { value: own.value, period: formatPeriod(own.period) } : null;
  });

  protected readonly loading = computed(
    () =>
      this.outline.isLoading() ||
      this.index.isLoading() ||
      (!this.failed() && !this.viewed() && this.periods().length > 0),
  );
  protected readonly failed = computed(() => !!this.outline.error() || !!this.index.error());
  /** Loaded, but no period of the indicator has a value at this level. */
  protected readonly empty = computed(
    () => !this.loading() && !this.failed() && this.values().size === 0,
  );
}
