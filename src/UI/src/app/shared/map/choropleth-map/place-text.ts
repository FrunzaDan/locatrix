import { computed, Signal } from '@angular/core';
import { IndicatorDirection } from '../../../interfaces/catalog';
import {
  citedNationalText,
  ColorScale,
  comparisonWithValue,
  ScaleReference,
  verdictOf,
  unrankedIds,
} from '../../colour/color-scale';
import { formatRank } from '../../../core/i18n/format';
import { withoutParent } from '../../geography/place-names';
import { HoverCardModel, HoverPosition, shareOf } from '../../hover-card/hover-card';
import { placeRank, PlaceRank, placeSummary, rankedPlaceIds } from '../map-places';
import { placeIds } from './map-sources';
import { MapBoundaries } from './map-types';
import { MapCircles } from '../people-circles/people-circles';
import { isTiled } from '../geometry';

/**
 * What the map says about a place, in its tooltip and to screen readers: its name, value (or both values), flag,
 * better/worse and rank; and the order N / P step through the places in.
 */

/** What the words about places are made from (the map's inputs). */
export interface PlaceTextInputs {
  readonly boundaries: Signal<MapBoundaries | undefined>;
  readonly values: Signal<ReadonlyMap<string, number>>;
  readonly scale: Signal<ColorScale>;
  readonly format: Signal<(value: number) => string>;
  readonly describePlace: Signal<((id: string) => readonly string[]) | null>;
  readonly flagOf: Signal<((id: string) => string | null) | null>;
  readonly valueNote: Signal<string | null>;
  readonly direction: Signal<IndicatorDirection | undefined>;
  readonly placeName: Signal<((id: string) => string | undefined) | null>;
  /** The card's last line: what a click on a place does (idea 1); null: none. */
  readonly hoverHint: Signal<string | null>;
  /** The circles drawn instead of areas: how many people a place's stands for is said too; null: areas. */
  readonly circles: Signal<MapCircles | null>;
  /** The name of a place's parent ("Cluj"), for the card's second line. */
  readonly parentName: (id: string) => string | undefined;
}

/** The words about the places of one map. */
export class PlaceText {
  /**
   * Every place in keyboard order: those with a value by rank (rank 1 first), then the others by name. In bivariate
   * mode (`describePlace`) the values are colour cells, and categorical or sensitive values are never ranked (ADR-0048),
   * so all places go by name and none has a rank. Without boundaries, the places with a value.
   */
  readonly keyboardOrder = computed(() => {
    const boundaries = this.inputs.boundaries();
    const ranked = this.ranked();
    const known = new Set(ranked);
    const rest = (boundaries ? placeIds(boundaries) : [...this.inputs.values().keys()]).filter(
      (id) => !known.has(id),
    );
    const names = new Map(rest.map((id) => [id, this.nameOf(id)]));
    rest.sort((a, b) => names.get(a)!.localeCompare(names.get(b)!));
    return [...ranked, ...rest];
  });
  private readonly ranked = computed(() => {
    // Bivariate cells, and categorical or sensitive values (ADR-0048), are never ranked or used to order places.
    if (this.inputs.describePlace() || this.inputs.scale().unranked) {
      return [];
    }
    // Coverage gaps ("none mapped", ADR-0027) and small groups (ADR-0103) get no rank.
    const left = unrankedIds(this.inputs.scale());
    const values = left
      ? new Map([...this.inputs.values()].filter(([id]) => !left.has(id)))
      : this.inputs.values();
    return rankedPlaceIds(values, this.inputs.direction());
  });

  /** The lowest and highest ranked value (coverage gaps and small groups left out), for the card's bar; null for fewer than two. */
  private readonly extent = computed(() => {
    const left = unrankedIds(this.inputs.scale());
    const values = [...this.inputs.values()]
      .filter(([id, v]) => Number.isFinite(v) && !left?.has(id))
      .map(([, v]) => v);
    return values.length > 1 ? { low: Math.min(...values), high: Math.max(...values) } : null;
  });

  constructor(private readonly inputs: PlaceTextInputs) {}

  /**
   * The hover card of a place (idea 1): name, parent, the tooltip lines, and, for a ranked value (not sensitive or
   * categorical, not a bivariate cell, not a coverage gap or small group), where it falls between the lowest and highest shown with
   * the reference marked, and its rank in words.
   */
  card(id: string, featureName?: string): HoverCardModel {
    const scale = this.inputs.scale();
    const value = this.inputs.values().get(id);
    const extent = this.extent();
    const ranked =
      !scale.unranked &&
      !this.inputs.describePlace() &&
      !unrankedIds(scale)?.has(id) &&
      value !== undefined &&
      extent !== null;
    const format = this.inputs.format();
    const reference = scale.reference?.value;
    const positions: HoverPosition[] =
      ranked && extent
        ? [
            {
              share: shareOf(value, extent.low, extent.high),
              reference:
                reference !== undefined ? shareOf(reference, extent.low, extent.high) : null,
              low: format(extent.low),
              high: format(extent.high),
            },
          ]
        : [];
    const rank = ranked ? this.rankOf(id) : null;
    const parent = this.inputs.parentName(id);
    return {
      title: withoutParent(featureName ?? this.nameOf(id), parent),
      subtitle: parent ?? null,
      lines: this.lines(id),
      positions,
      rank: rank ? formatRank(rank.rank, rank.of, rank.order) : null,
      hint: this.inputs.hoverHint(),
    };
  }

  /**
   * What the tooltip says under a place's name: its value (or both values), flag and better/worse, the value note and,
   * drawn as a circle, its people.
   */
  lines(id: string): readonly string[] {
    const lines = this.valueLines(id);
    const note = this.inputs.valueNote();
    const people = this.inputs.circles()?.describe(id);
    return [...lines, ...(note && lines.length > 0 ? [note] : []), ...(people ? [people] : [])];
  }

  rankOf(id: string): PlaceRank | null {
    if (this.inputs.scale().unranked) {
      return null;
    }
    return placeRank(this.ranked(), id, this.inputs.direction(), this.inputs.values());
  }

  /** "North: 100 people; Worse than Testland (300 people); 2nd highest of 2." */
  summary(id: string): string {
    return placeSummary(this.nameOf(id), this.lines(id), this.rankOf(id));
  }

  /** The place under the mark, for a text without a line for its parent: the page's name, else its drawn feature's. */
  spokenName(id: string, featureName: string | undefined): string {
    return this.inputs.placeName()?.(id) ?? featureName ?? this.nameOf(id);
  }

  /** The page's name for the place, else the one in its GeoJSON feature, else its id. */
  nameOf(id: string): string {
    const named = this.inputs.placeName()?.(id);
    if (named) {
      return named;
    }
    const boundaries = this.inputs.boundaries();
    const feature =
      boundaries && !isTiled(boundaries) ? boundaries.features.find((f) => f.id === id) : undefined;
    return feature?.properties.name ?? id;
  }

  private valueLines(id: string): readonly string[] {
    const describe = this.inputs.describePlace();
    if (describe) {
      return describe(id);
    }
    // With no indicator mapped (empty values), the place is named only. A coverage gap is not compared with the
    // reference (ADR-0027): its flag says what the value means.
    const values = this.inputs.values();
    const scale = this.inputs.scale();
    return values.size > 0
      ? valueTooltipLines(
          values.get(id) ?? null,
          this.inputs.flagOf()?.(id) ?? null,
          this.inputs.format(),
          unrankedIds(scale)?.has(id) ? undefined : scale.reference,
        )
      : [];
  }
}

/**
 * Tooltip lines for a place's value: the value with the source's flag in words ("16,800 EUR (provisional)"), and
 * better or worse than the scale's reference when it has one.
 */
export function valueTooltipLines(
  value: number | null | undefined,
  flag: string | null,
  format: (value: number) => string,
  reference: ScaleReference | undefined,
): string[] {
  if (value === null || value === undefined) {
    return [$localize`:Tooltip line of a place without a value@@maps.choroplethMap.noData:No data`];
  }
  const text = flag ? `${format(value)} (${flag})` : format(value);
  return reference
    ? [
        text,
        comparisonWithValue(
          verdictOf(value, reference.value, reference.direction),
          reference,
          format,
        ),
        // Against a cited target (ADR-0057), the country's value stays in words.
        ...[citedNationalText(reference, format)].filter((line): line is string => line !== null),
      ]
    : [text];
}
