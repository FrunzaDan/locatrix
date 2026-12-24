import { BarListItem } from './bar-list/bar-list.component';
import { IconName } from '../../core/config/icons.constants';
import { SourceInfo } from '../../interfaces/catalog';
import { ValueFlag } from '../../shared/analytics/flags';

/** The view models of the dashboard's cards: what the page's template shows, already in words. */

export interface KpiView {
  readonly label: string;
  readonly icon: IconName;
  readonly value: string;
  /** The source's flag on the shown value. */
  readonly flag: ValueFlag | null;
  readonly delta: string;
  /** The arrow of the change's direction; null without a change. */
  readonly trend: IconName | null;
  readonly caption: string;
  /** Where the value comes from: the chip under the card, and the links to Explore and the dataset. */
  readonly sources: readonly SourceInfo[];
  readonly datasetId: string;
  readonly indicatorId: string;
}

/** One row of the "Recently changed" card. */
export interface RecentView {
  readonly key: string;
  readonly title: string;
  /** "Map layer" for an overlay; null for a dataset. */
  readonly kind: string | null;
  readonly change: string;
  readonly icon: IconName;
  /** "3 weeks ago"; null for a date in the future or one that is not a date. */
  readonly ago: string | null;
  readonly date: string;
  readonly iso: string;
  readonly link: readonly string[] | null;
  readonly query: Record<string, string> | null;
  /** The sources of a dataset (none for a map layer or an unlisted one). */
  readonly sources: readonly SourceInfo[];
}

/** How many changes the "Recently changed" card lists. */
export const RECENT_LIMIT = 8;

/** One category tile: counts and the latest period from the catalog. */
export interface CategoryView {
  readonly id: string;
  readonly name: string;
  readonly datasets: string;
  readonly indicators: string;
  readonly latest: string | null;
  /** Some of its indicators are modelled (ADR-0041): "Includes modelled data". */
  readonly modelled: boolean;
  /** "Counties: 4 of 5 datasets". */
  readonly levels: readonly string[];
  readonly icon: IconName;
}

export interface NewestView {
  readonly id: string;
  readonly title: string;
  readonly date: string;
  readonly iso: string;
  readonly sources: readonly SourceInfo[];
}

/** One featured indicator's biggest movers between two periods, `moverPeriods` (computed, ADR-0030). */
export interface MoversView {
  readonly key: string;
  readonly icon: IconName;
  readonly title: string;
  readonly subtitle: string;
  readonly up: readonly BarListItem[];
  readonly down: readonly BarListItem[];
  /** What was left out of the comparison, in words; empty when nothing was. */
  readonly leftOut: string;
  readonly link: { readonly dataset: string; readonly indicator: string };
  readonly sources: readonly SourceInfo[];
}

/** How many risers and fallers a movers card lists each. */
export const MOVERS_LIMIT = 3;
/** How many datasets the newest-datasets card lists. */
export const NEWEST_LIMIT = 5;

export interface RankingView {
  /** Its heading's id, for links to the card ("On this page"). */
  readonly id: string;
  readonly icon: IconName;
  readonly title: string;
  readonly subtitle: string;
  readonly items: BarListItem[];
  readonly link: { readonly dataset: string; readonly indicator: string };
  readonly sources: readonly SourceInfo[];
}
