import { formatValue } from '../../../core/i18n/format';
import { WrittenFigure, WrittenView } from '../../../core/stores/country-content';
import { DatasetInfo, SourceInfo } from '../../../interfaces/catalog';
import { PlaceArtifact } from '../../../interfaces/place';
import { withFlag } from '../../../shared/analytics/flags';
import {
  CountOf,
  countsBehind,
  PooledCount,
  pooledCounts,
} from '../../../shared/analytics/small-groups';
import { current, Reading, Series, seriesOf } from '../overview/here/here-items';
import { namesYears, sourcesOfYears } from '../source-years';
import {
  ageFigures,
  childrenAndOlderAt,
  Jump,
  largestRise,
  totalAt,
} from '../views/generations/generations';

/**
 * The numbers of the printed page about a place (view `one-page`, ADR-0104), from the place's own file: published values,
 * and sums, differences and shares of them. The content's figures by `group`: `people` (registered people a year), `births`,
 * `deaths`, `exam` (a share with its two counts) and `more` (shown as it is). See README.md.
 */

type PlaceData = Pick<PlaceArtifact, 'datasets'>;
type Datasets = readonly DatasetInfo[];

/** What a part of the page used, for the list of sources at its end. */
export interface Used {
  readonly datasetId: string;
  readonly periods: readonly string[];
}

export interface YearCount {
  readonly year: number;
  readonly value: number;
}

export interface RegisteredPeople {
  /** One count a year, oldest first, of the area the latest figure describes. */
  readonly years: readonly YearCount[];
  /** The latest count when it is recent and has no flag: only then is it put in a sentence. */
  readonly now: YearCount | null;
  /** The first year of the source's own table; a place can start later. */
  readonly tableStart: number;
  /** The fall the years before it were left out for: the place may have been larger. */
  readonly cut: Jump | null;
  readonly rise: Jump | null;
  /** 1 = the most people; null where places are not ranked (the country). */
  readonly rank: { readonly rank: number; readonly of: number } | null;
  readonly used: Used;
}

export interface AgesAt {
  readonly year: number;
  readonly children: number;
  readonly adults: number;
  readonly older: number;
}

export interface Ages {
  /** Null when the place has one year only. */
  readonly first: AgesAt | null;
  readonly last: AgesAt;
  readonly used: Used;
}

export interface ExamResult {
  readonly id: string;
  readonly label: string;
  readonly figure: WrittenFigure;
  readonly period: string;
  readonly counts: CountOf;
  /** The published share, as the counts give it. */
  readonly value: number;
  readonly small: boolean;
  /** What the catalog says of a small group's value; '' for a large one. */
  readonly smallNote: string;
  /** For a small group: the last three years added up, when every one has both counts. */
  readonly pooled: PooledCount | null;
  /** The whole country's share in the same year; null on the country's own page. */
  readonly country: number | null;
  readonly series: Series;
  readonly used: Used;
}

export interface MoreRow {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly period: string;
  readonly used: Used;
}

const figuresOf = (view: WrittenView, ...groups: string[]) =>
  view.figures.filter((f) => f.group && groups.includes(f.group));

/** The place's ages view and its age groups, or null where the country or the place has none. */
function ageGroups(ages: WrittenView | undefined, file: PlaceData, datasets: Datasets) {
  const figures = ages && ageFigures(ages, file, datasets);
  return figures && figures.years.length > 0 ? figures : null;
}

/** The registered people a year; null without a figure. `ages` is the generations view: it tells a split place. */
export function registeredPeople(
  view: WrittenView,
  ages: WrittenView | undefined,
  file: PlaceData,
  datasets: Datasets,
): RegisteredPeople | null {
  const ref = figuresOf(view, 'people')[0]?.refs[0];
  const series = ref && seriesOf(ref, file, datasets);
  if (!series) {
    return null;
  }
  const groups = ageGroups(ages, file, datasets);
  const cut = groups?.cut ?? null;
  const all = series.readings.filter((r) => /^\d{4}$/.test(r.period));
  const lastBreak = all.filter((r) => r.flag?.seriesBreak).at(-1);
  const start = Math.max(cut?.toYear ?? 0, Number(lastBreak?.period ?? 0));
  const kept = all.filter((r) => Number(r.period) >= start);
  if (kept.length === 0) {
    return null;
  }
  const latest = current(series);
  const count = (r: Reading): YearCount => ({ year: Number(r.period), value: r.value });
  const own = file.datasets
    .find((d) => d.id === ref.datasetId)
    ?.indicators.find((i) => i.id === ref.indicatorId)?.latest;
  return {
    years: kept.map(count),
    now: latest && !latest.flag ? count(latest) : null,
    tableStart: Number(series.dataset.periods[0]),
    cut,
    rise: groups && largestRise(groups),
    rank:
      typeof own?.rank === 'number' && own.of > 1 && own.period === latest?.period
        ? { rank: own.rank, of: own.of }
        : null,
    used: { datasetId: ref.datasetId, periods: kept.map((r) => r.period) },
  };
}

/** Children up to 14, people of 15 to 64 and of 65 and over, in the first and the last year of the place's area. */
export function agesOf(
  ages: WrittenView | undefined,
  file: PlaceData,
  datasets: Datasets,
): Ages | null {
  const groups = ageGroups(ages, file, datasets);
  if (!ages || !groups) {
    return null;
  }
  const { bands, years } = groups;
  const at = (year: number): AgesAt => {
    const { children, older } = childrenAndOlderAt(bands, year);
    return { year, children, older, adults: totalAt(bands, year) - children - older };
  };
  const first = years[0];
  const last = years[years.length - 1];
  const datasetId = ages.figures.find((f) => f.group === 'age')?.refs[0].datasetId ?? '';
  return {
    first: first === last ? null : at(first),
    last: at(last),
    used: { datasetId, periods: [...new Set([first, last])].map(String) },
  };
}

/** The exams with a recent result and both its counts (ADR-0103), in the content's order. */
export function examResults(
  view: WrittenView,
  file: PlaceData,
  datasets: Datasets,
  isCountry: boolean,
): ExamResult[] {
  return figuresOf(view, 'exam').flatMap((figure): ExamResult[] => {
    const series = seriesOf(figure.refs[0], file, datasets);
    const now = series && current(series);
    const counts = now && countsBehind(file, series.indicator, now.period);
    if (!counts) {
      return [];
    }
    const { indicator, dataset } = series;
    const small = !!now.flag?.smallGroup;
    const latest = file.datasets
      .find((d) => d.id === dataset.id)
      ?.indicators.find((i) => i.id === indicator.id)?.latest;
    const pooled = small ? pooledCounts(file, indicator, now.period) : null;
    return [
      {
        id: figure.id,
        label: figure.label ?? indicator.name,
        figure,
        period: now.period,
        counts,
        value: now.value,
        small,
        smallNote: small ? (now.flag?.label ?? '') : '',
        pooled,
        country:
          !isCountry && !small && latest?.period === now.period && !latest.countryFlag
            ? (latest.countryValue ?? null)
            : null,
        series,
        used: {
          datasetId: dataset.id,
          periods: pooled ? [pooled.from, now.period] : [now.period],
        },
      },
    ];
  });
}

/** A figure's recent value without a flag, for a sentence; null otherwise. */
export function plainReading(
  view: WrittenView,
  group: string,
  file: PlaceData,
  datasets: Datasets,
): Reading | null {
  const figure = figuresOf(view, group)[0];
  const series = figure && seriesOf(figure.refs[0], file, datasets);
  const now = series && current(series);
  return now && !now.flag ? now : null;
}

/** The latest published value of the figures of these groups, each with its year and its flag in words; those with none are left out. */
export function moreRows(
  view: WrittenView,
  groups: readonly string[],
  file: PlaceData,
  datasets: Datasets,
): MoreRow[] {
  return figuresOf(view, ...groups).flatMap((figure): MoreRow[] => {
    const series = seriesOf(figure.refs[0], file, datasets);
    const now = series && current(series);
    return now
      ? [
          {
            id: figure.id,
            label: figure.label ?? series.indicator.name,
            value: withFlag(
              formatValue(now.value, series.indicator.unit, series.indicator.decimals),
              now.flag,
            ),
            period: now.period,
            used: { datasetId: series.dataset.id, periods: [now.period] },
          },
        ]
      : [];
  });
}

export interface SourceYears {
  readonly sourceId: string;
  /** "2026" or "1992–2026": from the first to the last year used on the page. */
  readonly years: string;
}

/** Every source of what the page used, once, with the years its figures are of. */
export function sourcesUsed(
  used: readonly Used[],
  datasets: Datasets,
  sources: (ids: readonly string[]) => readonly SourceInfo[],
): SourceYears[] {
  const years = new Map<string, number[]>();
  for (const { datasetId, periods } of used) {
    // A school or timetable year ("2026-2027") counts with the year it starts in.
    const own = periods.map((p) => Number.parseInt(p, 10)).filter((y) => !Number.isNaN(y));
    const all = sources(datasets.find((d) => d.id === datasetId)?.sourceIds ?? []);
    for (const { id } of sourcesOfYears(all, own)) {
      years.set(id, [...(years.get(id) ?? []), ...own]);
    }
  }
  return [...years].map(([sourceId, all]) => {
    const from = Math.min(...all);
    const to = Math.max(...all);
    return { sourceId, years: all.length === 0 ? '' : from === to ? `${to}` : `${from}–${to}` };
  });
}

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * A source's attribution, its licence when the attribution does not name it already (by its id, or in the words after the
 * last ";" of its name), and the years used. Where the
 * attribution says itself which years it is for ("1999–2014"), ours would contradict it.
 */
export function creditText(
  { attribution, licence }: Pick<SourceInfo, 'attribution' | 'licence'>,
  years: string,
): string {
  const words = [licence.id, licence.name.split(';').at(-1) ?? licence.name];
  const named = words.some((w) => letters(attribution).includes(letters(w)));
  const dated = namesYears(attribution);
  return [attribution, named ? '' : licence.name, dated ? '' : years].filter((t) => t).join(' · ');
}
