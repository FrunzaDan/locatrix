import { WrittenFigure, WrittenView } from '../../../../core/stores/country-content';
import { DatasetInfo } from '../../../../interfaces/catalog';
import { PlaceArtifact } from '../../../../interfaces/place';
import { ValueFlag, valueFlag } from '../../../../shared/analytics/flags';
import { SMALL_GROUP } from '../../../../shared/analytics/small-groups';

/**
 * The numbers of "Your generation here" (ADR-0104), from the place's own file: everything here is a published count or a sum
 * or difference of published counts. The country's content says which indicator counts which ages (figures of group `age`
 * with `from` and `to`; the last has no `to`) and which counts births (group `births`; `number` is the age children start
 * school at). Ages are completed years on 1 January, so whoever is aged `a` in year `y` was born in the year `y − 1 − a`.
 */

/**
 * A one-year fall of the number registered this large, to fewer people than ever before, means the figures may describe a
 * larger area before it. (A place many people registered in and then left the registers of falls to more than it began with.)
 */
export const TERRITORY_FALL = 0.07;
/** A one-year rise this large is told to the reader beside the generation's line. */
export const LARGE_RISE = 0.2;
/** Below this many people a yearly change is chance: no fall and no rise is read from it. */
const LEAST_JUMP = 100;
/** The oldest age a reader is offered at the latest year. */
const OLDEST_OFFERED = 94;
/** The ages of the last group that is still childhood: the year a generation's sentence starts from. */
const CHILDHOOD_END = 14;
/** The age the older people's sum starts at. */
const OLDER_FROM = 65;
/** How many years back the second comparison of the age chart goes. */
const NEARER_YEARS = 15;

/** The address's name for the generation picked: a five-year group ("1996-2000"), never one birth year. */
export const BORN_PARAM = 'born';

type PlaceData = Pick<PlaceArtifact, 'datasets'>;
type Datasets = readonly Pick<DatasetInfo, 'id' | 'flags'>[];

export interface Count {
  readonly value: number;
  readonly flag: ValueFlag | null;
}

/** The people of one age group, per year; a year without a value is not there. */
export interface AgeBand {
  readonly from: number;
  /** Null for the open group ("85 and over"). */
  readonly to: number | null;
  readonly counts: ReadonlyMap<number, Count>;
}

/** A change of the number of people registered between two 1 Januaries, all ages together. */
export interface Jump {
  readonly fromYear: number;
  readonly toYear: number;
  readonly before: number;
  readonly after: number;
}

export interface GenerationPoint extends Count {
  readonly year: number;
  readonly from: number;
  readonly to: number;
}

/** Everyone born in the same five years. */
export interface Generation {
  /** "1996-2000": its name in the address. */
  readonly id: string;
  readonly bornFrom: number;
  readonly bornTo: number;
  /** The years whose age groups hold exactly this generation, oldest first. */
  readonly points: readonly GenerationPoint[];
  /** Whether it is in the open group by the latest year, so its line stops earlier. */
  readonly endsEarly: boolean;
}

export interface GenerationComparison {
  readonly then: GenerationPoint;
  readonly now: GenerationPoint;
  /** The earlier point is of childhood (up to 14). */
  readonly childhood: boolean;
  /** Either count is below {@link SMALL_GROUP}: the numbers are shown, never compared in words. */
  readonly small: boolean;
}

/** The place's age groups as the figures show them, ready for every part of the view. */
export interface AgeFigures {
  readonly bands: readonly AgeBand[];
  /** The years every group has a count for and that describe the same area, oldest first. */
  readonly years: readonly number[];
  /** The fall that the earlier years were left out for. */
  readonly cut: Jump | null;
}

/** An indicator's counts of the place, per year; a coverage gap is no count. */
function countsOf(
  figure: WrittenFigure,
  file: PlaceData,
  datasets: Datasets,
): ReadonlyMap<number, Count> {
  const ref = figure.refs[0];
  const own = file.datasets.find((d) => d.id === ref.datasetId);
  const indicator = own?.indicators.find((i) => i.id === ref.indicatorId);
  const info = datasets.find((d) => d.id === ref.datasetId);
  return new Map(
    (own?.periods ?? []).flatMap((period, i) => {
      const value = indicator?.values[i];
      const flag = valueFlag(info, indicator?.flags?.[i]);
      return typeof value === 'number' && !flag?.coverageGap && /^\d{4}$/.test(period)
        ? [[Number(period), { value, flag }] as const]
        : [];
    }),
  );
}

/** The age groups of the place, youngest first. */
export function ageFigures(view: WrittenView, file: PlaceData, datasets: Datasets): AgeFigures {
  const bands = view.figures
    .filter((f) => f.group === 'age')
    .map((f) => ({ from: f.from ?? 0, to: f.to ?? null, counts: countsOf(f, file, datasets) }))
    .sort((a, b) => a.from - b.from);
  const complete = [...(bands[0]?.counts.keys() ?? [])]
    .filter((year) => bands.every((b) => b.counts.has(year)))
    .sort((a, b) => a - b);
  const lowestBefore = (year: number) =>
    Math.min(...complete.filter((y) => y < year).map((y) => totalAt(bands, y)));
  const falls = jumps(bands, complete).filter(
    (j) =>
      j.before - j.after >= Math.max(LEAST_JUMP, j.before * TERRITORY_FALL) &&
      j.after < lowestBefore(j.toYear),
  );
  const cut = falls.at(-1) ?? null;
  const breaks = complete.filter((y) => bands.some((b) => b.counts.get(y)?.flag?.seriesBreak));
  const start = Math.max(cut?.toYear ?? -Infinity, breaks.at(-1) ?? -Infinity);
  return { bands, years: complete.filter((y) => y >= start), cut };
}

/** Everyone registered in a year, all ages. */
export function totalAt(bands: readonly AgeBand[], year: number): number {
  return bands.reduce((sum, b) => sum + (b.counts.get(year)?.value ?? 0), 0);
}

function jumps(bands: readonly AgeBand[], years: readonly number[]): Jump[] {
  return years.slice(1).flatMap((toYear, i) => {
    const fromYear = years[i];
    return toYear - fromYear === 1
      ? [{ fromYear, toYear, before: totalAt(bands, fromYear), after: totalAt(bands, toYear) }]
      : [];
  });
}

/** The largest one-year rise of at least {@link LARGE_RISE}; null when there is none. */
export function largestRise({ bands, years }: AgeFigures): Jump | null {
  const rises = jumps(bands, years).filter(
    (j) => j.after - j.before >= Math.max(LEAST_JUMP, j.before * LARGE_RISE),
  );
  return rises.reduce<Jump | null>(
    (most, j) => (!most || j.after / j.before > most.after / most.before ? j : most),
    null,
  );
}

/**
 * The generations that can be followed, youngest first. A five-year group moves whole into the next one every five years, so
 * only the latest year and every fifth year before it are used; the open last group mixes generations and is not. One needs
 * two years to be followed.
 */
export function generations({ bands, years }: AgeFigures): Generation[] {
  const latest = years.at(-1);
  const closed = bands.flatMap((b) => (b.to === null ? [] : [{ ...b, to: b.to }]));
  const width = closed[0] ? closed[0].to - closed[0].from + 1 : 0;
  if (latest === undefined || width === 0) {
    return [];
  }
  const born = new Map<number, GenerationPoint[]>();
  for (const year of years.filter((y) => (latest - y) % width === 0)) {
    for (const { from, to, counts } of closed.filter((b) => b.to - b.from + 1 === width)) {
      const count = counts.get(year);
      if (count) {
        const bornTo = year - 1 - from;
        born.set(bornTo, [...(born.get(bornTo) ?? []), { ...count, year, from, to }]);
      }
    }
  }
  return [...born]
    .sort(([a], [b]) => b - a)
    .filter(
      ([bornTo, points]) => points.length >= 2 && latest - bornTo + width - 2 <= OLDEST_OFFERED,
    )
    .map(([bornTo, points]) => ({
      id: `${bornTo - width + 1}-${bornTo}`,
      bornFrom: bornTo - width + 1,
      bornTo,
      points,
      endsEarly: points[points.length - 1].year < latest,
    }));
}

/** The one shown before the reader picks: followed from its first years of life for the longest time. */
export function defaultGeneration(all: readonly Generation[]): Generation | undefined {
  return all.filter((g) => g.points[0].from === 0 && !g.endsEarly).at(-1) ?? all[0];
}

/** A generation's latest count beside the one at 10–14, or its earliest when no year shows it at that age. */
export function comparison({ points }: Generation): GenerationComparison {
  const now = points[points.length - 1];
  const then = points.slice(0, -1).find((p) => p.to === CHILDHOOD_END) ?? points[0];
  return {
    then,
    now,
    childhood: then.to <= CHILDHOOD_END,
    small: then.value < SMALL_GROUP || now.value < SMALL_GROUP,
  };
}

/** The earlier years the age chart can be compared with: the first, and one about half a generation ago. */
export function earlierYears({ years }: AgeFigures): number[] {
  const latest = years.at(-1);
  const first = years[0];
  if (latest === undefined || first === latest) {
    return [];
  }
  const nearer = latest - NEARER_YEARS;
  return years.includes(nearer) && nearer !== first ? [first, nearer] : [first];
}

export interface ChildrenAndOlder {
  readonly year: number;
  readonly children: number;
  readonly older: number;
}

/** The children up to 14 and the people of 65 and over in one year: sums of the published groups. */
export function childrenAndOlderAt(bands: readonly AgeBand[], year: number): ChildrenAndOlder {
  return {
    year,
    children: totalAt(
      bands.filter((b) => b.to !== null && b.to <= CHILDHOOD_END),
      year,
    ),
    older: totalAt(
      bands.filter((b) => b.from >= OLDER_FROM),
      year,
    ),
  };
}

/**
 * Children aged 0–14 and people of 65 and over in the first and the last year of the place's figures (the first after a
 * fall that may mean a smaller area: `cut`). Null when the place has fewer than two such years. The printable sheet reads it.
 */
export function childrenAndOlder(
  view: WrittenView,
  file: PlaceData,
  datasets: Datasets,
): {
  readonly first: ChildrenAndOlder;
  readonly last: ChildrenAndOlder;
  readonly cut: Jump | null;
} | null {
  const { bands, years, cut } = ageFigures(view, file, datasets);
  const [first] = years;
  const last = years.at(-1);
  return last === undefined || first === last
    ? null
    : { first: childrenAndOlderAt(bands, first), last: childrenAndOlderAt(bands, last), cut };
}

export interface BirthYear extends Count {
  readonly born: number;
  /** The calendar year these children reach the school age in. */
  readonly turns: number;
}

export interface ChildrenComing {
  readonly schoolAge: number;
  /** The births of the years whose children reach the school age after the latest year of births, oldest first. */
  readonly coming: readonly BirthYear[];
  /** The first and the latest year with births, when both can be compared in words. */
  readonly change: { readonly first: BirthYear; readonly last: BirthYear } | null;
}

/** The children born lately and the year they reach the school age; null without births or a school age. */
export function childrenComing(
  view: WrittenView,
  file: PlaceData,
  datasets: Datasets,
): ChildrenComing | null {
  const figure = view.figures.find((f) => f.group === 'births');
  const schoolAge = figure?.number;
  if (!figure || schoolAge === undefined) {
    return null;
  }
  const all = [...countsOf(figure, file, datasets)]
    .sort(([a], [b]) => a - b)
    .map(([born, count]) => ({ ...count, born, turns: born + schoolAge }));
  const first = all[0];
  const last = all.at(-1);
  if (!last) {
    return null;
  }
  const broken = all.slice(1).some((b) => b.flag?.seriesBreak);
  const comparable =
    first !== last && !broken && first.value >= SMALL_GROUP && last.value >= SMALL_GROUP;
  return {
    schoolAge,
    coming: all.filter((b) => b.turns > last.born),
    change: comparable ? { first, last } : null,
  };
}
