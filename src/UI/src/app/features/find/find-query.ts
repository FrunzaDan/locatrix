/**
 * The address of a search on the Find places page (`/find`, UX wave 7, ADR-0080), pure so it is tested alone:
 *
 * `?level=<level id>&c=<dataset>.<indicator>:<op>[:<number>],<dataset>.<indicator>:<op>…`
 *
 * One `c` parameter holds every condition, joined with commas (catalog ids hold no `.`, `:` or `,`), so a search is
 * one `AppLink` query (`findLink`). `op` is one of {@link FIND_OPS}; only `gt` and `lt` take a number. A part that cannot
 * be used is left out and named in a notice (`FindProblem`), never an error. `near=<place id>:<km>` keeps the places
 * close to one place (`near/find-near.ts`); an address without it searches the whole country, as before it existed.
 */

/** How a place's value is tested. */
export type FindOp =
  | 'gt'
  | 'lt'
  | 'gt-country'
  | 'lt-country'
  | 'gt-parent'
  | 'lt-parent'
  | 'top-tenth'
  | 'bottom-tenth';

/** Every test, in the order the condition's menu lists them. */
export const FIND_OPS: readonly FindOp[] = [
  'gt',
  'lt',
  'gt-country',
  'lt-country',
  'gt-parent',
  'lt-parent',
  'top-tenth',
  'bottom-tenth',
];

/** At most this many conditions, joined with "and" (owner question Q5, assumed). */
export const MAX_CONDITIONS = 5;

/** One condition: an indicator of the level and a test of its latest published value. */
export interface FindCondition {
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly op: FindOp;
  /** The number of `gt` and `lt`; absent for the other tests. */
  readonly value?: number;
}

/** Whether a test takes a number of the reader's. */
export function needsValue(op: FindOp): boolean {
  return op === 'gt' || op === 'lt';
}

/** Whether a test compares with the country's value. */
export function usesCountry(op: FindOp): boolean {
  return op === 'gt-country' || op === 'lt-country';
}

/** Whether a test compares with each place's parent's value. */
export function usesParent(op: FindOp): boolean {
  return op === 'gt-parent' || op === 'lt-parent';
}

/** The catalog key of a condition's indicator (`dataset/indicator`, as `indicatorKey`). */
export function conditionKey(c: Pick<FindCondition, 'datasetId' | 'indicatorId'>): string {
  return `${c.datasetId}/${c.indicatorId}`;
}

/** One condition as the address writes it: `dataset.indicator:op[:number]`. */
export function writeCondition(c: FindCondition): string {
  const head = `${c.datasetId}.${c.indicatorId}:${c.op}`;
  return needsValue(c.op) && c.value !== undefined ? `${head}:${c.value}` : head;
}

/** The query of a search (`level`, `c` and `near`, as `writeNear` gives it), empty values left out so the page applies its defaults. */
export function writeFindQuery(
  level: string | null | undefined,
  conditions: readonly FindCondition[],
  near?: string | null,
): Record<string, string> {
  const query: Record<string, string> = {};
  if (level) {
    query['level'] = level;
  }
  if (conditions.length > 0) {
    query['c'] = conditions.map(writeCondition).join(',');
  }
  if (near) {
    query['near'] = near;
  }
  return query;
}

/** A part of the address that could not be used, said in a notice (`find-words.ts`). */
export type FindProblem =
  | { readonly kind: 'level'; readonly text: string }
  | { readonly kind: 'part'; readonly text: string }
  | { readonly kind: 'indicator'; readonly text: string }
  | { readonly kind: 'not-offered'; readonly text: string }
  | { readonly kind: 'op'; readonly text: string }
  | { readonly kind: 'value'; readonly text: string }
  | { readonly kind: 'forbidden'; readonly text: string }
  | { readonly kind: 'too-many'; readonly count: number };

/** What the parser needs to know of the catalog. */
export interface FindParseContext {
  /** The levels a search may run on, coarse first. */
  readonly levels: readonly string[];
  /** The level shown without (or with an unusable) `level`: the finest with boundaries. */
  readonly defaultLevel: string | null;
  /** Whether the catalog has the indicator at all. */
  readonly known: (datasetId: string, indicatorId: string) => boolean;
  /** Whether the page offers the indicator at the level (ranked, observed, published there). */
  readonly offered: (datasetId: string, indicatorId: string, level: string) => boolean;
  /** Whether the test is offered for the indicator at the level (country or parent values published). */
  readonly opOffered: (
    datasetId: string,
    indicatorId: string,
    op: FindOp,
    level: string,
  ) => boolean;
  /** Whether the indicator may join the ones already kept (never a forbidden pair, ADR-0048). */
  readonly mayJoin: (
    kept: readonly FindCondition[],
    datasetId: string,
    indicatorId: string,
  ) => boolean;
}

/** A search read from the address: what can be used, and what could not. */
export interface ParsedFind {
  readonly level: string | null;
  readonly conditions: readonly FindCondition[];
  readonly problems: readonly FindProblem[];
}

const OPS = new Set<string>(FIND_OPS);

/** Whether a text names a test. */
export function isOp(text: string): text is FindOp {
  return OPS.has(text);
}

/** A finite number written in the address ("12.5", "-3"); null for anything else. */
export function parseNumber(text: string | undefined): number | null {
  if (
    text === undefined ||
    text.trim() === '' ||
    !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(text)
  ) {
    return null;
  }
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/** How many decimals a number is written with ("0.75" → 2, "1e-7" → 7). */
export function decimalsOf(value: number): number {
  const [digits, exponent] = String(value).split('e');
  return Math.max(0, (digits.split('.')[1]?.length ?? 0) - Number(exponent ?? 0));
}

/**
 * Reads `level` and `c`. A level the page does not offer gives the default level and a notice; each condition that
 * cannot be used (unknown indicator, not offered at the level, unknown test, a missing number, a forbidden pair) is
 * left out with a notice; conditions past {@link MAX_CONDITIONS} are left out with one notice.
 */
export function parseFindQuery(
  level: string | null | undefined,
  c: string | null | undefined,
  context: FindParseContext,
): ParsedFind {
  const problems: FindProblem[] = [];
  let shown = context.defaultLevel;
  if (level) {
    if (context.levels.includes(level)) {
      shown = level;
    } else {
      problems.push({ kind: 'level', text: level });
    }
  }
  const kept: FindCondition[] = [];
  const parts = (c ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p !== '');
  let dropped = 0;
  for (const part of parts) {
    const parsed = parseCondition(part, shown, context, kept);
    if ('kind' in parsed) {
      problems.push(parsed);
    } else if (kept.length >= MAX_CONDITIONS) {
      dropped++;
    } else {
      kept.push(parsed);
    }
  }
  if (dropped > 0) {
    problems.push({ kind: 'too-many', count: dropped });
  }
  return { level: shown, conditions: kept, problems };
}

function parseCondition(
  part: string,
  level: string | null,
  context: FindParseContext,
  kept: readonly FindCondition[],
): FindCondition | FindProblem {
  const [ref, op, number] = part.split(':');
  const dot = ref.indexOf('.');
  if (dot <= 0 || dot === ref.length - 1 || op === undefined) {
    return { kind: 'part', text: part };
  }
  const datasetId = ref.slice(0, dot);
  const indicatorId = ref.slice(dot + 1);
  if (!context.known(datasetId, indicatorId)) {
    return { kind: 'indicator', text: ref };
  }
  if (!level || !context.offered(datasetId, indicatorId, level)) {
    return { kind: 'not-offered', text: ref };
  }
  if (!isOp(op) || !context.opOffered(datasetId, indicatorId, op, level)) {
    return { kind: 'op', text: part };
  }
  if (!context.mayJoin(kept, datasetId, indicatorId)) {
    return { kind: 'forbidden', text: ref };
  }
  if (!needsValue(op)) {
    return { datasetId, indicatorId, op };
  }
  const value = parseNumber(number);
  return value === null ? { kind: 'value', text: part } : { datasetId, indicatorId, op, value };
}
