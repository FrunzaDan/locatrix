import { computed, inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ObservationStore } from '../../shared/analytics/observation-store.service';
import {
  bivariateClasses,
  bivariateColors,
  bivariateColorText,
} from '../../shared/analytics/bivariate';
import { ColorScale } from '../../shared/colour/color-scale';
import {
  mergeGaps,
  splitCoverageGaps,
  withCoverageGaps,
} from '../../shared/analytics/coverage-gaps';
import { sameYearsRequest, yearsRequest } from '../../shared/analytics/dataset-outline';
import { flagLookup } from '../../shared/analytics/flags';
import { formatNumber, formatPeriod, formatValue, unitLabel } from '../../core/i18n/format';
import { CHART_INK } from '../../core/theme/palette';
import { valueOf } from '../../core/stores/resource-value';
import { GodsEyeBoundaries } from './gods-eye-boundaries.service';
import { GodsEyeLayerChoice } from './gods-eye-layer-choice.service';
import { GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyeValues } from './gods-eye-values.service';

/**
 * The bivariate map of God's Eye (`compare=`): the second indicator's values at the level filled, both in thirds on a
 * 3 × 3 colour grid, and what the map, its legend and its hover text then show.
 */
@Injectable()
export class GodsEyeBivariate {
  private readonly observations = inject(ObservationStore);
  private readonly levels = inject(GodsEyeLevels);
  private readonly choice = inject(GodsEyeLayerChoice);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly values = inject(GodsEyeValues);

  readonly compareOutline = rxResource({
    params: () => this.choice.compareOption()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });

  /** The layer's period when the second indicator has it, else its latest period at this level. */
  readonly comparePeriod = computed<string | undefined>(() => {
    const outline = valueOf(this.compareOutline);
    const option = this.choice.compareOption();
    const level = this.boundaries.fillLevel();
    if (!outline || !option || !level || outline.datasetId !== option.dataset.id) {
      return undefined;
    }
    const periods = outline.periods(option.indicator.id, level, this.boundaries.fillPlaceIds());
    const wanted = this.values.selectedPeriod();
    return wanted && periods.includes(wanted) ? wanted : periods.at(-1);
  });
  private readonly compareRequest = computed(
    () =>
      yearsRequest(valueOf(this.compareOutline), this.choice.compareOption()?.dataset.id, [
        this.comparePeriod(),
      ]),
    { equal: sameYearsRequest },
  );
  readonly compareIndex = rxResource({
    params: () => this.compareRequest(),
    stream: ({ params }) => this.observations.request(params),
  });
  readonly compareValues = computed<ReadonlyMap<string, number>>(() => {
    const index = valueOf(this.compareIndex);
    const option = this.choice.compareOption();
    const period = this.comparePeriod();
    return index && option && period && index.datasetId === option.dataset.id && index.holds(period)
      ? index.valuesAt(option.indicator.id, period, this.boundaries.fillPlaceIds())
      : new Map();
  });
  /** The second indicator's values split into measurements and coverage gaps (ADR-0027). */
  private readonly compareMeasured = computed(() =>
    splitCoverageGaps(
      this.compareValues(),
      valueOf(this.compareIndex),
      this.choice.compareOption()?.dataset,
      this.choice.compareOption()?.indicator.id,
      this.comparePeriod(),
    ),
  );
  private readonly compareFormat = computed(() => {
    const option = this.choice.compareOption();
    return (v: number) =>
      formatValue(v, option?.indicator.unit ?? '', option?.indicator.decimals ?? 0);
  });

  /** Both indicators in thirds: each place's cell (0–8) and the legend's ranges; null without a second indicator. */
  readonly classes = computed(() => {
    if (
      !this.choice.compareOption() ||
      this.compareValues().size === 0 ||
      this.values.shownValues().size === 0
    ) {
      return null;
    }
    // Thirds of measured values only: a coverage gap on either axis leaves the place unclassified (ADR-0027).
    return bivariateClasses(this.values.measured().measured, this.compareMeasured().measured);
  });
  /** The colour of each cell (0–8), by which of the two indicators have a better side. */
  readonly colors = computed(() =>
    bivariateColors(this.choice.option()?.indicator, this.choice.compareOption()?.indicator),
  );
  /** Set when the second indicator has nothing to show at the level being filled. */
  readonly compareHint = computed<string | null>(() => {
    const option = this.choice.compareOption();
    const level = this.boundaries.fillLevel();
    if (!option || !level || this.compareOutline.isLoading() || this.compareIndex.isLoading()) {
      return null;
    }
    if (this.compareOutline.error() || this.compareIndex.error()) {
      return $localize`:The second indicator of a bivariate map failed to load@@godsEye.compare.failed:${option.indicator.name}:indicator: could not be loaded.`;
    }
    return this.compareValues().size === 0
      ? $localize`:The second indicator of a bivariate map has no values at the level shown (lower-case level name)@@godsEye.compare.noValues:${option.indicator.name}:indicator: has no values by ${this.levels.levelNoun(level)}:level:; the map shows the first indicator only.`
      : null;
  });

  readonly bivariateLabels = computed(() => {
    const x = this.choice.option();
    const y = this.choice.compareOption();
    return {
      x: x ? `${x.indicator.name} (${formatPeriod(this.values.selectedPeriod())})` : '',
      y: y ? `${y.indicator.name} (${formatPeriod(this.comparePeriod())})` : '',
    };
  });
  /** Legend headings carry the unit once; the class bounds are plain numbers. */
  readonly bivariateLegend = computed(() => {
    const x = this.choice.option()?.indicator;
    const y = this.choice.compareOption()?.indicator;
    const labels = this.bivariateLabels();
    const withUnit = (label: string, unit: string | undefined) =>
      unit ? `${label}, ${unitLabel(unit)}` : label;
    return {
      x: withUnit(labels.x, x?.unit),
      y: withUnit(labels.y, y?.unit),
      colorText: bivariateColorText(x, y),
      formatX: (v: number) => formatNumber(v, x?.decimals ?? 0),
      formatY: (v: number) => formatNumber(v, y?.decimals ?? 0),
    };
  });

  /** What the map colours: the layer's values, or bivariate cells (0–8) with a scale that maps them to colours. */
  readonly mapValues = computed<ReadonlyMap<string, number>>(
    () => this.classes()?.cells ?? this.values.shownValues(),
  );
  readonly mapScale = computed<ColorScale>(() => {
    const colors = this.colors();
    return this.classes()
      ? withCoverageGaps(
          {
            classes: [],
            noDataColor: CHART_INK.noData,
            colorFor: (cell) => (cell === undefined ? CHART_INK.noData : colors[cell]),
          },
          mergeGaps(this.values.measured(), this.compareMeasured()),
        )
      : this.values.scale();
  });
  readonly describePlace = computed<((id: string) => string[]) | null>(() => {
    if (!this.classes()) {
      return null;
    }
    const x = this.values.shownValues();
    const y = this.compareValues();
    const labels = this.bivariateLabels();
    const fx = this.values.formatFn();
    const fy = this.compareFormat();
    const flagX = this.values.flagOf();
    const flagY = flagLookup(
      valueOf(this.compareIndex),
      this.choice.compareOption(),
      this.comparePeriod(),
    );
    // The value with the source's flag in words, as in the single-indicator tooltip.
    const text = (v: number | undefined, f: (n: number) => string, flag: string | null) =>
      v === undefined
        ? $localize`:Hover text of a place without a value on a bivariate map@@godsEye.map.noData:No data`
        : flag
          ? `${f(v)} (${flag})`
          : f(v);
    return (id: string) => [
      `${labels.x}: ${text(x.get(id), fx, flagX(id))}`,
      `${labels.y}: ${text(y.get(id), fy, flagY(id))}`,
    ];
  });
}
