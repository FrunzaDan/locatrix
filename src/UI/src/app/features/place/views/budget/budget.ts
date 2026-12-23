import { WrittenFigure, WrittenView } from '../../../../core/stores/country-content';
import { ContentFigure } from '../../../../interfaces/content';
import { PlaceArtifact } from '../../../../interfaces/place';

/**
 * How each hundred of a local budget is split (ADR-0104). The country's content says which published amounts make up the
 * total and each part; here are only sums, differences and shares of them. See README.md for what the content holds.
 */

/** How many of the latest years are added up: one big project distorts a single year. */
export const BUDGET_YEARS = 3;
/** The most parts shown by name; the others are in "everything else". */
export const MOST_PARTS = 9;
/** A part of less than this of a hundred would read "0": it is in "everything else". */
const LEAST_SHARE = 0.5;

type Ref = ContentFigure['refs'][number];
/** A published value of one place; null or undefined where there is none. */
export type ReadValue = (ref: Ref, period: string) => number | null | undefined;

/** `withheld`: the source has the parts but no usable total (ADR-0102). `missing`: an amount is not there. */
export type WhyLeftOut = 'withheld' | 'missing';

export interface LeftOutYear {
  readonly year: string;
  readonly why: WhyLeftOut;
}

/** The amounts of some years added up: the total and each part, in the order of the view's parts. */
export interface BudgetSums {
  readonly total: number;
  readonly parts: readonly number[];
}

export interface BudgetRow {
  readonly id: string;
  readonly label: string;
  /** What the part holds, in the country's words; '' for none. */
  readonly about: string;
  /** The published amounts added up. */
  readonly amount: number;
  /** How many of each hundred, not rounded. */
  readonly share: number;
  /** The same for the places compared with; null without a comparison. */
  readonly others: number | null;
}

export interface BudgetRest extends Omit<BudgetRow, 'id' | 'label' | 'about'> {
  /** The parts it holds that have an amount. */
  readonly labels: readonly string[];
}

export interface BudgetSplit {
  readonly total: number;
  /** Largest first. */
  readonly rows: readonly BudgetRow[];
  /** The published total less the rows; null when nothing is left. */
  readonly rest: BudgetRest | null;
  /** The parts whose published amounts are all 0. */
  readonly zero: readonly string[];
}

/** The parts the country names, in its order; a part without a label cannot be shown, so it stays in the rest. */
export function budgetParts(view: WrittenView): (WrittenFigure & { readonly label: string })[] {
  return view.figures.flatMap((f) =>
    f.group === 'part' && f.label ? [{ ...f, label: f.label }] : [],
  );
}

const totalRef = (view: WrittenView): Ref => view.figures[0].refs[0];

/** Reads the values of a place from its own file. */
export function fileReader(file: Pick<PlaceArtifact, 'datasets'>): ReadValue {
  return ({ datasetId, indicatorId }, period) => {
    const dataset = file.datasets.find((d) => d.id === datasetId);
    const at = dataset?.periods.indexOf(period) ?? -1;
    return at < 0 ? undefined : dataset?.indicators.find((i) => i.id === indicatorId)?.values[at];
  };
}

/** The sum of `refs` in one period; null unless every one has a value: a gap is not a 0. */
function sumAt(refs: readonly Ref[], period: string, read: ReadValue): number | null {
  let sum = 0;
  for (const ref of refs) {
    const value = read(ref, period);
    if (typeof value !== 'number') {
      return null;
    }
    sum += value;
  }
  return sum;
}

/** The latest years of the budget, from the first year the country names on; which can be used and which cannot. */
export function budgetYears(
  view: WrittenView,
  file: Pick<PlaceArtifact, 'datasets'>,
): { readonly used: readonly string[]; readonly leftOut: readonly LeftOutYear[] } {
  const read = fileReader(file);
  const parts = budgetParts(view);
  const from = view.figures[0].from ?? -Infinity;
  const periods = file.datasets.find((d) => d.id === totalRef(view).datasetId)?.periods ?? [];
  const used: string[] = [];
  const leftOut: LeftOutYear[] = [];
  for (const year of periods.filter((p) => Number(p) >= from).slice(-BUDGET_YEARS)) {
    const amounts = parts.map((p) => sumAt(p.refs, year, read));
    const total = read(totalRef(view), year);
    if (typeof total === 'number' && amounts.every((a) => a !== null)) {
      used.push(year);
    } else {
      const withheld = typeof total !== 'number' && amounts.some((a) => a !== null);
      leftOut.push({ year, why: withheld ? 'withheld' : 'missing' });
    }
  }
  return { used, leftOut };
}

/** The amounts of `years` added up; null when one of them lacks an amount or there are no years. */
export function budgetSums(
  view: WrittenView,
  years: readonly string[],
  read: ReadValue,
): BudgetSums | null {
  const parts = budgetParts(view);
  const sums = parts.map(() => 0);
  let total = 0;
  for (const year of years) {
    const all = sumAt([totalRef(view)], year, read);
    const amounts = parts.map((p) => sumAt(p.refs, year, read));
    if (all === null || amounts.includes(null)) {
      return null;
    }
    total += all;
    amounts.forEach((a, i) => (sums[i] += a ?? 0));
  }
  return years.length > 0 ? { total, parts: sums } : null;
}

/**
 * The sums as parts of a hundred, largest first, with the same for the places compared with. Null when there is nothing to
 * split (a total of 0) or when the parts shown come to more than the total: the source has an amount below zero.
 */
export function splitBudget(
  view: WrittenView,
  sums: BudgetSums,
  others: BudgetSums | null = null,
): BudgetSplit | null {
  if (sums.total <= 0) {
    return null;
  }
  const all = budgetParts(view).map((p, i) => ({
    id: p.id,
    label: p.label,
    about: p.text('about'),
    amount: sums.parts[i],
    share: (100 * sums.parts[i]) / sums.total,
    others: others && others.total > 0 ? (100 * others.parts[i]) / others.total : null,
  }));
  const weight = (r: BudgetRow) => Math.max(r.share, r.others ?? 0);
  const shown = new Set(
    all
      .filter((r) => weight(r) >= LEAST_SHARE)
      .sort((a, b) => weight(b) - weight(a))
      .slice(0, MOST_PARTS),
  );
  const rows = [...shown].sort((a, b) => b.share - a.share);
  const folded = all.filter((r) => !shown.has(r));
  const amount = sums.total - rows.reduce((sum, r) => sum + r.amount, 0);
  const share = (100 * amount) / sums.total;
  if (share <= -LEAST_SHARE) {
    return null;
  }
  const othersRest = others ? 100 - rows.reduce((sum, r) => sum + (r.others ?? 0), 0) : null;
  // Half a unit: what adding up amounts with decimals can leave.
  const some = Math.abs(amount) >= 0.5 || (othersRest ?? 0) >= LEAST_SHARE;
  return {
    total: sums.total,
    rows,
    rest: some
      ? {
          amount,
          share,
          others: othersRest,
          labels: folded
            .filter((r) => r.amount !== 0 || (r.others ?? 0) > 0)
            .sort((a, b) => weight(b) - weight(a))
            .map((r) => r.label),
        }
      : null,
    zero: folded.filter((r) => r.amount === 0).map((r) => r.label),
  };
}

/** The total a year for each registered inhabitant: the years' amounts ÷ the years' populations; null without them all. */
export function budgetPerHead(
  view: WrittenView,
  sums: BudgetSums,
  years: readonly string[],
  read: ReadValue,
): number | null {
  const ref = populationRef(view);
  let people = 0;
  for (const year of years) {
    const value = ref ? read(ref, year) : null;
    if (typeof value !== 'number' || value <= 0) {
      return null;
    }
    people += value;
  }
  return people > 0 ? sums.total / people : null;
}

export function populationRef(view: WrittenView): Ref | undefined {
  return view.figures.find((f) => f.group === 'population')?.refs[0];
}

/** The size the country puts a population in; undefined when it names none. */
export function sizeOf(view: WrittenView, population: number): WrittenFigure | undefined {
  return view.figures.find(
    (f) =>
      f.group === 'size' && population >= (f.from ?? -Infinity) && population <= (f.to ?? Infinity),
  );
}

export interface BudgetOthers {
  /** The money of every place added together; null when none could be counted. */
  readonly sums: BudgetSums | null;
  readonly count: number;
  /** Places without a total or a part in that year. */
  readonly leftOut: number;
}

/** The budgets of several places in `year`, added together. */
export function othersTogether(
  view: WrittenView,
  ids: readonly string[],
  year: string,
  read: (id: string) => ReadValue,
): BudgetOthers {
  const each = ids.flatMap((id) => budgetSums(view, [year], read(id)) ?? []);
  return {
    count: each.length,
    leftOut: ids.length - each.length,
    sums:
      each.length > 0
        ? {
            total: each.reduce((sum, s) => sum + s.total, 0),
            parts: each[0].parts.map((_, i) => each.reduce((sum, s) => sum + s.parts[i], 0)),
          }
        : null,
  };
}

export interface TopBudgetParts {
  /** The years added up. */
  readonly years: readonly string[];
  /** The largest parts by name, largest first: how many of each hundred, not rounded. */
  readonly parts: readonly { readonly label: string; readonly perHundred: number }[];
}

/** The largest parts of a place's budget over its latest years, for a short summary (the printable sheet); null for none. */
export function topBudgetParts(
  view: WrittenView | undefined,
  file: Pick<PlaceArtifact, 'datasets'>,
  most = 3,
): TopBudgetParts | null {
  if (!view?.figures.length) {
    return null;
  }
  const years = budgetYears(view, file).used;
  const sums = budgetSums(view, years, fileReader(file));
  const split = sums && splitBudget(view, sums);
  return split
    ? {
        years,
        parts: split.rows.slice(0, most).map((r) => ({ label: r.label, perHundred: r.share })),
      }
    : null;
}
