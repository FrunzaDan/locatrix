import { IndicatorDefinition } from '../../interfaces/catalog';

/**
 * Observed or modelled indicators (ADR-0041). A modelled indicator is a projection (a climate scenario): it is never
 * ranked against observations, left out of movers, KPIs and stand-outs, not offered as a % change, and labelled
 * "Modelled (<scenario>)" in words wherever one of its values is shown. Absent `kind` (older catalogs) is observed.
 */
export type KindOf = Pick<IndicatorDefinition, 'kind' | 'scenario'>;

/** True for a projection. */
export function isModelled(indicator: KindOf | null | undefined): boolean {
  return indicator?.kind === 'modelled';
}

/** "Modelled (RCP4.5)" for a modelled indicator; null for an observed one (nothing to say). */
export function kindLabel(indicator: KindOf | null | undefined): string | null {
  if (!isModelled(indicator)) {
    return null;
  }
  const scenario = indicator?.scenario;
  return scenario
    ? $localize`:Label of a value that comes from a model, not a measurement; SCENARIO is its scenario, e.g. RCP4.5@@kinds.indicatorKind.modelledScenario:Modelled (${scenario}:scenario:)`
    : $localize`:Label of a value that comes from a model, not a measurement, when the catalog names no scenario@@kinds.indicatorKind.modelled:Modelled`;
}

/** `text` followed by the kind label, ", "-joined ("Hottest day, 2021–2050, Modelled (RCP4.5)"); `text` when observed. */
export function withKindLabel(text: string, indicator: KindOf | null | undefined): string {
  const label = kindLabel(indicator);
  return label ? (text ? `${text}, ${label}` : label) : text;
}

/** The first and last year of a period: "2030", "2021-2050", "2026-Q2", "2026-03"; null when it does not start with a year. */
export function periodYears(period: string): { from: number; to: number } | null {
  const m = /^(\d{4})(?:-(\d{4})$)?/.exec(period);
  if (!m) {
    return null;
  }
  const from = Number(m[1]);
  const to = m[2] ? Number(m[2]) : from;
  return { from, to: to >= from ? to : from };
}

/**
 * The default period of a modelled indicator among `periods` (any order): the one that contains `year`, else the
 * nearest later one; the latest only when every period lies before `year`. Never simply the last (2100). The
 * pipeline's place files follow the same rule (`Places/ModelledPeriods.cs`). Undefined when the list is empty.
 */
export function modelledDefaultPeriod(
  periods: readonly string[],
  year: number,
): string | undefined {
  let later: { period: string; from: number } | undefined;
  for (const period of periods) {
    const years = periodYears(period);
    if (!years) {
      continue;
    }
    if (years.from <= year && year <= years.to) {
      return period;
    }
    if (years.from > year && (!later || years.from < later.from)) {
      later = { period, from: years.from };
    }
  }
  return later?.period ?? [...periods].sort().at(-1);
}

/**
 * The period a page shows first for an indicator: for an observed one `latest`, the page's own latest period
 * (unchanged); for a modelled one {@link modelledDefaultPeriod} with the current year.
 */
export function defaultPeriod(
  periods: readonly string[],
  indicator: KindOf | null | undefined,
  latest: string | undefined,
  year: number = new Date().getFullYear(),
): string | undefined {
  return isModelled(indicator) ? modelledDefaultPeriod(periods, year) : latest;
}

/** True when any of the indicators is modelled: a category tile then says "includes modelled data". */
export function includesModelled(indicators: readonly KindOf[]): boolean {
  return indicators.some(isModelled);
}

/** The dataset list's kind filter (`kind=` in its URL; absent: every dataset). */
export type KindFilter = 'observed' | 'modelled';

/** The filter as read from the URL; null for anything else. */
export function parseKindFilter(value: string | null | undefined): KindFilter | null {
  return value === 'observed' || value === 'modelled' ? value : null;
}

/** Whether a dataset passes the kind filter: "modelled" keeps datasets with a modelled indicator, "observed" with an observed one. */
export function matchesKind(
  dataset: { readonly indicators: readonly KindOf[] },
  filter: KindFilter | null,
): boolean {
  if (!filter) {
    return true;
  }
  return filter === 'modelled'
    ? dataset.indicators.some(isModelled)
    : dataset.indicators.some((i) => !isModelled(i));
}

/** "Observed" / "Modelled": the kind filter's option labels. */
export function kindFilterLabel(filter: KindFilter): string {
  return filter === 'modelled'
    ? $localize`:Option of the dataset list's kind filter, datasets with values from a model (projections)@@kinds.datasetList.modelled:Modelled`
    : $localize`:Option of the dataset list's kind filter, datasets with measured values@@kinds.datasetList.observed:Observed`;
}

/** A download note on a modelled indicator: "Hottest day: Modelled (RCP4.5): values from a model, not measurements". */
export function modelledNote(indicator: KindOf & Pick<IndicatorDefinition, 'name'>): string | null {
  const label = kindLabel(indicator);
  return label
    ? $localize`:Download note on an indicator whose values come from a model; INDICATOR is its name, LABEL e.g. Modelled (RCP4.5)@@kinds.credits.modelledNote:${indicator.name}:indicator:: ${label}:label:, values from a model, not measurements`
    : null;
}
