import { IndicatorOption } from '../../../core/stores/catalog-store.service';
import { yearOf } from '../../../core/data/observation-parts';
import { traitNotes } from '../../../shared/indicators/indicator-traits';
import { ViewedValues } from '../../../shared/analytics/value-view';
import { Grouping } from './groups-grouping';
import { MATCH_PLACES_NOTE, referenceNote, withoutNote } from './groups-match-texts';
import {
  ecologicalNote,
  foldedNote,
  gapsNote,
  NO_EFFECT_NOTE,
  noSizeNote,
  ORDER_NOTE,
  SIZE_ORDER_NOTE,
  sizeNote,
  ungroupedNote,
} from './groups-texts';

/** What the notes under the chart are written from. */
export interface GroupsNotesInput {
  readonly levelNoun: string;
  readonly grouping: Grouping | null;
  /** The places left out as coverage gaps, and their labels (ADR-0027). */
  readonly gaps: { readonly size: number; readonly labels: readonly string[] };
  /** The per-inhabitant values, or why they cannot be computed (a sentence); null for published values. */
  readonly viewed: ViewedValues | string | null;
  readonly option: IndicatorOption | undefined;
  readonly byOption: IndicatorOption | undefined;
  /** The population that sizes the places, when it is used (size grouping or within-band comparison). */
  readonly size: { readonly option: IndicatorOption; readonly period: string } | null;
  readonly period: string | null;
  /** Places without a population in the within-band comparison. */
  readonly withinMissing: number;
  /** The similar-places comparison, when on: the parent level's name, whether there are parents, places left without. */
  readonly match: {
    readonly parent: string;
    readonly withParents: boolean;
    readonly without: number;
  } | null;
  /** "3 municipalities", from the catalog's level names. */
  readonly levelCount: (n: number) => string;
}

/** The notes of the Groups tab: how to read it, the traits of the indicators, and what was left out and why. */
export function groupsNotes(input: GroupsNotesInput): string[] {
  const { grouping, viewed, size, period, levelCount } = input;
  const lines = [
    ecologicalNote(input.levelNoun),
    NO_EFFECT_NOTE,
    input.grouping?.banding ? SIZE_ORDER_NOTE : ORDER_NOTE,
    ...traitNotes(input.option?.indicator),
    ...traitNotes(input.byOption?.indicator),
    ...(typeof viewed === 'string' ? [viewed] : (viewed?.notes ?? [])),
  ];
  if (input.gaps.size > 0) {
    lines.push(gapsNote(levelCount(input.gaps.size), input.gaps.labels.join('; ')));
  }
  if (grouping && grouping.ungrouped > 0) {
    lines.push(ungroupedNote(levelCount(grouping.ungrouped), grouping.why));
  }
  if (grouping && grouping.folded > 0) {
    lines.push(foldedNote(grouping.folded, levelCount(grouping.foldedPlaces)));
  }
  if (size && period) {
    const name = `${size.option.indicator.name} (${size.option.dataset.title})`;
    const later = yearOf(size.period) > yearOf(period);
    lines.push(
      sizeNote(name, size.period, period, !later && yearOf(size.period) < yearOf(period), later),
    );
    if (input.withinMissing > 0) {
      lines.push(noSizeNote(levelCount(input.withinMissing)));
    }
  }
  if (input.match) {
    lines.push(referenceNote(input.match.parent, input.match.withParents), MATCH_PLACES_NOTE);
    if (input.match.without > 0) {
      lines.push(withoutNote(levelCount(input.match.without)));
    }
  }
  return [...new Set(lines)];
}
