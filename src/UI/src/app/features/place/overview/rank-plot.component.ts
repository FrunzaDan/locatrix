import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconName } from '../../../core/config/icons.constants';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ValueFlagComponent } from '../../../shared/ui/value-flag/value-flag.component';
import { RowView } from '../place-dataset.component';
import { tabQuery } from '../place-tabs';
import { PopulationWhoComponent } from './population-who.component';

/** One row of the plot: what it is about (a category or an indicator) and the value's row. */
export interface RankPlotRow {
  readonly key: string;
  readonly title: string;
  readonly icon: IconName | null;
  /** The icon's verdict colour class (`lx-verdict-*`); null keeps the accent. */
  readonly tone?: string | null;
  /** The tab the title opens; null: the title opens the indicator's section on its dataset page. */
  readonly tab: string | null;
  /** A second line under the title (the indicator's name under a category); null when the title is the indicator. */
  readonly subtitle: string | null;
  readonly view: RowView;
}

/**
 * Where the place's values sit among the places of its level (2026-12-09): one row per value, a track from the lowest
 * (or worst) to the highest (or best) place and a dot at the place's percentile, coloured like the value's comparison
 * with its reference (the page's verdict colours, neutral without one), the value, its period and its rank in words.
 * The dot slides in once. The words say everything the drawing does (it is hidden from screen readers). A row can
 * colour the Overview's map with its indicator (`pick`).
 */
@Component({
  selector: 'lx-place-rank-plot',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, PopulationWhoComponent, RouterLink, ValueFlagComponent],
  templateUrl: './rank-plot.component.html',
  styleUrl: './rank-plot.component.scss',
})
export class RankPlotComponent {
  readonly rows = input.required<readonly RankPlotRow[]>();
  /** Name the ends of the track above the rows; off where a plot above already does. */
  readonly scale = input(true);
  /** Offer "colour the map" on each row. */
  readonly pickable = input(false);
  /** The key of the row the map shows now. */
  readonly picked = input<string | null>(null);
  readonly pick = output<RankPlotRow>();

  protected readonly tabQuery = tabQuery;

  protected left(meter: number | null): string {
    return `${Math.round((meter ?? 0) * 1000) / 10}%`;
  }

  protected mapLabel(row: RankPlotRow): string {
    const name = row.view.row.indicator.name;
    return $localize`:Button on a place's overview that colours its map by an indicator, e.g. Colour the map by Population@@placeOverview.rank.mapIt:Colour the map by ${name}:indicator:`;
  }
}
