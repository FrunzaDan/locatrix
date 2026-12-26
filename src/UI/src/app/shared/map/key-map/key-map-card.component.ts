import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { defaultPeriod, withKindLabel } from '../../../core/data/indicator-kind';
import { formatPeriod, formatValue } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { DatasetInfo, IndicatorDefinition } from '../../../interfaces/catalog';
import { BoundaryFeature, GeoLevel } from '../../../interfaces/geography';
import { splitCoverageGaps, withCoverageGaps } from '../../analytics/coverage-gaps';
import { sameYearsRequest, yearsRequest } from '../../analytics/dataset-outline';
import { ObservationStore } from '../../analytics/observation-store.service';
import { publishedValues } from '../../analytics/value-view';
import { indicatorScale, quantileScale } from '../../colour/color-scale';
import { compactLegend } from '../../colour/compact-legend';
import { traitFormat } from '../../indicators/indicator-traits';
import { indicatorIcon } from '../../indicators/topic-icons';
import { SmallMapComponent } from '../small-multiples/small-map.component';
import { AppLink, datasetLink, exploreLink, placeLink } from '../../url/app-links';
import { IconComponent } from '../../ui/icon/icon.component';
import { SourceChipComponent } from '../../ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../ui/view-state/view-state.component';

/** One key value drawn as a small map: a dataset's indicator. */
export interface KeyValue {
  readonly dataset: DatasetInfo;
  readonly indicator: IndicatorDefinition;
}

/**
 * A small map of one key value (a category's page, the dashboard; ADR-0079) at the page's map level, its latest period (a
 * modelled one is never picked), coloured on the scale Explore uses (against the country's value or the average; red
 * only for worse where the catalog gives a direction). Drawn by `lx-small-map` from the level's GeoJSON; a click on a
 * place opens its page. Title to Explore at this indicator, level and period; dataset to its page; the sources' chip.
 */
@Component({
  selector: 'lx-key-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink, SmallMapComponent, SourceChipComponent, ViewStateComponent],
  templateUrl: './key-map-card.component.html',
  styleUrl: './key-map-card.component.scss',
})
export class KeyMapCardComponent {
  readonly value = input.required<KeyValue>();
  readonly level = input.required<GeoLevel>();
  /** The level's boundary features, shared by every map of the page. */
  readonly features = input.required<readonly BoundaryFeature[]>();

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly theme = inject(COLOR_THEME);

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
  protected readonly legend = computed(() =>
    this.values().size > 0 ? compactLegend(this.scale(), this.format()) : null,
  );
  protected ink(color: string): string {
    return themedColor(color, this.theme());
  }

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
      { level: this.level(), period: this.period() },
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
    return $localize`:Accessible name of the list of places of a small map on a category's page; places is the level's plural, indicator the value shown, period its period@@categoryPage.keyMap.label:${places}:places: by ${indicator}:indicator: (${period}:period:)`;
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
