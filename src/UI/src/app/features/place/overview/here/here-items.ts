import { IconName, isIconName } from '../../../../core/config/icons.constants';
import { formatNumber, formatPeriod, formatValue } from '../../../../core/i18n/format';
import { WrittenFigure, WrittenView } from '../../../../core/stores/country-content';
import { DatasetInfo, IndicatorDefinition, IndicatorRef } from '../../../../interfaces/catalog';
import { PlaceArtifact } from '../../../../interfaces/place';
import { ValueFlag, valueFlag } from '../../../../shared/analytics/flags';

/**
 * "What is here" (view `what-is-here`, ADR-0104): the list of things counted in a place, as plain data. The card on the
 * Overview and the printable sheet read the same list. Every number is a published one; the words about who counts what,
 * and what a 0 or a missing value means, come from the country's content.
 */

/** A value may be this many years behind its dataset's newest and still be today's; an older one is only named. */
export const MAX_YEARS_BEHIND = 1;

/** `value`: counted, above 0. `zero`: the source says 0. `none`: the source gives no figure for today. */
export type HereState = 'value' | 'zero' | 'none';

export interface HereItem {
  readonly id: string;
  readonly icon: IconName;
  readonly label: string;
  readonly state: HereState;
  /** "4", "80.3 km", "0", "not listed". */
  readonly value: string;
  /** The value's period; for `none` the newest one of the dataset, which does not list the place. */
  readonly period: string;
  /** Who counts it, in a word or two ("" when the content does not say). */
  readonly by: string;
  /** What is counted, or what the 0 or the missing value means. */
  readonly note: string;
  /** Other published figures that keep a 0 or a missing value from being misread. */
  readonly more: readonly string[];
  readonly flag: ValueFlag | null;
  /** The indicator it links to. */
  readonly ref: IndicatorRef;
  /** The place's file has the dataset, so the place's page shows it on its category's tab. */
  readonly onPage: boolean;
  readonly sourceIds: readonly string[];
  /** The map layers that show where they are; none when the content names none or nothing is counted. */
  readonly layers: readonly string[];
}

type PlaceValues = Pick<PlaceArtifact, 'datasets'>;

export interface Reading {
  readonly value: number;
  readonly period: string;
  readonly flag: ValueFlag | null;
}

/** One indicator of a figure with everything the place's file says about it. */
export interface Series {
  readonly dataset: DatasetInfo;
  readonly indicator: IndicatorDefinition;
  readonly readings: readonly Reading[];
}

/** An indicator's readings in the place's file, oldest first, without coverage gaps; null when the catalog lacks it. */
export function seriesOf(
  ref: IndicatorRef,
  file: PlaceValues,
  datasets: readonly DatasetInfo[],
): Series | null {
  const dataset = datasets.find((d) => d.id === ref.datasetId);
  const indicator = dataset?.indicators.find((i) => i.id === ref.indicatorId);
  if (!dataset || !indicator) {
    return null;
  }
  const own = file.datasets.find((d) => d.id === ref.datasetId);
  const values = own?.indicators.find((i) => i.id === ref.indicatorId);
  const readings = (own?.periods ?? []).flatMap((period, i): Reading[] => {
    const value = values?.values[i];
    const flag = valueFlag(dataset, values?.flags?.[i]);
    // A coverage gap is no measurement (ADR-0027): the source did not count here.
    return typeof value === 'number' && !flag?.coverageGap ? [{ value, period, flag }] : [];
  });
  return { dataset, indicator, readings };
}

/** The newest reading when it is recent enough to say what is here today. */
export function current({ dataset, readings }: Series): Reading | null {
  const last = readings.at(-1);
  const newest = dataset.periods.at(-1);
  return last && newest && year(newest) - year(last.period) <= MAX_YEARS_BEHIND ? last : null;
}

/** The year a period starts in: 2026 of "2026", "2026-06" and "2026-2027". */
function year(period: string): number {
  return Number.parseInt(period, 10);
}

/** A 0 is written without decimals: "0 km". */
function withUnit(value: number, { unit, decimals }: IndicatorDefinition): string {
  return formatValue(value, unit, Number.isInteger(value) ? 0 : decimals);
}

/** The value in words. A whole count alone needs no unit: the item's label names what is counted. */
function valueText(value: number, series: Series, alone: boolean): string {
  return alone && series.indicator.decimals === 0
    ? formatNumber(value)
    : withUnit(value, series.indicator);
}

function notListed(): string {
  return $localize`:In the list of what is in a place, in the place of a number, when the source has no figure for the place@@placeHere.value.notListed:not listed`;
}

/** What else is published about a 0 or a missing value: the last figure before it, and the figures grouped with it. */
function moreAbout(
  state: 'zero' | 'none',
  series: Series,
  alone: boolean,
  related: readonly WrittenFigure[],
  file: PlaceValues,
  datasets: readonly DatasetInfo[],
): string[] {
  const more: string[] = [];
  const last = series.readings.filter((r) => state === 'none' || r.value > 0).at(-1);
  if (last) {
    const value = valueText(last.value, series, alone);
    const period = formatPeriod(last.period);
    more.push(
      state === 'zero'
        ? $localize`:Under a 0 in the list of what is in a place, the last published figure above 0 with its year@@placeHere.more.lastAboveZero:Last figure above 0: ${value}:value: (${period}:period:).`
        : $localize`:Under a missing value in the list of what is in a place, the last figure the source gave, years ago@@placeHere.more.lastListed:Last figure given: ${value}:value: (${period}:period:).`,
    );
  }
  for (const figure of related) {
    const other = seriesOf(figure.refs[0], file, datasets);
    const now = other && current(other);
    const words = figure.text('also');
    if (now && now.value > 0 && words) {
      more.push(`${words}: ${withUnit(now.value, other.indicator)} (${formatPeriod(now.period)}).`);
    }
  }
  return more;
}

/**
 * The items for a place, in the content's order. A figure whose `group` is another figure's id is no item of its own: it
 * is named under that item when the item is 0 or missing. An item whose dataset is not in the catalog is left out.
 */
export function hereItems(
  view: WrittenView | undefined,
  file: PlaceValues | null | undefined,
  datasets: readonly DatasetInfo[],
): HereItem[] {
  if (!view || !file) {
    return [];
  }
  const ids = new Set(view.figures.map((f) => f.id));
  const isRelated = (f: WrittenFigure) => !!f.group && f.group !== f.id && ids.has(f.group);
  return view.figures
    .filter((f) => !isRelated(f))
    .flatMap((figure): HereItem[] => {
      const all = figure.refs.map((ref) => seriesOf(ref, file, datasets));
      const first = all[0];
      if (!first) {
        return [];
      }
      const alone = figure.refs.length === 1;
      const now = current(first);
      const shown = all.flatMap((series) => {
        const reading = series && current(series);
        return series && reading ? [{ series, reading }] : [];
      });
      const state: HereState = !now
        ? 'none'
        : shown.every((s) => s.reading.value === 0)
          ? 'zero'
          : 'value';
      const value =
        state === 'none'
          ? notListed()
          : (state === 'zero' ? shown.slice(0, 1) : shown)
              .map((s) => valueText(s.reading.value, s.series, alone))
              .join(' · ');
      return [
        {
          id: figure.id,
          icon: figure.icon && isIconName(figure.icon) ? figure.icon : 'info',
          label: figure.label ?? first.indicator.name,
          state,
          value,
          period: formatPeriod(now?.period ?? first.dataset.periods.at(-1)),
          by: figure.text('by'),
          note: figure.text(state === 'value' ? 'note' : state),
          more:
            state === 'value'
              ? []
              : moreAbout(
                  state,
                  first,
                  alone,
                  view.figures.filter((f) => isRelated(f) && f.group === figure.id),
                  file,
                  datasets,
                ),
          flag: shown.find((s) => s.reading.flag)?.reading.flag ?? null,
          ref: { datasetId: first.dataset.id, indicatorId: first.indicator.id },
          onPage: file.datasets.some((d) => d.id === first.dataset.id),
          sourceIds: first.dataset.sourceIds,
          layers: state === 'value' ? (figure.layers ?? []) : [],
        },
      ];
    });
}
