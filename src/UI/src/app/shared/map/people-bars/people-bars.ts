import { map, Observable, of, switchMap } from 'rxjs';
import { yearOf } from '../../../core/data/observation-parts';
import { formatNumber, formatPercent, formatPeriod } from '../../../core/i18n/format';
import { DatasetInfo, IndicatorConcept, IndicatorDefinition } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { ValueFlag, valueFlag } from '../../analytics/flags';
import type { ObservationStore } from '../../analytics/observation-store.service';
import { ColorClass, ColorScale } from '../../colour/color-scale';
import {
  ConceptIndicator,
  POPULATION_CONCEPTS,
  populationsAt,
} from '../../indicators/indicator-concepts';
import { LegendEntry, legendEntryOf } from '../map-motion';

/**
 * "Places and people in each colour": how many places and how many people a map's colours cover. A map draws area, so
 * empty countryside looks big; these sums say how many people live in the places of each colour (ADR-0057 population).
 */

/** A population that may be counted, with how far (in years) its nearest period lies from the map's. */
export interface PopulationCandidate {
  readonly source: ConceptIndicator;
  readonly distance: number;
}

/** The population counted: each place's figure in one period. */
export interface CountedPopulation {
  readonly source: ConceptIndicator;
  readonly concept: IndicatorConcept;
  readonly period: string;
  readonly values: ReadonlyMap<string, number>;
  /** The source's flags on those figures, with how many places each marks. */
  readonly flags: readonly FlagCount[];
}

/** What is asked of the population: kept while a play runs, so its frames load nothing more. */
export interface PopulationRequest {
  readonly level: GeoLevel;
  readonly period: string;
  readonly candidates: readonly PopulationCandidate[];
  readonly placeIds: ReadonlySet<string>;
}

/** A flag in words and how many places carry it. */
export interface FlagCount {
  readonly label: string;
  readonly count: number;
}

/** One colour of the map: its places and the people counted in them. */
export interface ColourRow {
  readonly entry: LegendEntry;
  readonly color: string;
  /** The class of the scale; null for the places without a value and the coverage gaps. */
  readonly range: ColorClass | null;
  /**
   * The lowest and highest value of its places. The legend's range ends where the next colour starts ("0 – 1" for places
   * that all have 0), which would be wrong in a sentence about these places. Null without a value.
   */
  readonly extent: readonly [low: number, high: number] | null;
  readonly places: number;
  readonly people: number;
  /** Shares of all places and of all people counted, 0 to 1. */
  readonly placeShare: number;
  readonly peopleShare: number;
}

/** The colours of a map, in the legend's order; the rows add up to every place of the level and all people counted. */
export interface ColourShares {
  readonly rows: readonly ColourRow[];
  readonly places: number;
  readonly people: number;
  /** Places without a population figure: in `places`, but no people are counted there. */
  readonly uncounted: number;
}

/** The period of `periods` whose year is nearest to `year`, the earlier one of two as near; null when there is none. */
export function nearestPeriod(periods: readonly string[], year: string): string | null {
  let best: string | null = null;
  for (const period of [...periods].sort()) {
    // `<` keeps the earlier of two equally near years; within one year the last period wins.
    const nearer = best === null || yearsApart(period, year) < yearsApart(best, year);
    if (nearer || yearOf(period) === yearOf(best ?? '')) {
      best = period;
    }
  }
  return best;
}

export function yearsApart(a: string, b: string): number {
  return Math.abs(Number(yearOf(a)) - Number(yearOf(b)));
}

/**
 * The populations of a level that may be counted, nearest year first; as near, in the order every per-inhabitant view
 * uses (`populationsAt`: residents before people registered). A map of a population counts its own people.
 */
export function populationCandidates(
  datasets: readonly DatasetInfo[],
  countryCode: string,
  level: GeoLevel,
  period: string,
  mapped?: { readonly dataset: DatasetInfo; readonly indicator: IndicatorDefinition } | null,
): PopulationCandidate[] {
  const isMapped = (c: ConceptIndicator) =>
    c.dataset.id === mapped?.dataset.id && c.indicator.id === mapped.indicator.id;
  return populationsAt(datasets, countryCode, level, period)
    .flatMap((source) => {
      const nearest = nearestPeriod(source.dataset.periods, period);
      return nearest === null ? [] : [{ source, distance: yearsApart(nearest, period) }];
    })
    .sort(
      (a, b) => Number(isMapped(b.source)) - Number(isMapped(a.source)) || a.distance - b.distance,
    );
}

/**
 * The population of the year nearest to `period`. A dataset may list a year it holds only for the country, so each
 * candidate's own periods at the level are read before it is taken, and the next one only when it may be nearer. Null
 * when no population has a figure for the places.
 */
export function countedPopulation(
  store: Pick<ObservationStore, 'outline' | 'years'>,
  candidates: readonly PopulationCandidate[],
  level: GeoLevel,
  placeIds: ReadonlySet<string>,
  period: string,
): Observable<CountedPopulation | null> {
  interface Found {
    readonly source: ConceptIndicator;
    readonly period: string;
    readonly distance: number;
  }
  const next = (at: number, best: Found | null): Observable<Found | null> => {
    const candidate = candidates[at];
    if (!candidate || (best && best.distance <= candidate.distance)) {
      return of(best);
    }
    const { source } = candidate;
    return store.outline(source.dataset.id).pipe(
      switchMap((outline) => {
        const own = nearestPeriod(outline.periods(source.indicator.id, level, placeIds), period);
        const found = own && { source, period: own, distance: yearsApart(own, period) };
        return next(at + 1, found && (!best || found.distance < best.distance) ? found : best);
      }),
    );
  };
  return next(0, null).pipe(
    switchMap((found) =>
      found
        ? store.years(found.source.dataset.id, [found.period]).pipe(
            map((index): CountedPopulation | null => {
              const { dataset, indicator } = found.source;
              const values = index.valuesAt(indicator.id, found.period, placeIds);
              return values.size === 0
                ? null
                : {
                    source: found.source,
                    concept: indicator.concept ?? POPULATION_CONCEPTS[0],
                    period: found.period,
                    values,
                    flags: countFlags(values.keys(), (id) =>
                      valueFlag(dataset, index.flag(indicator.id, id, found.period)),
                    ),
                  };
            }),
          )
        : of(null),
    ),
  );
}

/** The flags of some places' values in words, most places first; coverage gaps have a colour of their own. */
export function countFlags(
  ids: Iterable<string>,
  flagOf: (id: string) => ValueFlag | null,
): FlagCount[] {
  const counts = new Map<string, number>();
  for (const id of ids) {
    const flag = flagOf(id);
    if (flag && !flag.coverageGap) {
      counts.set(flag.label, (counts.get(flag.label) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/**
 * The entry whose colour the map draws for a value. Two categories may share a colour (the parties without one of
 * their own), so a category is found by its code.
 */
function entryOf(scale: ColorScale, value: number | undefined, gap: boolean): LegendEntry {
  if (scale.categorical && !gap && value !== undefined) {
    const at = scale.classes.findIndex((c) => c.from === value);
    return at < 0 ? 'noData' : `c${at}`;
  }
  return legendEntryOf(scale, value, gap);
}

/**
 * The places and the people of each colour. Every place of `placeIds` is in exactly one row: a class, "no data" or the
 * coverage gaps; colours without a place are left out.
 */
export function colourShares(
  scale: ColorScale,
  values: ReadonlyMap<string, number>,
  population: ReadonlyMap<string, number>,
  placeIds: ReadonlySet<string>,
): ColourShares {
  const sums = new Map<LegendEntry, { places: number; people: number; seen: number[] }>();
  let people = 0;
  let uncounted = 0;
  for (const id of placeIds) {
    const value = values.get(id);
    const entry = entryOf(scale, value, scale.gap?.ids.has(id) ?? false);
    const sum = sums.get(entry) ?? { places: 0, people: 0, seen: [] };
    if (value !== undefined) {
      sum.seen.push(value);
    }
    const counted = population.get(id);
    sum.places++;
    if (counted === undefined) {
      uncounted++;
    } else {
      sum.people += counted;
      people += counted;
    }
    sums.set(entry, sum);
  }
  const entries: LegendEntry[] = [
    ...scale.classes.map((_, i): LegendEntry => `c${i}`),
    'noData',
    'gap',
  ];
  return {
    places: placeIds.size,
    people,
    uncounted,
    rows: entries.flatMap((entry) => {
      const sum = sums.get(entry);
      if (!sum) {
        return [];
      }
      const range = entry.startsWith('c') ? scale.classes[Number(entry.slice(1))] : null;
      return [
        {
          entry,
          color: range?.color ?? scale.noDataColor,
          range,
          extent:
            range && sum.seen.length > 0
              ? ([Math.min(...sum.seen), Math.max(...sum.seen)] as const)
              : null,
          places: sum.places,
          people: sum.people,
          placeShare: sum.places / placeIds.size,
          peopleShare: people > 0 ? sum.people / people : 0,
        },
      ];
    }),
  };
}

/** Under this difference (1 percentage point) the two bars look the same. */
export const SAME_SHARE = 0.01;

/**
 * The colour that covers more places than people by the most: what looks big on the map and is lived in by few. When none
 * does by 1 point (only the places without a value do), the colour whose two shares differ most; null when none does.
 */
export function widestDifference(shares: ColourShares): ColourRow | null {
  const over = (r: ColourRow) => r.placeShare - r.peopleShare;
  const colours = shares.rows.filter((r) => r.range !== null).sort((a, b) => over(b) - over(a));
  const widest = [colours[0], colours.at(-1)].find((r) => r && Math.abs(over(r)) >= SAME_SHARE);
  return widest ?? null;
}

/**
 * How the values of a change are written: with their sign ("+2.0 days", "−6.5 days"), and none for a change that `format`
 * rounds to zero.
 */
export function signedFormat(format: (value: number) => string): (value: number) => string {
  const zero = format(0);
  return (value) => {
    const size = format(Math.abs(value));
    return size === zero ? size : `${value > 0 ? '+' : '−'}${size}`;
  };
}

/** "35.9 %"; a share that is not nothing (or not everything) never reads as 0 % (or 100 %). */
export function shareText(share: number): string {
  if (share > 0 && share < 0.0005) {
    return `< ${formatPercent(0.001, 1)}`;
  }
  if (share < 1 && share >= 0.9995) {
    return `> ${formatPercent(0.999, 1)}`;
  }
  return formatPercent(share, 1);
}

/** The same population would be counted: nothing to load again. */
function sameRequest(a: PopulationRequest, b: PopulationRequest): boolean {
  const key = (r: PopulationRequest) =>
    [
      r.level,
      yearOf(r.period),
      r.placeIds.size,
      ...r.candidates.map(
        (c) => `${c.source.dataset.id}/${c.source.indicator.id}/${c.source.dataset.version}`,
      ),
    ].join('|');
  return key(a) === key(b);
}

/** The population to ask for: the one asked already while the periods play or when it would be the same. */
export function heldRequest(
  held: PopulationRequest | undefined,
  nearest: PopulationRequest | undefined,
  playing: boolean,
): PopulationRequest | undefined {
  return held && nearest && held.level === nearest.level && (playing || sameRequest(held, nearest))
    ? held
    : nearest;
}

/** "provisional (42), estimated (3)"; null without flags. */
export function flagsText(flags: readonly FlagCount[] | undefined): string | null {
  return flags?.length
    ? flags.map((f) => `${f.label} (${formatNumber(f.count)})`).join(', ')
    : null;
}

/** "Residents, 2021" or "People registered, 2025": whom the source counts, and when. */
export function peopleText({ concept, period }: CountedPopulation): string {
  const year = formatPeriod(period);
  return concept === 'population.domicile'
    ? $localize`:Name of the bar and the column of people counted by their official address (domicile), with the year@@peopleBars.bars.registered:People registered, ${year}:year:`
    : $localize`:Name of the bar and the column of people who usually live in the places, with the year@@peopleBars.bars.residents:Residents, ${year}:year:`;
}

/** Said when the people are of another year than the map; null when they are not. */
export function otherYearText(
  population: CountedPopulation,
  period: string,
  playing: boolean,
): string | null {
  if (yearOf(population.period) === yearOf(period)) {
    return null;
  }
  const year = formatPeriod(population.period);
  return playing
    ? $localize`:While the periods of a map play@@peopleBars.note.playing:While the periods play, the people stay those of ${year}:year:.`
    : $localize`:When the map shows a year without a population figure@@peopleBars.note.otherYear:The map shows ${formatPeriod(period)}:period:. The nearest population figures are from ${year}:year:.`;
}
