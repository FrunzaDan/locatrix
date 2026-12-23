import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconName } from '../../../../core/config/icons.constants';
import { formatNumber, formatPeriod, formatValue } from '../../../../core/i18n/format';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { SourceInfo } from '../../../../interfaces/catalog';
import { GeoEntity } from '../../../../interfaces/geography';
import { PERCENT_CHANGE_FORMULA } from '../../../../shared/analytics/computed-values';
import { CHANGE_DECIMALS } from '../../../../shared/analytics/value-view-change';
import { changeIcon } from '../../../../shared/indicators/data-icons';
import { indicatorIcon } from '../../../../shared/indicators/topic-icons';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import { AppLink, exploreLink } from '../../../../shared/url/app-links';
import { tabQuery } from '../../place-tabs';
import { SectionView } from '../../place-page.views';
import {
  changeYears,
  MovesLeftOut,
  MoveTone,
  moveTone,
  PlaceMove,
  placeChanges,
  toneClass,
} from './place-changes';

/** One end of a move as the timeline shows it: the period, the published value, Explore at that period. */
interface MoveEnd {
  readonly period: string;
  readonly value: string;
  readonly explore: AppLink | null;
  readonly exploreTitle: string;
}

/** One entry of the timeline, already in words. */
interface MoveEntry {
  readonly key: string;
  readonly index: number;
  readonly icon: IconName;
  readonly name: string;
  readonly tab: Readonly<Record<string, string | null>>;
  readonly fragment: string;
  readonly from: MoveEnd;
  readonly to: MoveEnd;
  readonly change: string;
  readonly changeIcon: IconName;
  readonly word: string;
  readonly tone: string;
  readonly sources: readonly SourceInfo[];
  readonly datasetId: string;
  readonly indicatorId: string;
}

/**
 * "What changed" on the Overview (UX wave 6, ADR-0080): a vertical timeline of the place's largest moves between two
 * consecutive published periods of its key values (`placeChanges()` in `place-changes.ts`, which says the rules).
 * Each entry names its value (linking to the category's tab, at the dataset), both published values with their
 * periods (each linking to Explore at that period) and the % change between them, computed as Explore's change map
 * computes it; the page says so once. Colour only says better or worse where the indicator has a cited better side;
 * otherwise higher (green) or lower (ochre), never red. Pairs left out (a break, a flag, a gap, a base of 0) are
 * counted in one muted line. Nothing shows when the place has no pair of values to compare.
 */
@Component({
  selector: 'lx-place-changes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink, SourceChipComponent],
  templateUrl: './place-changes.component.html',
  styleUrl: './place-changes.component.scss',
})
export class PlaceChangesComponent {
  readonly place = input.required<GeoEntity>();
  readonly sections = input.required<readonly SectionView[]>();

  private readonly catalog = inject(CatalogStore);

  /** The key values as the Overview's cards pick them (the page passes this year too). */
  protected readonly changes = computed(() =>
    placeChanges(this.sections(), new Date().getFullYear()),
  );

  protected readonly years = computed(() => {
    let index = 0;
    return changeYears(this.changes().moves).map((y) => ({
      year: y.year,
      entries: y.moves.map((m) => this.entry(m, index++)),
    }));
  });

  protected readonly intro = computed(() => {
    const place = this.place().name;
    const formula = PERCENT_CHANGE_FORMULA;
    return $localize`:What the timeline of a place's largest moves shows; place is its name; formula is (b − a) / a × 100@@placeChanges.section.intro:The largest moves of ${place}:place:’s key values between two consecutive published periods. Both values are as published; each change is the % change from the earlier value to the later one, computed by Clar as Explore’s change map computes it: ${formula}:formula:.`;
  });

  /** "Moves shown: 8 of 57". */
  protected readonly shownText = computed(() => {
    const shown = formatNumber(this.changes().moves.length);
    const possible = formatNumber(this.changes().possible);
    return $localize`:Under the timeline of a place's largest moves, how many are shown of those that could be, e.g. 8 of 57@@placeChanges.section.shown:Moves shown: ${shown}:shown: of ${possible}:possible:`;
  });

  /** "Pairs of values not shown: 3 across a break in the series; …"; null when none was left out. */
  protected readonly leftOutText = computed(() => leftOutLine(this.changes().leftOut));

  private entry(move: PlaceMove, index: number): MoveEntry {
    const { dataset, indicator } = move.view.row;
    const tone: MoveTone = moveTone(move);
    const sign = move.change > 0 ? '+' : '';
    return {
      key: move.key,
      index,
      icon: indicatorIcon(indicator.id, dataset.category, dataset.id),
      name: indicator.name,
      tab: { tab: tabQuery(move.sectionId) },
      fragment: `place-ds-${dataset.id}`,
      from: this.end(move, move.from.period, move.from.value),
      to: this.end(move, move.to.period, move.to.value),
      change: `${sign}${formatValue(move.change, 'percent', CHANGE_DECIMALS)}`,
      changeIcon: changeIcon(move.change),
      word: toneWord(tone),
      tone: toneClass(tone),
      sources: this.catalog.sources(dataset.sourceIds),
      datasetId: dataset.id,
      indicatorId: indicator.id,
    };
  }

  private end(move: PlaceMove, period: string, value: number): MoveEnd {
    const { dataset, indicator } = move.view.row;
    const q = move.view.explore;
    const shown = formatPeriod(period);
    return {
      period: shown,
      value: formatValue(value, indicator.unit, indicator.decimals),
      explore: q
        ? exploreLink(
            { datasetId: dataset.id, indicatorId: indicator.id },
            { level: q['level'], place: q['place'], period },
          )
        : null,
      exploreTitle: $localize`:Hover text of a published value in the timeline of a place's moves, a link to Explore at its period, e.g. Every place in 2023 in Explore@@placeChanges.entry.explore:Every place in ${shown}:period: in Explore`,
    };
  }
}

/** The tone of a move in words: better or worse with a cited better side, else higher or lower. */
export function toneWord(tone: MoveTone): string {
  switch (tone) {
    case 'better':
      return $localize`:After a computed change of a value with a cited better side, when it went the better way@@placeChanges.tone.better:better`;
    case 'worse':
      return $localize`:After a computed change of a value with a cited better side, when it went the worse way@@placeChanges.tone.worse:worse`;
    case 'higher':
      return $localize`:After a computed change of a value without a better side, when it went up@@placeChanges.tone.higher:higher`;
    case 'lower':
      return $localize`:After a computed change of a value without a better side, when it went down@@placeChanges.tone.lower:lower`;
    default:
      return $localize`:After a computed change of 0@@placeChanges.tone.same:no change`;
  }
}

/** The pairs left out, by reason, in one line; null when none was. */
export function leftOutLine(left: MovesLeftOut): string | null {
  const parts: string[] = [];
  if (left.breaks > 0) {
    const n = formatNumber(left.breaks);
    parts.push(
      $localize`:Part of the line of pairs of values left out of a place's moves, e.g. 3 across a break in the series@@placeChanges.leftOut.breaks:${n}:count: across a break in the series`,
    );
  }
  if (left.flagged > 0) {
    const n = formatNumber(left.flagged);
    parts.push(
      $localize`:Part of the line of pairs of values left out of a place's moves, e.g. 2 with a flagged value (provisional, estimated…)@@placeChanges.leftOut.flagged:${n}:count: with a flagged value`,
    );
  }
  if (left.gaps > 0) {
    const n = formatNumber(left.gaps);
    parts.push(
      $localize`:Part of the line of pairs of values left out of a place's moves, e.g. 5 between periods that are not consecutive@@placeChanges.leftOut.gaps:${n}:count: between periods that are not consecutive`,
    );
  }
  if (left.base > 0) {
    const n = formatNumber(left.base);
    parts.push(
      $localize`:Part of the line of pairs of values left out of a place's moves, e.g. 1 from a value of 0 or below (no % change)@@placeChanges.leftOut.base:${n}:count: from a value of 0 or below`,
    );
  }
  if (parts.length === 0) {
    return null;
  }
  const list = parts.join('; ');
  return $localize`:Muted line under the timeline of a place's moves; list is the counts by reason, e.g. 3 across a break in the series; 2 with a flagged value@@placeChanges.leftOut.line:Pairs of values not shown: ${list}:list:.`;
}
