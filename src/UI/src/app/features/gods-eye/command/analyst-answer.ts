import { kindLabel, KindOf } from '../../../core/data/indicator-kind';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';
import { listInWords, lowerFirst } from '../../../core/i18n/text';
import { IndicatorDirection, OverlayInfo, SourceInfo } from '../../../interfaces/catalog';
import { rankOrder, rankOrderLabel } from '../../../shared/analytics/insights';
import { CentreRule } from '../../../shared/map/place-centres';
import { NearPoint, periodSpan, rankedPlaces } from './analyst-geometry';
import { afterCount } from './analyst-text';

/**
 * The answers to the command box's analyst questions (wave C, ADR-0075): what is computed in the browser from loaded
 * files (points inside a polygon or a box, straight-line distances, ranks) and the sentence, numbers, notes and
 * "Show on map" of each answer. Pure: `GodsEyeAnalyst` loads the files and names, these functions only read them.
 * Every figure is published or computed here from published data, and says so; a question that cannot be answered
 * says why, never a number.
 */

/** What an answer's "Show on map" button does. */
export type ShowOnMap =
  /** Goes to a place; colours the map by an indicator (at a period) or switches a layer on first. */
  | {
      readonly kind: 'place';
      readonly placeId: string;
      readonly indicatorKey?: string;
      readonly period?: string;
      readonly overlayId?: string;
    }
  /** Switches a layer on (counted in the view). */
  | { readonly kind: 'overlay'; readonly overlayId: string }
  /** Selects a feature and flies to it. */
  | {
      readonly kind: 'feature';
      readonly layerId: string;
      readonly featureId: string;
      readonly position: readonly [number, number];
    };

/** One number of an answer: what it is, its value, and a muted detail (a rank, a distance's basis). */
export interface AnswerRow {
  readonly label: string;
  readonly value: string;
  readonly detail?: string;
}

export interface AnalystAnswer {
  /** False when the question cannot be answered: `sentence` says why. */
  readonly answered: boolean;
  /** The answer in one sentence: said once by the polite region when it is shown. */
  readonly sentence: string;
  readonly rows: readonly AnswerRow[];
  readonly notes: readonly string[];
  readonly sources: readonly SourceInfo[];
  /** The dataset and indicator of the values (the source chip links to them); null for a layer. */
  readonly datasetId: string | null;
  readonly indicatorId: string | null;
  /** "Computed in the browser from …" when a figure is a computation; null for a published value. */
  readonly computed: string | null;
  readonly show: ShowOnMap | null;
}

/** An answer that is a reason (no number). */
export function unanswered(
  why: string,
  sources: readonly SourceInfo[] = [],
  notes: readonly string[] = [],
): AnalystAnswer {
  return {
    answered: false,
    sentence: why,
    rows: [],
    notes,
    sources,
    datasetId: null,
    indicatorId: null,
    computed: null,
    show: null,
  };
}

/** "Computed in the browser from Test statistics and OpenStreetMap." */
export function computedFrom(sources: readonly SourceInfo[]): string {
  const names = listInWords([...new Set(sources.map((s) => s.name))]);
  return $localize`:Under an answer of the command box whose figures were computed on the reader's device; sources are the data sources' names@@analyst.answer.computed:Computed in the browser from ${names}:sources:.`;
}

// ── Answers ──

/** "1 point", "3 points" (ro "1 punct", "3 puncte", "20 de puncte"). */
export function pointCount(n: number): string {
  const count = formatNumber(n);
  switch (pluralCategory(n)) {
    case 'one':
      return $localize`:A count of one map point (a station, a fire) in an answer of the command box@@analyst.answer.pointsOne:${count}:count: point`;
    case 'few':
      return $localize`:A count of a few map points (Romanian 2–19) in an answer of the command box@@analyst.answer.pointsFew:${count}:count: points`;
    default:
      return $localize`:A count of map points in an answer of the command box@@analyst.answer.pointsOther:${count}:count: points`;
  }
}

/** "12.3 km" (ro "12,3 km"). */
export function kmText(km: number): string {
  const n = formatNumber(km, km < 10 ? 1 : 0);
  return $localize`:A straight-line distance in kilometres in an answer of the command box@@analyst.answer.km:${n}:distance: km`;
}

export interface CountInput {
  readonly layer: Pick<OverlayInfo, 'id' | 'title'>;
  readonly count: number;
  readonly unplaced: number;
  /** A place counted by its polygon, by its bounding box (a level read from tiles), or the view. */
  readonly where:
    | {
        readonly kind: 'place';
        readonly id: string;
        readonly name: string;
        readonly byBox: boolean;
      }
    | { readonly kind: 'view' };
  /** The year counted, for a layer shown one year at a time; null for every feature. */
  readonly year: string | null;
  /** The layer's sources, then the boundaries' (polygon or box). */
  readonly sources: readonly SourceInfo[];
  /** The layer was switched on to count it. */
  readonly switchedOn: boolean;
  /** What the layer is known to lack (`map-gaps.ts`); absent for a layer not known to be incomplete. */
  readonly gaps?: string;
}

export function countAnswer(input: CountInput): AnalystAnswer {
  const { layer, where, year } = input;
  const points = pointCount(input.count);
  const sentence =
    where.kind === 'view'
      ? $localize`:Answer of the command box; points is a count (3 points), layer a map layer's title@@analyst.answer.countView:${points}:points: of ${layer.title}:layer: in view.`
      : $localize`:Answer of the command box; points is a count (3 points), layer a map layer's title, place a place's name@@analyst.answer.countPlace:${points}:points: of ${layer.title}:layer: in ${where.name}:place:.`;
  const notes: string[] = input.gaps ? [input.gaps] : [];
  if (where.kind === 'place' && where.byBox) {
    notes.push(
      $localize`:Note of a count in a place whose outline the map draws from tiles; place is its name@@analyst.answer.byBox:Counted inside the rectangle around ${where.name}:place:: the map loads its outline in pieces, so points just outside it may count.`,
    );
  }
  if (where.kind === 'view') {
    notes.push(
      $localize`:Note of a count in the part of the map shown on screen@@analyst.answer.viewBox:Counted inside the rectangle the map shows.`,
    );
  }
  if (year) {
    notes.push(
      $localize`:Note of a count of a layer shown one year at a time; year is the year counted@@analyst.answer.year:Points of ${year}:year: only.`,
    );
  }
  if (input.unplaced > 0) {
    notes.push(unplacedNote(input.unplaced));
  }
  if (input.switchedOn) {
    notes.push(switchedOnNote(layer.title));
  }
  return {
    answered: true,
    sentence,
    rows: [
      {
        label: where.kind === 'view' ? IN_VIEW() : where.name,
        value: formatNumber(input.count),
        detail: year ?? undefined,
      },
    ],
    notes,
    sources: input.sources,
    datasetId: null,
    indicatorId: null,
    computed: computedFrom(input.sources),
    show:
      where.kind === 'view'
        ? { kind: 'overlay', overlayId: layer.id }
        : { kind: 'place', placeId: where.id, overlayId: layer.id },
  };
}

const IN_VIEW = () =>
  $localize`:Row label of a count in the part of the map shown on screen@@analyst.answer.inView:In view`;

function unplacedNote(n: number): string {
  const count = formatNumber(n);
  return $localize`:Note of an answer; count is how many points of the layer have no coordinates@@analyst.answer.unplaced:${count}:count: without coordinates left out.`;
}

function switchedOnNote(title: string): string {
  return $localize`:Note of an answer that switched a map layer on to load it; layer is its title@@analyst.answer.switchedOn:The layer ${title}:layer: was switched on to load it.`;
}

/** A layer the browser cannot count or measure: drawn from map tiles, or not points. */
export function layerNotCounted(
  layer: Pick<OverlayInfo, 'title'>,
  why: 'tiles' | 'notPoints',
  sources: readonly SourceInfo[],
): AnalystAnswer {
  return unanswered(
    why === 'tiles'
      ? $localize`:Answer of the command box for a layer drawn from map tiles; layer is its title@@analyst.answer.tiles:${layer.title}:layer: cannot be counted: the map loads this layer in pieces, so the browser never has all of it.`
      : $localize`:Answer of the command box for a layer of lines or areas; layer is its title@@analyst.answer.notPoints:${layer.title}:layer: has lines or areas: only point layers are counted and measured.`,
    sources,
  );
}

export interface IndicatorInput {
  readonly key: string;
  readonly datasetId: string;
  readonly indicator: { readonly id: string; readonly name: string } & KindOf;
  readonly period: string;
  /** The value as the app prints it (unit, decimals, a category's label). */
  readonly format: (value: number) => string;
  readonly sources: readonly SourceInfo[];
}

export interface RankInput extends IndicatorInput {
  readonly end: 'top' | 'bottom';
  readonly n: number;
  readonly direction: IndicatorDirection | undefined;
  /** The level's name and plural in a sentence ("county", "counties"). */
  readonly place: string;
  readonly places: string;
  /** The ranked values, how many small groups are left out (ADR-0103), and the coverage gaps left out. */
  readonly values: ReadonlyMap<string, number>;
  readonly small?: number;
  readonly gaps: number;
  readonly gapLabels: readonly string[];
  readonly name: (id: string) => string;
}

export function rankAnswer(input: RankInput): AnalystAnswer {
  const { indicator } = input;
  const period = formatPeriod(input.period);
  const list = rankedPlaces(input.values, input.direction, input.end, input.n);
  if (list.length === 0) {
    if (input.small) {
      return unanswered(
        $localize`:Answer of the command box when every place's value is of too few people or firms to be ranked; indicator is its name, places a level's plural, period a period@@smallGroups.analyst.none:The values of ${indicator.name}:indicator: for ${input.places}:places: in ${period}:period: are each about too few people or firms to be ranked.`,
        input.sources,
      );
    }
    return unanswered(
      $localize`:Answer of the command box when no place has a value; indicator is its name, places a level's plural, period a period@@analyst.answer.noValues:No ${input.places}:places: have a value of ${indicator.name}:indicator: in ${period}:period:.`,
      input.sources,
    );
  }
  const k = formatNumber(list.length);
  const places = afterCount(list.length, input.places);
  const order = rankOrderLabel(rankOrder(input.direction));
  const sentence =
    list.length === 1
      ? firstSentence(input, period, order, input.name(list[0].id))
      : input.end === 'top'
        ? $localize`:Answer of the command box listing the first places of a ranking; count is how many, places a level's plural, order best or highest@@analyst.answer.top:The first ${k}:count: ${places}:places: by ${indicator.name}:indicator:, ${period}:period: (rank 1 = ${order}:order:): ${listInWords(list.map((p) => input.name(p.id)))}:names:.`
        : $localize`:Answer of the command box listing the last places of a ranking, the last first; count is how many, places a level's plural, order best or highest@@analyst.answer.bottom:The last ${k}:count: ${places}:places: by ${indicator.name}:indicator:, ${period}:period: (rank 1 = ${order}:order:): ${listInWords(list.map((p) => input.name(p.id)))}:names:.`;
  const notes = [
    $localize`:Note of a ranking answer; count is how many places have a value, places a level's plural@@analyst.answer.rankedAmong:Ranked among ${formatNumber(input.values.size)}:count: ${afterCount(input.values.size, input.places)}:places: with a value, ties sharing the better rank.`,
  ];
  if (input.gaps > 0) {
    notes.push(gapsNote(input.gaps, input.gapLabels));
  }
  if (input.small) {
    notes.push(
      $localize`:Note of a ranking answer; count is how many places have a share or rate of too few people or firms to be ranked@@smallGroups.analyst.leftOut:Left out, too few people or firms for a fair rank: ${formatNumber(input.small)}:count:.`,
    );
  }
  const kind = kindLabel(indicator);
  if (kind) {
    notes.push(kind);
  }
  return {
    answered: true,
    sentence,
    rows: list.map((p) => ({
      label: input.name(p.id),
      value: input.format(p.value),
      detail: $localize`:Rank of a place in a ranking answer (rank 3)@@analyst.answer.rank:rank ${formatNumber(p.rank)}:rank:`,
    })),
    notes,
    sources: input.sources,
    datasetId: input.datasetId,
    indicatorId: indicator.id,
    computed: computedFrom(input.sources),
    show: { kind: 'place', placeId: list[0].id, indicatorKey: input.key, period: input.period },
  };
}

/** The answer of a ranking that lists one place. */
function firstSentence(input: RankInput, period: string, order: string, name: string): string {
  return input.end === 'top'
    ? $localize`:Answer of the command box naming the first place of a ranking; place is a level's name (county), order best or highest@@analyst.answer.topOne:The first ${input.place}:place: by ${input.indicator.name}:indicator:, ${period}:period: (rank 1 = ${order}:order:): ${name}:name:.`
    : $localize`:Answer of the command box naming the last place of a ranking; place is a level's name (county), order best or highest@@analyst.answer.bottomOne:The last ${input.place}:place: by ${input.indicator.name}:indicator:, ${period}:period: (rank 1 = ${order}:order:): ${name}:name:.`;
}

function gapsNote(n: number, labels: readonly string[]): string {
  const count = formatNumber(n);
  const why = labels.join('; ');
  return why
    ? $localize`:Note of an answer; count is how many places hold a coverage gap, why the gap's label (none mapped in OpenStreetMap)@@analyst.answer.gapsWhy:Left out, data missing at the source: ${count}:count: (${why}:why:).`
    : $localize`:Note of an answer; count is how many places hold a coverage gap@@analyst.answer.gaps:Left out, data missing at the source: ${count}:count:.`;
}

/** An indicator places are never ranked by (sensitive or categorical, ADR-0048): why. */
export function notRanked(
  indicator: { readonly name: string },
  why: string | null,
  sources: readonly SourceInfo[],
): AnalystAnswer {
  const sentence = $localize`:Answer of the command box for an indicator the app never ranks (sensitive or categorical data); indicator is its name@@analyst.answer.notRanked:${indicator.name}:indicator: is not ranked.`;
  return unanswered(sentence, sources, why ? [why] : []);
}

export interface ValueInput extends IndicatorInput {
  readonly place: { readonly id: string; readonly name: string };
  readonly value: number | undefined;
  /** The value's flag in words ("provisional"), or null. */
  readonly flag: string | null;
}

export function valueAnswer(input: ValueInput): AnalystAnswer {
  const { indicator, place } = input;
  const period = formatPeriod(input.period);
  if (input.value === undefined) {
    return unanswered(
      $localize`:Answer of the command box when a place has no value; place is its name, indicator the indicator's name, period a period@@analyst.answer.noValue:${place.name}:place: has no value of ${indicator.name}:indicator: in ${period}:period:.`,
      input.sources,
    );
  }
  const value = input.format(input.value);
  const notes = [input.flag, kindLabel(indicator)].filter((n): n is string => !!n);
  return {
    answered: true,
    sentence: $localize`:Answer of the command box with a published value; indicator is its name, place a place's name, period a period, value the value with its unit@@analyst.answer.value:${indicator.name}:indicator: of ${place.name}:place:, ${period}:period:: ${value}:value:.`,
    rows: [{ label: place.name, value, detail: period }],
    notes,
    sources: input.sources,
    datasetId: input.datasetId,
    indicatorId: indicator.id,
    computed: null,
    show: { kind: 'place', placeId: place.id, indicatorKey: input.key, period: input.period },
  };
}

export interface CompareInput extends IndicatorInput {
  readonly places: readonly [ComparePlace, ComparePlace];
  /** The difference as the app prints it; null when values are not compared by a difference (categories). */
  readonly difference: ((value: number) => string) | null;
}

export interface ComparePlace {
  readonly id: string;
  readonly name: string;
  readonly value: number | undefined;
  readonly flag: string | null;
}

export function compareAnswer(input: CompareInput): AnalystAnswer {
  const { indicator } = input;
  const period = formatPeriod(input.period);
  const [a, b] = input.places;
  const shown = (p: ComparePlace) => (p.value === undefined ? NO_VALUE() : input.format(p.value));
  const rows: AnswerRow[] = input.places.map((p) => ({
    label: p.name,
    value: shown(p),
    detail: p.flag ?? undefined,
  }));
  if (a.value === undefined && b.value === undefined) {
    return unanswered(
      $localize`:Answer of the command box when neither place compared has a value; first and second are places' names@@analyst.answer.compareNone:Neither ${a.name}:first: nor ${b.name}:second: has a value of ${indicator.name}:indicator: in ${period}:period:.`,
      input.sources,
    );
  }
  let computed: string | null = null;
  if (input.difference && a.value !== undefined && b.value !== undefined) {
    rows.push({
      label: $localize`:Row of a comparison answer, the first place's value minus the second's@@analyst.answer.difference:Difference`,
      value: input.difference(a.value - b.value),
      detail: `${a.name} − ${b.name}`,
    });
    computed = computedFrom(input.sources);
  }
  const kind = kindLabel(indicator);
  return {
    answered: true,
    sentence: $localize`:Answer of the command box comparing two places; first and second are places' names and their values follow them@@analyst.answer.compare:${indicator.name}:indicator:, ${period}:period:: ${a.name}:first: ${shown(a)}:firstValue:, ${b.name}:second: ${shown(b)}:secondValue:.`,
    rows,
    notes: kind ? [kind] : [],
    sources: input.sources,
    datasetId: input.datasetId,
    indicatorId: indicator.id,
    computed,
    show: { kind: 'place', placeId: a.id, indicatorKey: input.key, period: input.period },
  };
}

const NO_VALUE = () =>
  $localize`:A place without a value in a comparison answer@@analyst.answer.none:no value`;

export interface NearestInput {
  readonly layer: Pick<OverlayInfo, 'id' | 'title'>;
  /** Measured from a place's centre (`levelCentres`' rule for its level) or the view's. */
  readonly from:
    | {
        readonly kind: 'place';
        readonly name: string;
        readonly how: CentreRule;
      }
    | { readonly kind: 'view' };
  readonly points: readonly NearPoint[];
  readonly unplaced: number;
  readonly year: string | null;
  readonly sources: readonly SourceInfo[];
  readonly switchedOn: boolean;
  /** What the layer is known to lack (`map-gaps.ts`); absent for a layer not known to be incomplete. */
  readonly gaps?: string;
}

/**
 * No distance: the layer has no point in the place, but another source counts some there, so the nearest point on the map
 * is surely not the nearest one. Its counts are the answer's rows.
 */
export function nearestUnknown(input: {
  readonly layer: Pick<OverlayInfo, 'title'>;
  readonly place: string;
  /** Who counts what there, in the country's words. */
  readonly missing: string;
  readonly gaps: string;
  readonly counts: readonly AnswerRow[];
  readonly sources: readonly SourceInfo[];
  readonly switchedOn: boolean;
}): AnalystAnswer {
  const { layer, place, missing } = input;
  return {
    ...unanswered(
      $localize`:Answer of the command box when a distance would be wrong, because the map lacks points in the place asked about; layer is a map layer's title, place a place's name, why a sentence@@analyst.answer.nearestUnknown:We cannot say which point of ${layer.title}:layer: is nearest to ${place}:place:. ${missing}:why:`,
      input.sources,
      [input.gaps, ...(input.switchedOn ? [switchedOnNote(layer.title)] : [])],
    ),
    rows: input.counts,
  };
}

export function nearestAnswer(input: NearestInput): AnalystAnswer {
  const { layer, from } = input;
  const first = input.points[0];
  const fromText =
    from.kind === 'view'
      ? $localize`:The point distances are measured from in a nearest answer, the middle of the map shown@@analyst.answer.fromView:the centre of the view`
      : from.name;
  if (!first) {
    return unanswered(
      $localize`:Answer of the command box when a layer has no point with coordinates; layer is its title@@analyst.answer.noPoints:${layer.title}:layer: has no point with coordinates.`,
      input.sources,
    );
  }
  const distance = kmText(first.km);
  const notes = [
    ...(input.gaps ? [input.gaps] : []),
    from.kind === 'view'
      ? $localize`:Note of a nearest answer measured from the middle of the map shown@@analyst.answer.straightView:Straight-line distances from the centre of the view.`
      : from.how === 'people'
        ? $localize`:Note of a nearest answer measured from where the people of a place live; place is its name@@findNear.analyst.straightPeople:Straight-line distances from where people live in ${from.name}:place:: the inhabited square kilometre closest, on average, to all its residents, from the census population grid.`
        : from.how === 'area'
          ? $localize`:Note of a nearest answer measured from a place's centroid; place is its name@@analyst.answer.straightCentroid:Straight-line distances from the middle of the area of ${from.name}:place:.`
          : $localize`:Note of a nearest answer measured from the middle of a place's bounding box (its outline is drawn from map tiles); place is its name@@analyst.answer.straightBox:Straight-line distances from the centre of the rectangle around ${from.name}:place: (the map loads its outline in pieces).`,
  ];
  if (input.year) {
    notes.push(
      $localize`:Note of a nearest answer for a layer shown one year at a time; year is the year searched@@analyst.answer.nearestYear:Points of ${input.year}:year: only.`,
    );
  }
  if (input.unplaced > 0) {
    notes.push(unplacedNote(input.unplaced));
  }
  if (input.switchedOn) {
    notes.push(switchedOnNote(layer.title));
  }
  return {
    answered: true,
    sentence: input.gaps
      ? $localize`:Answer of the command box naming the nearest point of a layer known to lack some places; layer is its title, from a place or the centre of the view, name the point's name, distance in km@@analyst.answer.nearestOnMap:On the map, the nearest point of ${layer.title}:layer: to ${fromText}:from: is ${first.name}:name:, ${distance}:distance: in a straight line; there may be a nearer one the map does not show.`
      : $localize`:Answer of the command box naming the nearest point; layer is a map layer's title, from a place or the centre of the view, name the point's name, distance in km@@analyst.answer.nearest:The nearest point of ${layer.title}:layer: to ${fromText}:from: is ${first.name}:name:, ${distance}:distance: in a straight line.`,
    rows: input.points.map((p) => ({ label: p.name, value: kmText(p.km) })),
    notes,
    sources: input.sources,
    datasetId: null,
    indicatorId: null,
    computed: computedFrom(input.sources),
    show: { kind: 'feature', layerId: layer.id, featureId: first.id, position: first.position },
  };
}

/** Why a question about a year cannot be answered: the year is not among the periods. */
export function noPeriod(
  name: string,
  year: string,
  periods: readonly string[],
  sources: readonly SourceInfo[],
): AnalystAnswer {
  return periods.length > 0
    ? unanswered(
        $localize`:Answer of the command box when the year asked has no values; name is an indicator or layer, span the periods it has (2019–2024)@@analyst.answer.noYear:${name}:name: has no values in ${year}:year:; it has ${periodSpan(periods)}:span:.`,
        sources,
      )
    : unanswered(
        $localize`:Answer of the command box when an indicator has no period at the level asked; name is the indicator@@analyst.answer.noPeriods:${name}:name: has no values here.`,
        sources,
      );
}

/** Why a layer cannot be counted in the year asked: not one of its years, or not of the one date it holds. */
export function layerYearProblem(
  layer: Pick<OverlayInfo, 'title' | 'period'>,
  year: string | null,
  years: readonly string[],
  sources: readonly SourceInfo[],
): AnalystAnswer | null {
  if (!year || years.includes(year) || (years.length === 0 && layer.period.includes(year))) {
    return null;
  }
  return years.length > 0
    ? noPeriod(layer.title, year, years, sources)
    : unanswered(
        $localize`:Answer of the command box when a map layer without years is asked about a year; layer is its title, year the year asked, date the date or period of its data@@analyst.answer.layerNoYears:${layer.title}:layer: cannot be counted in ${year}:year:. Its only data: ${layer.period}:date:.`,
        sources,
      );
}

/** An indicator not published at the place's or the asked level. */
export function notAtLevel(
  indicator: string,
  level: string,
  levels: readonly string[],
  sources: readonly SourceInfo[],
): AnalystAnswer {
  const published = listInWords(levels.map(lowerFirst));
  return unanswered(
    $localize`:Answer of the command box when an indicator is not published at a level; level and levels are lower-case level names@@analyst.answer.notAtLevel:${indicator}:indicator: is not published by ${lowerFirst(level)}:level:; it is published by ${published}:levels:.`,
    sources,
  );
}

/** The map has not reported its view yet (a question about the view, before the map loaded). */
export function noView(): AnalystAnswer {
  return unanswered(
    $localize`:Answer of the command box when the map has not reported what it shows yet@@analyst.answer.noView:The map is not ready yet; try again in a moment.`,
  );
}

/** A file could not be loaded. */
export function loadFailed(): AnalystAnswer {
  return unanswered(
    $localize`:Answer of the command box when a data file could not be loaded@@analyst.answer.failed:The data could not be loaded. Check the connection and ask again.`,
  );
}
