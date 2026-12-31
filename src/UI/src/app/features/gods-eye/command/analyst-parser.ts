import { fold } from '../../../core/i18n/text';
import {
  AnalystLevel,
  AnalystOverlay,
  closestNames,
  CommandPlace,
  matcher,
  overlayWords,
  ranked,
} from './command-match';
import { ANALYST_WORDS, AnalystWords } from './analyst-words';

/**
 * Analyst questions of the command box (wave C, ADR-0075): what a question typed after its first word asks, by a fixed
 * grammar in the build's language (no language model, never a guess). The words come from `$localize` messages
 * (`analyst.words.*`), so the Romanian build reads Romanian. Pure: the page's names come in as an `AnalystContext`,
 * the questions go out as `AnalystQuestion`s (best first, the others offered as options); `GodsEyeAnalyst` answers them.
 *
 *   count <layer> [in <place> | in view] [<year>]
 *   top|bottom [<N>] [<level>] by <indicator> [<year>]
 *   [value] <indicator> of|in <place> [<year>]
 *   nearest <layer> [to <place> | to here]
 *   compare <place> and <place> by <indicator> [<year>]
 */

export { ANALYST_WORDS } from './analyst-words';
export type { AnalystWords } from './analyst-words';

export interface AnalystIndicator {
  readonly key: string;
  readonly label: string;
  readonly group: string;
  /** The levels its dataset is published at. */
  readonly levels?: readonly string[];
  /** What it measures, when the catalog says so ("population.resident", ADR-0057). */
  readonly concept?: string;
}

/** The names a question may use: the page's place search, the overlays, the indicators, the levels with boundaries. */
export interface AnalystContext {
  readonly places: (query: string) => readonly CommandPlace[];
  readonly overlays: readonly AnalystOverlay[];
  readonly indicators: readonly AnalystIndicator[];
  readonly levels: readonly AnalystLevel[];
}

/** Where a layer is counted or measured from: a place, or the view shown. */
export type AnalystWhere =
  { readonly kind: 'place'; readonly place: CommandPlace } | { readonly kind: 'view' };

export type AnalystQuestion =
  | {
      readonly kind: 'count';
      readonly layer: AnalystOverlay;
      readonly where: AnalystWhere;
      readonly year: string | null;
    }
  | {
      readonly kind: 'rank';
      readonly end: 'top' | 'bottom';
      readonly n: number;
      /** Null: the level the map fills, or the dataset's first level. */
      readonly level: AnalystLevel | null;
      readonly indicator: AnalystIndicator;
      readonly year: string | null;
    }
  | {
      readonly kind: 'value';
      readonly indicator: AnalystIndicator;
      readonly place: CommandPlace;
      readonly year: string | null;
    }
  | { readonly kind: 'nearest'; readonly layer: AnalystOverlay; readonly from: AnalystWhere }
  | {
      readonly kind: 'compare';
      readonly places: readonly [CommandPlace, CommandPlace];
      readonly indicator: AnalystIndicator;
      readonly year: string | null;
    };

/** The commands that ask a question. */
export type QuestionVerb = 'count' | 'top' | 'bottom' | 'value' | 'nearest' | 'compare';

/** Why a question gives nothing to answer: said under the input. */
export type QuestionProblem =
  /** The question has no subject yet ("count", "top 5 by"). */
  | { readonly kind: 'expecting'; readonly verb: QuestionVerb }
  /** A ranking of no places ("top 0"). */
  | { readonly kind: 'noCount' }
  /** A name that matches nothing, with the closest names the page knows. */
  | {
      readonly kind: 'noName';
      readonly what: 'layer' | 'indicator' | 'place' | 'level';
      readonly text: string;
      readonly closest: readonly string[];
    };

export interface QuestionResult {
  readonly questions: readonly AnalystQuestion[];
  readonly problem: QuestionProblem | null;
}

/** The most places a "top" or "bottom" question lists. */
export const MAX_RANKED = 25;
/** Places listed when the question names no number. */
export const DEFAULT_RANKED = 5;
const OPTIONS = 4; // candidates offered for one name, the best first

/** Typed words, folded and as typed (the same split, so a part can be shown as typed). */
interface Tokens {
  readonly folded: readonly string[];
  readonly raw: readonly string[];
}

function tokens(raw: string): Tokens {
  const parts = raw.trim().split(/\s+/).filter(Boolean);
  return { raw: parts, folded: parts.map((p) => fold(p)) };
}

function slice(t: Tokens, from: number, to = t.raw.length): Tokens {
  return { raw: t.raw.slice(from, to), folded: t.folded.slice(from, to) };
}

const folded = (t: Tokens) => t.folded.join(' ');
const typed = (t: Tokens) => t.raw.join(' ');

/** A year at the end ("2019"), and the words before it. */
function takeYear(t: Tokens): { readonly rest: Tokens; readonly year: string | null } {
  const last = t.folded.at(-1);
  return last && /^\d{4}$/.test(last) && t.raw.length > 1
    ? { rest: slice(t, 0, t.raw.length - 1), year: last }
    : { rest: t, year: null };
}

/** Where a connector word (one of `words`, possibly two words long) starts at token `i`: its length, or 0. */
function connectorAt(t: Tokens, i: number, words: readonly string[]): number {
  let best = 0;
  for (const word of words) {
    const parts = word.split(' ');
    if (
      parts.length > best &&
      parts.every((p, k) => t.folded[i + k] === p) &&
      i + parts.length <= t.folded.length
    ) {
      best = parts.length;
    }
  }
  return best;
}

/** Every split of the words at a connector with words on both sides, the rightmost first. */
function splits(t: Tokens, words: readonly string[]): { left: Tokens; right: Tokens }[] {
  const found: { left: Tokens; right: Tokens }[] = [];
  for (let i = t.folded.length - 2; i >= 1; i--) {
    const length = connectorAt(t, i, words);
    if (length > 0 && i + length < t.folded.length) {
      found.push({ left: slice(t, 0, i), right: slice(t, i + length) });
    }
  }
  return found;
}

function isView(t: Tokens, words: AnalystWords): boolean {
  return t.folded.length > 0 && words.view.includes(folded(t));
}

/** A trailing view word without its connector ("nearest station here"): the words before it. */
function withoutTrailingView(t: Tokens, words: AnalystWords): Tokens | null {
  for (let i = 1; i < t.folded.length; i++) {
    if (isView(slice(t, i), words)) {
      return slice(t, 0, i);
    }
  }
  return null;
}

function where(t: Tokens, context: AnalystContext, words: AnalystWords): AnalystWhere[] {
  return isView(t, words)
    ? [{ kind: 'view' }]
    : context.places(typed(t)).map((place) => ({ kind: 'place' as const, place }));
}

const none = (problem: QuestionProblem): QuestionResult => ({ questions: [], problem });
const expecting = (verb: QuestionVerb) => none({ kind: 'expecting', verb });

/** The words without a leading article ("the population" → "population"), or another word that may come first. */
function withoutArticle(t: Tokens, words: AnalystWords, leading = words.article): Tokens {
  const length = connectorAt(t, 0, leading);
  return length < t.raw.length ? slice(t, length) : t;
}

function layers(text: Tokens, context: AnalystContext, words: AnalystWords): AnalystOverlay[] {
  const query = folded(withoutArticle(text, words));
  return ranked(context.overlays, query, (o) => o.title, overlayWords, OPTIONS);
}

/** Whether the words are inside a layer's title (not only near it): "in" is then part of the title. */
function wholeTitle(text: Tokens, context: AnalystContext): boolean {
  const q = folded(text);
  return context.overlays.some((o) => fold(o.title).includes(q));
}

/** The worst `matchRank` of a label that holds the typed words as they stand (not a near or scattered match). */
const HOLDS_WORDS = 3;

/**
 * The indicators the words name, best first, for the levels asked about. When the best is not published at all of
 * them, the ones that are and whose name holds the typed words come first: of the same concept ("population" where only
 * another population is published), then the best named. With none, the best stays first and its answer says where it
 * is. The names are searched once, however many places are then asked about.
 */
function indicatorsNamed(
  text: Tokens,
  context: AnalystContext,
  words: AnalystWords,
): (...levels: (string | undefined)[]) => readonly AnalystIndicator[] {
  const rankOf = matcher(folded(withoutArticle(text, words)));
  const found = ranked(
    context.indicators,
    rankOf,
    (i) => i.label,
    (i) => i.group,
    OPTIONS,
  );
  const best = found[0];
  const known = new Map<string, readonly AnalystIndicator[]>();
  return (...levels) => {
    const published = (i: AnalystIndicator) =>
      levels.every((l) => !l || !i.levels || i.levels.includes(l));
    if (!best || published(best)) {
      return found;
    }
    const asked = levels.join(' ');
    let list = known.get(asked);
    if (!list) {
      const { concept } = best;
      const family = concept?.split('.')[0];
      const conceptRank = (i: AnalystIndicator) =>
        !concept || i.concept?.split('.')[0] !== family ? 2 : i.concept === concept ? 0 : 1;
      const there = context.indicators
        .filter(published)
        .map((item) => ({ item, rank: rankOf(item.label) ?? Infinity }))
        .filter((m) => m.rank <= HOLDS_WORDS)
        .sort((a, b) => conceptRank(a.item) - conceptRank(b.item) || a.rank - b.rank)
        .map((m) => m.item);
      list = [...there, ...found.filter((i) => !there.includes(i))].slice(0, OPTIONS);
      known.set(asked, list);
    }
    return list;
  };
}

function noLayer(text: Tokens, context: AnalystContext): QuestionResult {
  return none({
    kind: 'noName',
    what: 'layer',
    text: typed(text),
    closest: closestNames(
      folded(text),
      context.overlays.map((o) => o.title),
    ),
  });
}

function noIndicator(text: Tokens, context: AnalystContext): QuestionResult {
  return none({
    kind: 'noName',
    what: 'indicator',
    text: typed(text),
    closest: closestNames(
      folded(text),
      context.indicators.map((i) => i.label),
    ),
  });
}

function noPlace(text: Tokens): QuestionResult {
  return none({ kind: 'noName', what: 'place', text: typed(text), closest: [] });
}

/** The best of each name with the others offered after it: the first list's options, then the second's. */
function options<A, B, Q>(first: readonly A[], second: readonly B[], make: (a: A, b: B) => Q): Q[] {
  return [
    ...first.map((a) => make(a, second[0])),
    ...second.slice(1, OPTIONS - 1).map((b) => make(first[0], b)),
  ];
}

/** What a question typed after its first word asks; `rawRest` is the text after the word, as typed. */
export function parseQuestion(
  verb: QuestionVerb,
  rawRest: string,
  context: AnalystContext,
  words: AnalystWords = ANALYST_WORDS,
): QuestionResult {
  const t = tokens(rawRest);
  switch (verb) {
    case 'count':
      return parseCount(t, context, words);
    case 'top':
    case 'bottom':
      return parseRank(verb, t, context, words);
    case 'value':
      return parseValue(t, context, words) ?? valueProblem(t, context, words);
    case 'nearest':
      return parseNearest(t, context, words);
    case 'compare':
      return parseCompare(t, context, words);
  }
}

/**
 * A question without its first word, "<indicator> of <place> [<year>]" ("population of Cluj 2020"): its questions, or
 * null when the text is not one (no indicator and place on either side of an "of" word).
 */
export function parseBareValue(
  raw: string,
  context: AnalystContext,
  words: AnalystWords = ANALYST_WORDS,
): QuestionResult | null {
  return parseValue(tokens(raw), context, words);
}

function parseCount(t: Tokens, context: AnalystContext, words: AnalystWords): QuestionResult {
  const { rest, year } = takeYear(t);
  if (rest.raw.length === 0) {
    return expecting('count');
  }
  let unknownPlace: Tokens | null = null;
  for (const { left, right } of splits(rest, words.in)) {
    const places = where(right, context, words);
    const found = layers(left, context, words);
    if (places.length > 0 && found.length > 0) {
      return {
        questions: options(found, places, (layer, at) => ({
          kind: 'count' as const,
          layer,
          where: at,
          year,
        })),
        problem: null,
      };
    }
    if (found.length > 0 && !unknownPlace) {
      unknownPlace = right;
    }
  }
  // "in" inside a layer's title ("Schools in towns"): the whole text names the layer.
  if (unknownPlace && !wholeTitle(rest, context)) {
    return noPlace(unknownPlace);
  }
  const trimmed = withoutTrailingView(rest, words) ?? rest;
  const found = layers(trimmed, context, words);
  return found.length > 0
    ? {
        questions: found.map((layer) => ({
          kind: 'count' as const,
          layer,
          where: { kind: 'view' as const },
          year,
        })),
        problem: null,
      }
    : noLayer(trimmed, context);
}

function parseRank(
  end: 'top' | 'bottom',
  t: Tokens,
  context: AnalystContext,
  words: AnalystWords,
): QuestionResult {
  const { rest: withN, year } = takeYear(t);
  let rest = withN;
  let n = DEFAULT_RANKED;
  const first = rest.folded[0];
  if (first && /^\d{1,3}$/.test(first)) {
    n = Math.min(Number(first), MAX_RANKED);
    if (n === 0) {
      return none({ kind: 'noCount' });
    }
    rest = slice(rest, 1);
  }
  // "top 5 counties by": the indicator is still to come.
  if (rest.raw.length === 0 || connectorAt(rest, rest.raw.length - 1, words.by) > 0) {
    return expecting(end);
  }
  const split = splits(rest, words.by).at(-1);
  // "by" may also start the text ("top 5 by population").
  const byFirst = connectorAt(rest, 0, words.by);
  const levelText = split ? split.left : slice(rest, 0, 0);
  const indicatorText = split ? split.right : slice(rest, byFirst);
  if (indicatorText.raw.length === 0) {
    return expecting(end);
  }
  let level: AnalystLevel | null = null;
  if (levelText.raw.length > 0) {
    level =
      ranked(
        context.levels,
        folded(withoutArticle(levelText, words, words.afterNumber)),
        (l) => l.plural,
        (l) => l.name,
        1,
      )[0] ?? null;
    if (!level) {
      return none({
        kind: 'noName',
        what: 'level',
        text: typed(levelText),
        closest: context.levels.map((l) => l.plural),
      });
    }
  }
  const found = indicatorsNamed(indicatorText, context, words)(level?.id);
  if (found.length === 0) {
    return noIndicator(indicatorText, context);
  }
  return {
    questions: found.map((indicator) => ({
      kind: 'rank' as const,
      end,
      n,
      level,
      indicator,
      year,
    })),
    problem: null,
  };
}

function parseValue(
  t: Tokens,
  context: AnalystContext,
  words: AnalystWords,
): QuestionResult | null {
  const { rest, year } = takeYear(t);
  for (const { left, right } of splits(rest, words.of)) {
    const named = indicatorsNamed(left, context, words);
    const places = named().length > 0 ? context.places(typed(right)) : [];
    if (places.length > 0) {
      const make = (indicator: AnalystIndicator, place: CommandPlace) => ({
        kind: 'value' as const,
        indicator,
        place,
        year,
      });
      return {
        questions: [
          ...named(places[0].level).map((indicator) => make(indicator, places[0])),
          ...places.slice(1, OPTIONS - 1).map((place) => make(named(place.level)[0], place)),
        ],
        problem: null,
      };
    }
  }
  return null;
}

/** Why "value …" asks nothing: no subject, no "of", an indicator or a place that matches nothing. */
function valueProblem(t: Tokens, context: AnalystContext, words: AnalystWords): QuestionResult {
  const { rest } = takeYear(t);
  if (rest.raw.length === 0) {
    return expecting('value');
  }
  const split = splits(rest, words.of)[0];
  if (!split) {
    return indicatorsNamed(rest, context, words)().length > 0
      ? expecting('value')
      : noIndicator(rest, context);
  }
  return indicatorsNamed(split.left, context, words)().length === 0
    ? noIndicator(split.left, context)
    : noPlace(split.right);
}

function parseNearest(t: Tokens, context: AnalystContext, words: AnalystWords): QuestionResult {
  if (t.raw.length === 0) {
    return expecting('nearest');
  }
  let unknownPlace: Tokens | null = null;
  for (const { left, right } of splits(t, words.to)) {
    const found = layers(left, context, words);
    const places = found.length > 0 ? where(right, context, words) : [];
    if (places.length > 0) {
      return {
        questions: options(found, places, (layer, from) => ({
          kind: 'nearest' as const,
          layer,
          from,
        })),
        problem: null,
      };
    }
    if (found.length > 0 && !unknownPlace) {
      unknownPlace = right;
    }
  }
  // "to" inside a layer's title ("Distance to coast"): the whole text names the layer.
  if (unknownPlace && !wholeTitle(t, context)) {
    return noPlace(unknownPlace);
  }
  const trimmed = withoutTrailingView(t, words) ?? t;
  const found = layers(trimmed, context, words);
  return found.length > 0
    ? {
        questions: found.map((layer) => ({
          kind: 'nearest' as const,
          layer,
          from: { kind: 'view' as const },
        })),
        problem: null,
      }
    : noLayer(trimmed, context);
}

function parseCompare(t: Tokens, context: AnalystContext, words: AnalystWords): QuestionResult {
  const { rest, year } = takeYear(t);
  const split = splits(rest, words.by)[0];
  if (!split) {
    return expecting('compare');
  }
  const named = indicatorsNamed(split.right, context, words);
  if (named().length === 0) {
    return noIndicator(split.right, context);
  }
  const pairs = splits(split.left, words.and);
  if (pairs.length === 0) {
    return expecting('compare');
  }
  for (const { left, right } of pairs) {
    const a = context.places(typed(left));
    const b = context.places(typed(right));
    if (a.length > 0 && b.length > 0) {
      const at = (first: CommandPlace, second: CommandPlace) => named(first.level, second.level);
      const make = (indicator: AnalystIndicator, first: CommandPlace, second: CommandPlace) => ({
        kind: 'compare' as const,
        places: [first, second] as const,
        indicator,
        year,
      });
      return {
        questions: [
          ...at(a[0], b[0]).map((indicator) => make(indicator, a[0], b[0])),
          ...a.slice(1, 3).map((other) => make(at(other, b[0])[0], other, b[0])),
          ...b.slice(1, 3).map((other) => make(at(a[0], other)[0], a[0], other)),
        ],
        problem: null,
      };
    }
  }
  const { left, right } = pairs[0];
  return noPlace(context.places(typed(left)).length === 0 ? left : right);
}
