import { indicatorKey, parseIndicatorKey } from '../../interfaces/catalog';
import { PUBLISHED, sameView, ValueView, viewChoice, ViewOption } from '../analytics/value-view';

/**
 * The value view in the URL of Explore and God's Eye (wave 11): `values=published|change|diff|capita|km2`, `from=<period>`
 * (change, diff) and `pop=<dataset>/<indicator>` (per inhabitant). `values` and not `view`, which God's Eye already uses
 * for the camera. Defaults are left out: the published values write no parameter.
 */
export interface ValueViewParams {
  readonly values: string | null | undefined;
  readonly from: string | null | undefined;
  readonly pop: string | null | undefined;
}

const KIND_PARAM = {
  published: 'published',
  change: 'change',
  difference: 'diff',
  perCapita: 'capita',
  perArea: 'km2',
} as const satisfies Record<ValueView['kind'], string>;

/** The query parameters of a view; a missing part is null (removed from the URL). */
export function valueViewQuery(
  view: ValueView,
): Readonly<Record<keyof ValueViewParams, string | null>> {
  return {
    values: view.kind === 'published' ? null : KIND_PARAM[view.kind],
    from: view.kind === 'change' || view.kind === 'difference' ? view.from : null,
    pop: view.kind === 'perCapita' ? indicatorKey(view.population) : null,
  };
}

/**
 * The view a link asks for, as written (not yet checked against what the page can show); null when `values` is not
 * a kind or its own parameter is missing or malformed. No `values` asks for the published values.
 */
export function parseValueView(params: ValueViewParams): ValueView | null {
  switch (params.values ?? 'published') {
    case 'published':
      return PUBLISHED;
    case 'change':
      return params.from ? { kind: 'change', from: params.from } : null;
    case 'diff':
      return params.from ? { kind: 'difference', from: params.from } : null;
    case 'capita': {
      const population = params.pop ? parseIndicatorKey(params.pop) : null;
      return population ? { kind: 'perCapita', population } : null;
    }
    case 'km2':
      return { kind: 'perArea' };
    default:
      return null;
  }
}

/**
 * The view to show among the control's options: the asked-for one when an option offers it (its kind, and its choice
 * when it has choices); else, for a kind offered without the asked-for choice, that kind's first choice; else the
 * published values. A `perCapita` link without `pop` takes the option's first population.
 */
export function resolveValueView(
  asked: ValueView | null,
  options: readonly ViewOption[],
): ValueView {
  if (!asked) {
    return PUBLISHED;
  }
  const option = options.find((o) => o.kind === asked.kind);
  if (!option) {
    return PUBLISHED;
  }
  const choice = viewChoice(asked);
  return !option.choices || (choice !== null && option.choices.some((c) => c.value === choice))
    ? asked
    : option.view;
}

/** What a page's value view was made from: the view the link names and the options then offered. */
export interface ValueViewSource {
  readonly asked: ValueView | null;
  readonly options: readonly ViewOption[];
}

/**
 * The view a page shows when the link or the options change (the computation of its `linkedSignal`): the link's view
 * while the view shown is still the one made from the link, so a link's view is shown once the options it needs have
 * loaded (they come after the link is read: the periods, the catalog); else the one picked before. Each is resolved
 * among the options now offered ({@link resolveValueView}).
 */
export function nextValueView(
  now: ValueViewSource,
  previous?: { readonly source: ValueViewSource; readonly value: ValueView },
): ValueView {
  const fromLink =
    !previous ||
    previous.source.asked !== now.asked ||
    sameView(previous.value, resolveValueView(previous.source.asked, previous.source.options));
  return resolveValueView(fromLink ? now.asked : previous.value, now.options);
}

/** The view an option's choice selects (a "since" period or a population key). */
export function viewWithChoice(option: ViewOption, choice: string): ValueView {
  if (option.kind === 'change') {
    return { kind: 'change', from: choice };
  }
  if (option.kind === 'difference') {
    return { kind: 'difference', from: choice };
  }
  if (option.kind === 'perCapita') {
    const population = parseIndicatorKey(choice);
    return population ? { kind: 'perCapita', population } : option.view;
  }
  return option.view;
}

/**
 * The link notice when the values a link asks for (`values`, `from`, `pop`) are not the ones shown: a malformed
 * setting, or a view this indicator cannot be shown in. Null when they are, or the link asks for nothing.
 */
export function valueViewNotice(
  params: ValueViewParams,
  shown: ValueView,
  options: readonly ViewOption[],
  indicatorName: string,
): string | null {
  const written = (['values', 'from', 'pop'] as const)
    .filter((k) => params[k])
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  if (!params.values) {
    return null;
  }
  const asked = parseValueView(params);
  const showing = options.find((o) => o.kind === shown.kind)?.label ?? options[0]?.label ?? '';
  if (!asked) {
    return $localize`:Link notice; link is the values part of the link as written, e.g. values=change&from=2020; shown is the values option shown instead, e.g. As published@@values.link.badValues:“${written}:link:” is not a values setting; showing ${showing}:shown:.`;
  }
  return sameView(asked, shown)
    ? null
    : $localize`:Link notice; link is the values part of the link as written; shown is the values option shown instead, e.g. As published@@values.link.notOffered:${indicatorName}:indicator: cannot be shown as “${written}:link:”; showing ${showing}:shown:.`;
}
