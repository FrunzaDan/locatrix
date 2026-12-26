import { fold } from '../../../core/i18n/text';
import type { PinRef } from '../pins/gods-eye-pins.service';
import {
  ANALYST_WORDS,
  AnalystContext,
  AnalystQuestion,
  AnalystWords,
  parseBareValue,
  parseQuestion,
  QuestionProblem,
  QuestionVerb,
} from './analyst-parser';
import {
  CommandPlace,
  editDistance,
  MAX_ACTIONS,
  measuredPlaces,
  ranked,
  WordList,
  wordList,
} from './command-match';
import { CoordinatePoint, inBox, parseCoordinates } from './coordinates';

export { editDistance, matchRank, MAX_ACTIONS, wordList } from './command-match';
export type { CommandPlace } from './command-match';

/**
 * The command box of God's Eye (wave A, ADR-0073): what typed text means, by fixed rules in the build's language (no
 * language model). A command starts with one of its words ("layer fires", "go …", "year 2019"); the words come from
 * `$localize` messages (`COMMAND_WORDS`), so the Romanian build reads Romanian words. Pure: the page's state comes in
 * as a `CommandContext`, the meaning goes out as `CommandAction`s the component applies through the page services.
 * Wave C (ADR-0075) adds the analyst questions (`analyst-parser.ts`: count, top, bottom, value, nearest, compare) and
 * the commands of the area tools and the watch list (draw, measure, clear, pin, pins).
 */

export type CommandName =
  | 'go'
  | 'layer'
  | 'colour'
  | 'period'
  | QuestionVerb
  | 'draw'
  | 'measure'
  | 'around'
  | 'clear'
  | 'pin'
  | 'pins'
  | 'live'
  | 'trains'
  | 'panel'
  | 'table'
  | 'reset'
  | 'help';

/** The commands in the order the help lists them. */
export const COMMAND_NAMES: readonly CommandName[] = [
  'go',
  'layer',
  'colour',
  'period',
  'count',
  'top',
  'bottom',
  'value',
  'nearest',
  'compare',
  'draw',
  'measure',
  'around',
  'clear',
  'pin',
  'pins',
  'live',
  'trains',
  'panel',
  'table',
  'reset',
  'help',
];

/** The commands that ask a question (answered in the box, not run on the map). */
const QUESTION_VERBS: readonly CommandName[] = [
  'count',
  'top',
  'bottom',
  'value',
  'nearest',
  'compare',
];

function isQuestionVerb(name: CommandName): name is QuestionVerb {
  return QUESTION_VERBS.includes(name);
}

/** Each command's words (a word may be two, "colour by"), and the words for on, off and a whole day. */
export type CommandWords = Readonly<Record<CommandName | 'on' | 'off' | 'day', WordList>>;

/** The words of the build's language (the Romanian ones are in `command.ro.xlf`). */
export const COMMAND_WORDS: CommandWords = {
  go: wordList(
    $localize`:Words that start the command box's go-to-a-place command, comma-separated, the first one shown in the help@@command.words.go:go, go to, find, fly to, place`,
  ),
  layer: wordList(
    $localize`:Words that start the command box's command turning a map layer on or off, comma-separated, the first one shown in the help@@command.words.layer:layer, overlay`,
  ),
  colour: wordList(
    $localize`:Words that start the command box's command choosing the indicator that colours the areas, comma-separated, the first one shown in the help@@command.words.colour:colour by, color by, colour, color, indicator, fill`,
  ),
  period: wordList(
    $localize`:Words that start the command box's command choosing the period shown, comma-separated, the first one shown in the help@@command.words.period:year, period`,
  ),
  count: wordList(
    $localize`:Words that start the command box's question counting a layer's points in a place or the view, comma-separated, the first one shown in the help@@analyst.words.count:count, how many`,
  ),
  top: wordList(
    $localize`:Words that start the command box's question listing the first places of a ranking, comma-separated, the first one shown in the help@@analyst.words.top:top, first`,
  ),
  bottom: wordList(
    $localize`:Words that start the command box's question listing the last places of a ranking, comma-separated, the first one shown in the help@@analyst.words.bottom:bottom, last`,
  ),
  value: wordList(
    $localize`:Words that start the command box's question asking an indicator's value in a place, comma-separated, the first one shown in the help@@analyst.words.value:value, what is`,
  ),
  nearest: wordList(
    $localize`:Words that start the command box's question finding a layer's nearest points, comma-separated, the first one shown in the help@@analyst.words.nearest:nearest, closest`,
  ),
  compare: wordList(
    $localize`:Words that start the command box's question comparing two places by an indicator, comma-separated, the first one shown in the help@@analyst.words.compare:compare`,
  ),
  draw: wordList(
    $localize`:Words that start the command box's command drawing an area on the map, comma-separated, the first one shown in the help@@analyst.words.draw:draw`,
  ),
  measure: wordList(
    $localize`:Words that start the command box's command measuring a distance on the map, comma-separated, the first one shown in the help@@analyst.words.measure:measure, distance`,
  ),
  around: wordList(
    $localize`:Words that start the command box's command listing what is around a point clicked, comma-separated, the first one shown in the help@@analyst.words.around:around, around here`,
  ),
  clear: wordList(
    $localize`:Words of the command box's command removing the drawn area or measured line, comma-separated, the first one shown in the help@@analyst.words.clearArea:clear area, clear`,
  ),
  pin: wordList(
    $localize`:Words of the command box's command pinning the selected place or feature to the watch list, comma-separated, the first one shown in the help@@analyst.words.pin:pin, watch`,
  ),
  pins: wordList(
    $localize`:Words that start the command box's command acting on the watch list, comma-separated, the first one shown in the help@@analyst.words.pins:pins, watch list`,
  ),
  live: wordList(
    $localize`:Words that start the command box's command turning live layers on or off, comma-separated, the first one shown in the help@@command.words.live:live`,
  ),
  trains: wordList(
    $localize`:Words that start the command box's scheduled trains command, comma-separated, the first one shown in the help@@command.words.trains:trains, train`,
  ),
  panel: wordList(
    $localize`:Words that start the command box's command showing or hiding the layer panel, comma-separated, the first one shown in the help@@command.words.panel:panel`,
  ),
  table: wordList(
    $localize`:Words that start the command box's command opening the table of the map, comma-separated, the first one shown in the help@@command.words.table:table`,
  ),
  reset: wordList(
    $localize`:Words of the command box's command resetting the view, comma-separated, the first one shown in the help@@command.words.reset:reset, reset view, home`,
  ),
  help: wordList(
    $localize`:Words of the command box's command listing the commands, comma-separated, the first one shown in the help@@command.words.help:help, commands, ?`,
  ),
  on: wordList(
    $localize`:Words after a command that switch something on or show it, comma-separated, the first one shown in the help@@command.words.on:on, show, open`,
  ),
  off: wordList(
    $localize`:Words after a command that switch something off or hide it, comma-separated, the first one shown in the help@@command.words.off:off, hide, close`,
  ),
  day: wordList(
    $localize`:Words after the trains command that play the scheduled trains through a whole day, comma-separated, the first one shown in the help@@command.words.day:day, whole day, play day, play the whole day`,
  ),
};

/** What the command box may act on: the page's state when the text was typed. */
export interface CommandContext extends AnalystContext {
  /** The country's box [west, south, east, north]; a point outside it is said to be outside. */
  readonly bbox: readonly [number, number, number, number] | null;
  readonly overlays: readonly {
    readonly id: string;
    readonly title: string;
    readonly on: boolean;
  }[];
  /** The fill's periods, latest first; empty without a fill. */
  readonly periods: readonly { readonly value: string; readonly label: string }[];
  /** The live layers that can be switched on. */
  readonly live: readonly { readonly id: string; readonly title: string; readonly on: boolean }[];
  /** Null where the country has no timetable; else whether the scheduled trains are on. */
  readonly trainsOn: boolean | null;
  readonly panelOpen: boolean;
  readonly tableOpen: boolean;
  /** The selected place or feature the "pin" command pins (or unpins), with its name; null when none is selected. */
  readonly pinTarget: {
    readonly ref: PinRef;
    readonly name: string;
    readonly pinned: boolean;
  } | null;
  /** How many places and features are pinned. */
  readonly pinCount: number;
}

export type CommandAction =
  /** A command's line of the help: picking it types its first word. */
  | { readonly kind: 'template'; readonly command: CommandName }
  | { readonly kind: 'place'; readonly place: CommandPlace }
  | { readonly kind: 'point'; readonly point: CoordinatePoint; readonly inside: boolean }
  | { readonly kind: 'overlay'; readonly id: string; readonly title: string; readonly on: boolean }
  | {
      readonly kind: 'indicator';
      readonly key: string;
      readonly label: string;
      readonly group: string;
    }
  | { readonly kind: 'period'; readonly value: string; readonly label: string }
  /** Live layers on or off: all of them (`title` null) or one. */
  | {
      readonly kind: 'live';
      readonly ids: readonly string[];
      readonly title: string | null;
      readonly on: boolean;
    }
  | { readonly kind: 'trains'; readonly on: boolean }
  /** The scheduled trains on, at a time of day (seconds after midnight). */
  | { readonly kind: 'trainsTime'; readonly seconds: number }
  /** The scheduled trains through a whole day (ADR-0137). */
  | { readonly kind: 'trainsDay' }
  | { readonly kind: 'panel'; readonly open: boolean }
  | { readonly kind: 'table'; readonly open: boolean }
  | { readonly kind: 'reset' }
  | { readonly kind: 'help' }
  /** An analyst question (wave C): picking it answers it in the box. */
  | { readonly kind: 'question'; readonly question: AnalystQuestion }
  /** The area tools (wave C): draw a circle or a polygon, measure, clear what is drawn. */
  | { readonly kind: 'draw'; readonly tool: 'circle' | 'polygon' }
  | { readonly kind: 'measure' }
  | { readonly kind: 'around' }
  | { readonly kind: 'clearArea' }
  /** The watch list (wave C): pin or unpin the selected place or feature, or empty the list. */
  | { readonly kind: 'pin'; readonly ref: PinRef; readonly name: string; readonly on: boolean }
  | { readonly kind: 'pinsClear'; readonly count: number };

/** Why the text gives no action: said under the input. */
export type CommandProblem =
  /** No command starts so; `closest` is the command whose word is nearest to what was typed. */
  | { readonly kind: 'unknown'; readonly text: string; readonly closest: CommandName }
  /** A command whose argument matches nothing ("layer xyz"). */
  | { readonly kind: 'noMatch'; readonly command: CommandName; readonly text: string }
  /** A command that needs an argument and has none yet ("go"). */
  | { readonly kind: 'expecting'; readonly command: CommandName }
  /** A command with nothing to act on in this view (no fill: no period; no timetable: no trains). */
  | { readonly kind: 'unavailable'; readonly command: CommandName }
  /** A question (wave C) with no subject yet, or a name in it that matches nothing. */
  | { readonly kind: 'question'; readonly problem: QuestionProblem };

export interface CommandResult {
  readonly actions: readonly CommandAction[];
  readonly problem: CommandProblem | null;
}

/** The commands this view can run (no period without a fill, no live layers or trains where there are none). */
export function availableCommands(context: CommandContext): readonly CommandName[] {
  return COMMAND_NAMES.filter((name) => available(name, context));
}

function available(name: CommandName, context: CommandContext): boolean {
  switch (name) {
    case 'layer':
      return context.overlays.length > 0;
    case 'colour':
      return context.indicators.length > 0;
    case 'period':
      return context.periods.length > 0;
    case 'live':
      return context.live.length > 0;
    case 'trains':
      return context.trainsOn !== null;
    case 'count':
    case 'nearest':
      return context.overlays.length > 0;
    case 'top':
    case 'bottom':
    case 'value':
    case 'compare':
      return context.indicators.length > 0;
    case 'pin':
      return context.pinTarget !== null;
    case 'pins':
      return context.pinCount > 0;
    default:
      return true;
  }
}

/** What the text means: the actions to offer (best first) and, when there are none, why. */
export function parseCommand(
  input: string,
  context: CommandContext,
  words: CommandWords = COMMAND_WORDS,
  analystWords: AnalystWords = ANALYST_WORDS,
): CommandResult {
  const text = fold(input).trim().replace(/\s+/g, ' ');
  if (!text) {
    // The help: every command this view can run.
    const templates = availableCommands(context).map((command): CommandAction => ({
      kind: 'template',
      command,
    }));
    return { actions: templates, problem: null };
  }
  // Coordinates alone go there, as "go" with them would.
  const bare = parseCoordinates(input);
  if (bare) {
    return ok([pointAction(bare, context)]);
  }
  const verb = matchVerb(text, words);
  if (!verb) {
    // "<indicator> of <place>": a value question without its first word.
    const bare =
      context.indicators.length > 0 ? parseBareValue(input, context, analystWords) : null;
    if (bare) {
      return questions(bare);
    }
    const started = COMMAND_NAMES.filter(
      (name) => available(name, context) && words[name].some((w) => w.startsWith(text)),
    );
    if (started.length > 0) {
      return ok(started.map((command) => ({ kind: 'template', command })));
    }
    const closest = closestCommand(text, words, availableCommands(context));
    return {
      actions: [{ kind: 'template', command: closest }],
      problem: { kind: 'unknown', text: input.trim(), closest },
    };
  }
  if (!available(verb.name, context)) {
    return { actions: [], problem: { kind: 'unavailable', command: verb.name } };
  }
  const rawRest = restOf(input, verb.word);
  if (isQuestionVerb(verb.name)) {
    const asked =
      verb.name === 'nearest'
        ? { ...context, places: (query: string) => measuredPlaces(context.places(query)) }
        : context;
    return questions(parseQuestion(verb.name, rawRest, asked, analystWords));
  }
  return commandActions(verb.name, verb.rest, rawRest, context, words, analystWords);
}

function questions(result: ReturnType<typeof parseQuestion>): CommandResult {
  return result.problem
    ? { actions: [], problem: { kind: 'question', problem: result.problem } }
    : ok(result.questions.map((question) => ({ kind: 'question', question })));
}

function ok(actions: readonly CommandAction[]): CommandResult {
  return { actions: actions.slice(0, MAX_ACTIONS), problem: null };
}

function pointAction(point: CoordinatePoint, context: CommandContext): CommandAction {
  return { kind: 'point', point, inside: !context.bbox || inBox(point, context.bbox) };
}

/** The command whose word starts the text, the longest word first ("colour by" before "colour"). */
function matchVerb(
  text: string,
  words: CommandWords,
): { readonly name: CommandName; readonly word: string; readonly rest: string } | null {
  let best: { name: CommandName; word: string; rest: string } | null = null;
  for (const name of COMMAND_NAMES) {
    for (const word of words[name]) {
      if (
        (text === word || text.startsWith(word + ' ')) &&
        word.length > (best?.word.length ?? 0)
      ) {
        best = { name, word, rest: text.slice(word.length).trim() };
      }
    }
  }
  return best;
}

/** The typed text after the command's word, as typed (not folded), for messages and the place search. */
function restOf(input: string, word: string): string {
  const parts = input.trim().split(/\s+/);
  return parts.slice(word.split(' ').length).join(' ');
}

function commandActions(
  name: CommandName,
  rest: string,
  rawRest: string,
  context: CommandContext,
  words: CommandWords,
  analystWords: AnalystWords,
): CommandResult {
  const { switchTo, query } = switchWord(rest, words);
  const noMatch = (): CommandResult => ({
    actions: [],
    problem: { kind: 'noMatch', command: name, text: rawRest },
  });
  const listed = (actions: readonly CommandAction[]) =>
    actions.length > 0 ? ok(actions) : noMatch();
  switch (name) {
    case 'go': {
      if (!rest) {
        return { actions: [], problem: { kind: 'expecting', command: 'go' } };
      }
      const point = parseCoordinates(rawRest);
      if (point) {
        return ok([pointAction(point, context)]);
      }
      return listed(context.places(rawRest).map((place) => ({ kind: 'place', place })));
    }
    case 'layer':
      return listed(
        ranked(context.overlays, query, (o) => o.title).map((o) => ({
          kind: 'overlay',
          id: o.id,
          title: o.title,
          on: switchTo ?? !o.on,
        })),
      );
    case 'colour':
      return listed(
        ranked(
          context.indicators,
          rest,
          (i) => i.label,
          (i) => i.group,
        ).map((i) => ({
          kind: 'indicator',
          key: i.key,
          label: i.label,
          group: i.group,
        })),
      );
    case 'period':
      return listed(
        ranked(
          context.periods,
          rest,
          (p) => p.label,
          (p) => p.value,
        ).map((p) => ({
          kind: 'period',
          value: p.value,
          label: p.label,
        })),
      );
    case 'live': {
      if (!query) {
        const on = switchTo ?? !context.live.some((l) => l.on);
        return ok([{ kind: 'live', ids: context.live.map((l) => l.id), title: null, on }]);
      }
      return listed(
        ranked(context.live, query, (l) => l.title).map((l) => ({
          kind: 'live',
          ids: [l.id],
          title: l.title,
          on: switchTo ?? !l.on,
        })),
      );
    }
    case 'trains': {
      if (!query) {
        return switchTo === null
          ? ok([{ kind: 'trains', on: !context.trainsOn }, { kind: 'trainsDay' }])
          : ok([{ kind: 'trains', on: switchTo }]);
      }
      if (words.day.some((w) => w.startsWith(query))) {
        return ok([{ kind: 'trainsDay' }]);
      }
      const seconds = parseTime(query);
      return seconds === null ? noMatch() : ok([{ kind: 'trainsTime', seconds }]);
    }
    case 'panel':
      return query ? noMatch() : ok([{ kind: 'panel', open: switchTo ?? !context.panelOpen }]);
    case 'table':
      return query ? noMatch() : ok([{ kind: 'table', open: switchTo ?? !context.tableOpen }]);
    case 'reset':
      return ok([{ kind: 'reset' }]);
    case 'help':
      return ok([{ kind: 'help' }]);
    case 'draw': {
      const tools = (['circle', 'polygon'] as const).filter(
        (tool) => !rest || analystWords[tool].some((w) => w.startsWith(rest)),
      );
      return listed(tools.map((tool) => ({ kind: 'draw', tool })));
    }
    case 'measure':
      return query ? noMatch() : ok([{ kind: 'measure' }]);
    case 'around':
      return query ? noMatch() : ok([{ kind: 'around' }]);
    case 'clear':
      return query ? noMatch() : ok([{ kind: 'clearArea' }]);
    case 'pin': {
      const target = context.pinTarget!;
      return query
        ? noMatch()
        : ok([
            {
              kind: 'pin',
              ref: target.ref,
              name: target.name,
              on: switchTo ?? !target.pinned,
            },
          ]);
    }
    case 'pins':
      return rest && !analystWords.clear.some((w) => w.startsWith(rest))
        ? noMatch()
        : ok([{ kind: 'pinsClear', count: context.pinCount }]);
    case 'count':
    case 'top':
    case 'bottom':
    case 'value':
    case 'nearest':
    case 'compare':
      // Questions are read by `parseQuestion` before this.
      return noMatch();
  }
}

/** An on or off word first or last in the text ("layer fires off", "live on"), and the text without it. */
function switchWord(
  rest: string,
  words: CommandWords,
): { readonly switchTo: boolean | null; readonly query: string } {
  for (const [list, on] of [
    [words.on, true],
    [words.off, false],
  ] as const) {
    for (const word of list) {
      if (rest === word) {
        return { switchTo: on, query: '' };
      }
      if (rest.endsWith(' ' + word)) {
        return { switchTo: on, query: rest.slice(0, -word.length - 1).trim() };
      }
      if (rest.startsWith(word + ' ')) {
        return { switchTo: on, query: rest.slice(word.length + 1).trim() };
      }
    }
  }
  return { switchTo: null, query: rest };
}

/** A time of day typed after "trains": "8", "08:00", "8.30", "8h30", "0830"; seconds after midnight, or null. */
export function parseTime(text: string): number | null {
  const m = /^(\d{1,2})(?:[:.h](\d{2}))?$/.exec(text) ?? /^(\d{2})(\d{2})$/.exec(text);
  if (!m) {
    return null;
  }
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  return h < 24 && min < 60 ? h * 3600 + min * 60 : null;
}

/** The command whose word is nearest (fewest edits) to the text's first word, or the whole text. */
function closestCommand(
  text: string,
  words: CommandWords,
  names: readonly CommandName[],
): CommandName {
  const first = text.split(' ')[0];
  let best: { name: CommandName; distance: number } = { name: 'help', distance: Infinity };
  for (const name of names) {
    for (const word of words[name]) {
      const distance = Math.min(editDistance(first, word), editDistance(text, word));
      if (distance < best.distance) {
        best = { name, distance };
      }
    }
  }
  return best.name;
}
