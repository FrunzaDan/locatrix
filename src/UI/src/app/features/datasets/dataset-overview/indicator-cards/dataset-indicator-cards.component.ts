import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { withKindLabel } from '../../../../core/data/indicator-kind';
import { formatPeriod, formatValue, unitLabel } from '../../../../core/i18n/format';
import { DatasetInfo, IndicatorDefinition } from '../../../../interfaces/catalog';
import { SparklineComponent } from '../../../../shared/charts/sparkline/sparkline.component';
import { isCategorical } from '../../../../shared/indicators/indicator-traits';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import {
  AppLink,
  compareLink,
  exploreLink,
  godsEyeLink,
  indicatorAnchor,
} from '../../../../shared/url/app-links';
import { INDICATORS_TAB } from '../../dataset-detail/dataset-tabs';
import { SeriesPoint } from '../dataset-overview';

const SPARK_WIDTH = 120;
const SPARK_HEIGHT = 32;

/** One card as drawn. */
interface IndicatorCard {
  readonly indicator: IndicatorDefinition;
  readonly name: string;
  readonly unit: string;
  /** The series drawn (two values or more), with its flag codes; null: no sparkline. */
  readonly spark: readonly SeriesPoint[] | null;
  /** "2015: 1,200 → 2024: 1,450" from the published series; null without one. */
  readonly summary: string | null;
  readonly explore: AppLink;
  readonly godsEye: AppLink;
  readonly compare: AppLink;
  readonly mappable: boolean;
}

/**
 * "Indicators" on the dataset Overview (UX wave 3): a card per indicator with its unit, a sparkline of the country's
 * published series (`series`, from the country's place file or the dataset when it is one file; none for a
 * categorical indicator) with its first and latest value in words, links to its row in the Indicators tab, Explore,
 * God's Eye and Analytics compare, and a button that shows it on the Overview's map. The sparkline is `lx-sparkline`:
 * it breaks at a series break, leaves a gap for a missing period and hollows a flagged value (ADR-0080 idea 3).
 */
@Component({
  selector: 'lx-dataset-indicator-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink, SparklineComponent],
  templateUrl: './dataset-indicator-cards.component.html',
  styleUrl: './dataset-indicator-cards.component.scss',
})
export class DatasetIndicatorCardsComponent {
  readonly dataset = input.required<DatasetInfo>();
  /** The country's series per indicator id; an indicator without one gets no sparkline. */
  readonly series = input<ReadonlyMap<string, readonly SeriesPoint[]>>(new Map());
  /** The indicator on the map now. */
  readonly mapped = input<string | null>(null);
  /** The indicators the map can show (values at a level with boundaries). */
  readonly mappable = input<ReadonlySet<string>>(new Set());
  /** "Show on the map" was pressed for an indicator id. */
  readonly mapIt = output<string>();

  protected readonly width = SPARK_WIDTH;
  protected readonly height = SPARK_HEIGHT;

  protected readonly cards = computed<IndicatorCard[]>(() => {
    const d = this.dataset();
    const series = this.series();
    return d.indicators.map((indicator) => {
      const ref = { datasetId: d.id, indicatorId: indicator.id };
      const points = isCategorical(indicator) ? [] : (series.get(indicator.id) ?? []);
      return {
        indicator,
        name: withKindLabel(indicator.name, indicator),
        unit: unitLabel(indicator.unit),
        spark: points.length > 1 ? points : null,
        summary: points.length ? this.summary(points, indicator) : null,
        explore: exploreLink(ref),
        godsEye: godsEyeLink(ref),
        compare: compareLink(ref),
        mappable: this.mappable().has(indicator.id),
      };
    });
  });

  protected readonly tabQuery = { tab: INDICATORS_TAB };
  protected anchor(id: string): string {
    return indicatorAnchor(id);
  }

  private summary(points: readonly SeriesPoint[], indicator: IndicatorDefinition): string {
    const say = (p: SeriesPoint) =>
      `${formatPeriod(p.period)}: ${formatValue(p.value, indicator.unit, indicator.decimals)}`;
    const first = points[0];
    const last = points[points.length - 1];
    return points.length === 1 ? say(last) : `${say(first)} → ${say(last)}`;
  }
}
