import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { IconName } from '../../core/config/icons.constants';
import { DatasetInfo, SourceInfo } from '../../interfaces/catalog';
import { PlaceLatest } from '../../interfaces/place';
import { AppLink, placeValueAnchor } from '../../shared/url/app-links';
import { ValueDetailsButtonComponent } from '../../shared/value-details/value-details-button.component';
import { ValueFlag } from '../../shared/analytics/flags';
import { CompositionPart } from '../../shared/indicators/indicator-traits';
import { kindLabel } from '../../core/data/indicator-kind';
import { PlaceIndicatorRow } from './place-file';
import { AncestorPlace } from './place-sections';
import { CompositionBarComponent } from '../../shared/ui/composition-bar/composition-bar.component';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { SourceAttributionComponent } from '../../shared/ui/source-attribution/source-attribution.component';
import { SourceChipComponent } from '../../shared/ui/source-chip/source-chip.component';
import { SparklineComponent } from '../../shared/charts/sparkline/sparkline.component';
import { StatusTagComponent } from '../../shared/ui/status-tag/status-tag.component';
import { ValueFlagComponent } from '../../shared/ui/value-flag/value-flag.component';
import { PlacePreviewDirective } from '../../shared/place-preview/place-preview.directive';
import { ScrollHintDirective } from '../../shared/ui/scroll-hint/scroll-hint.directive';

/** How a value compares with its reference, in words and an icon (never colour alone, ADR-0015). */
export interface Comparison {
  readonly text: string;
  readonly icon: IconName | null;
  readonly tone: string;
  /** Against a cited target (ADR-0057): the act, linked. */
  readonly citation?: { readonly text: string; readonly url: string };
  /** The decimals the value beside it is written with: more than the indicator's own when the two would read alike. */
  readonly valueDecimals: number;
  /** Against a cited target: the country's value in words ("Romania: 69.0 %"); null when none. */
  readonly national?: string | null;
}

/** One indicator row as the page shows it, worked out once per file. */
export interface RowView {
  readonly row: PlaceIndicatorRow;
  readonly latest: PlaceLatest | undefined;
  /** The value in words: a number with its unit, or a category's label (ADR-0048). */
  readonly value: string;
  readonly flag: ValueFlag | null;
  readonly period: string;
  /** The counts behind a share or rate, "3 of 11 candidates" (ADR-0103); null when the catalog names none. */
  readonly counts: string | null;
  /** A small group's counts of the last three years together, with their share; null otherwise. */
  readonly pooled: string | null;
  readonly comparison: Comparison | null;
  readonly rank: string | null;
  readonly percentile: string | null;
  /** Where the value sits among the places, 0 (lowest) to 1 (highest), for the position meter; null when unranked. */
  readonly meter: number | null;
  readonly bandRank: string | null;
  /** Explore with this indicator, the place's level and the place; null when the level has no map. */
  readonly explore: Readonly<Record<string, string>> | null;
  /** God's Eye with this indicator's layer and the place; null when the level has no map. */
  readonly godsEye: AppLink | null;
  /** Analytics → Compare with this indicator, the place and its parent. */
  readonly compare: AppLink | null;
  readonly mapLabel: string;
  readonly godsEyeLabel: string;
  readonly compareLabel: string;
  /** The indicator's section on its dataset page. */
  readonly indicatorLink: AppLink;
  readonly computed: 'formula' | 'sum' | null;
  /** A categorical indicator's earlier values by label ("2020: A · 2024: B"); null otherwise or with one value. */
  readonly labels: string | null;
  /** The ancestor whose value this is (ADR-0048 lower levels); null when it is the place's own. */
  readonly from: AncestorPlace | null;
  /**
   * The place whose value the row shows (an ancestor's for its value), for the value's "Details" button (ADR-0084);
   * null without a place.
   */
  readonly place: { readonly id: string; readonly name: string } | null;
}

/** A full bar of a total's parts (ADR-0048), as `lx-composition-bar` takes it. */
export interface CompositionView {
  readonly key: string;
  readonly caption: string;
  readonly parts: readonly CompositionPart[];
  readonly total: number | null;
}

/** One dataset of a section: its table and its full bars. */
export interface DatasetView {
  readonly dataset: DatasetInfo;
  readonly rows: readonly RowView[];
  readonly compositions: readonly CompositionView[];
  readonly from: AncestorPlace | null;
  /** The dataset's sources, named next to an ancestor's values. */
  readonly sources: readonly SourceInfo[];
}

/**
 * One dataset on the place page (wave 15 sections): a table of its indicators (value, period, comparison, rank,
 * trend, map link) and a full bar per total its parts belong to. An ancestor's values say whose they are and link to
 * its page; they are never compared or ranked as the place's.
 */
@Component({
  selector: 'lx-place-dataset',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScrollHintDirective,
    PlacePreviewDirective,
    CompositionBarComponent,
    IconComponent,
    ValueDetailsButtonComponent,
    RouterLink,
    SourceAttributionComponent,
    SourceChipComponent,
    SparklineComponent,
    StatusTagComponent,
    ValueFlagComponent,
  ],
  templateUrl: './place-dataset.component.html',
  styleUrl: './place-dataset.component.scss',
})
export class PlaceDatasetComponent {
  readonly view = input.required<DatasetView>();
  protected readonly appName = inject(APP_CONFIG).appName;
  /** "Modelled (RCP4.5)" under a modelled indicator's name; null when observed (ADR-0041). */
  protected readonly kindOf = kindLabel;

  /** Where a link to the figure lands (ADR-0118). */
  protected anchorOf(r: RowView): string {
    return placeValueAnchor({
      datasetId: this.view().dataset.id,
      indicatorId: r.row.indicator.id,
    });
  }
}
