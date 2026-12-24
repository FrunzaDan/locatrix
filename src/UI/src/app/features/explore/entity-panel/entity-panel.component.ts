import { IconName } from '../../../core/config/icons.constants';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import {
  LineChartComponent,
  LineSeries,
} from '../../../shared/charts/line-chart/line-chart.component';
import { formatPeriod, formatRank, formatValue } from '../../../core/i18n/format';
import { ColorScale, Verdict } from '../../../shared/colour/color-scale';
import {
  IndicatorDirection,
  IndicatorRef,
  SourceInfo,
  TemporalResolution,
} from '../../../interfaces/catalog';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { MatButton } from '@angular/material/button';
import { otherPeriodWithValue } from './other-period';
import { AnalyticsLinksComponent } from '../../../shared/ui/analytics-links/analytics-links.component';
import { OpenInComponent } from '../../../shared/ui/open-in/open-in.component';
import { DistributionStripComponent } from '../../../shared/charts/distribution-strip/distribution-strip.component';
import { ValueFlag } from '../../../shared/analytics/flags';
import { ValueFlagComponent } from '../../../shared/ui/value-flag/value-flag.component';
import {
  categoryLabel,
  isCategorical,
  traitNotes,
  TraitsOf,
} from '../../../shared/indicators/indicator-traits';
import { PlacePreviewDirective } from '../../../shared/place-preview/place-preview.directive';
import { ValueDetailsButtonComponent } from '../../../shared/value-details/value-details-button.component';
import { publishedValueAt } from './items-value';
import { placeLink } from '../../../shared/url/app-links';

export interface EntityDetail {
  readonly id: string;
  readonly name: string;
  readonly levelLabel: string;
  /** Short reference line under the name, e.g. kind and county of a municipality. */
  readonly context?: string;
  readonly value: number | undefined;
  /** Better or worse than the national value, for indicators with a direction (ADR-0015). */
  readonly comparison?: {
    readonly verdict: Verdict;
    readonly text: string;
    /** Thumbs (better/worse) or arrows (higher/lower), from `verdictIcon`. */
    readonly icon: IconName | null;
    /** Colour class of the icon, from `verdictClass` (green, red, or ochre for "lower"). */
    readonly tone: string;
    /** Against a cited target (ADR-0057): the act, linked. */
    readonly citation?: { readonly text: string; readonly url: string };
    /** Against a cited target: the country's value in words ("Romania: 69.0 %"); null when none. */
    readonly national?: string | null;
  };
  readonly rank: number | undefined;
  readonly of: number;
  /** The source's status flag on the value (ADR-0009 amendment). */
  readonly flag?: ValueFlag | null;
  /** A computed value's published inputs in words (`ViewedValues.describe`, ADR-0030). */
  readonly inputs?: string | null;
  readonly series: readonly LineSeries[];
  /** The dataset's frequency: a period it expects but nobody published is a gap in the trend (ADR-0080 idea 3). */
  readonly seriesResolution?: TemporalResolution;
  /** The dataset's published periods: only these can be missing from the series. */
  readonly seriesPeriods?: readonly string[];
  /** The unit of the published series when `value` is computed in another one (a % change); else `unit`. */
  readonly seriesUnit?: { readonly unit: string; readonly decimals: number };
}

/** Where the selected place's value sits among the values shown (roadmap D3), for `lx-distribution-strip`. */
export interface EntityDistribution {
  readonly values: ReadonlyMap<string, number>;
  readonly scale: ColorScale;
  readonly direction?: IndicatorDirection;
  /** The level's plural in a sentence ("counties"). */
  readonly places: string;
  readonly format: (value: number) => string;
}

/** Details of the selected entity: value, rank, and its time series (optionally with the national reference). */
@Component({
  selector: 'lx-entity-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PlacePreviewDirective,
    LineChartComponent,
    MatIconButton,
    IconComponent,
    ValueFlagComponent,
    DistributionStripComponent,
    RouterLink,
    SourceChipComponent,
    MatButton,
    AnalyticsLinksComponent,
    OpenInComponent,
    ValueDetailsButtonComponent,
  ],
  templateUrl: './entity-panel.component.html',
  styleUrl: './entity-panel.component.scss',
})
export class EntityPanelComponent {
  readonly detail = input.required<EntityDetail>();
  readonly indicatorName = input('');
  readonly unit = input('');
  readonly decimals = input(0);
  readonly period = input<string | undefined>();
  /** What rank 1 means: the best place (indicator with a direction) or the highest value. */
  readonly rankOrder = input<'best' | 'highest'>('highest');
  readonly closed = output<void>();
  /** The periods the page can show: a place without a value suggests another one of these that has it. */
  readonly periods = input<readonly string[]>([]);
  /** The user chose the suggested period. */
  readonly periodRequested = output<string>();
  /** The indicator shown: its sources and "Open in…" links (UX wave); null: neither is shown. */
  readonly indicator = input<IndicatorRef | null>(null);
  readonly sources = input<readonly SourceInfo[]>([]);
  /** The level the map shows and how many of its places have a value: what the links into Analytics need (ADR-0125). */
  readonly level = input<string | null>(null);
  readonly measuredCount = input<number | null>(null);
  /** The place's page, at its value of the indicator. */
  protected readonly placePage = computed(() => placeLink(this.detail().id, this.indicator()));
  /** Where the value sits among the places shown; null: no strip (no value, a coverage gap, fewer than two places). */
  readonly distribution = input<EntityDistribution | null>(null);
  /** The rank among places of a similar size, in words, from the place file (ADR-0037); null when none. */
  readonly bandRank = input<string | null>(null);
  /**
   * The indicator's traits (ADR-0048, ADR-0046): a categorical value is printed as its label and has no trend line;
   * the sensitivity note and money basis are said once. Null: a plain number.
   */
  readonly traits = input<TraitsOf | null>(null);
  protected readonly notes = computed(() => traitNotes(this.traits()));
  protected readonly categorical = computed(() => isCategorical(this.traits()));

  /**
   * The published value the panel's "Details" button opens (ADR-0084): the number shown, or the place's published
   * value in the period shown under a computed view; null without an indicator.
   */
  protected readonly published = computed(() =>
    this.indicator() ? publishedValueAt(this.detail(), this.period()) : null,
  );

  /** Another period in which this place has a published value, when it has none in the one shown. */
  protected readonly otherPeriod = computed(() =>
    this.detail().value === undefined
      ? otherPeriodWithValue(this.detail().series[0]?.points ?? [], this.period(), this.periods())
      : null,
  );
  protected otherPeriodLabel(): string {
    return formatPeriod(this.otherPeriod() ?? undefined);
  }

  protected format(value: number | undefined): string {
    return (
      (value !== undefined && categoryLabel(this.traits(), value)) ||
      formatValue(value, this.unit(), this.decimals())
    );
  }

  protected rankLabel(): string {
    return formatRank(this.detail().rank, this.detail().of, this.rankOrder());
  }

  protected periodLabel(): string {
    return formatPeriod(this.period());
  }
}
