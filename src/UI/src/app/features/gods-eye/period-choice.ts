/** The periods a layer has at the level filled, and the layer. */
export interface LayerPeriods {
  readonly layer: string | null;
  readonly periods: readonly string[];
}

/** The period shown, and the one the reader or the link asked for, which the level filled may not have. */
export interface PeriodChoice {
  readonly layer: string | null;
  readonly asked: string | undefined;
  readonly shown: string | undefined;
}

/**
 * The period to show once the link, the layer or its periods have changed. A level without the period asked for shows
 * another one, and the period asked for comes back with a level that has it: zooming in and out changes no year.
 *
 * @param link the link's period, and whether it has just changed from outside (not the echo of the page's own write)
 * @param before the choice this function gave last, and the period shown now (`shown`): another one than it gave was
 * chosen by the reader since
 */
export function choosePeriod(
  { layer, periods }: LayerPeriods,
  link: { readonly period: string | undefined; readonly fromOutside: boolean },
  before: { readonly choice: PeriodChoice | null; readonly shown: string | undefined },
  first: string | undefined,
): PeriodChoice {
  const { choice, shown } = before;
  const asked = link.fromOutside
    ? link.period
    : choice && choice.layer === layer && shown === choice.shown
      ? choice.asked
      : (shown ?? link.period);
  const has = (p: string | undefined): p is string => !!p && periods.includes(p);
  return { layer, asked, shown: has(asked) ? asked : has(shown) ? shown : first };
}
