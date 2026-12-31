import {
  ANALYST_WORDS,
  AnalystContext,
  AnalystQuestion,
  AnalystWords,
  DEFAULT_RANKED,
  MAX_RANKED,
  parseBareValue,
  parseQuestion,
  QuestionVerb,
} from './analyst-parser';
import { closestNames, wordList } from './command-match';
import { COMMAND_WORDS, CommandContext, CommandWords, parseCommand } from './command-parser';
import { commandLine, problemText } from './command-text';

// Analyst questions of the command box (wave C, ADR-0075): a fixed grammar, no language model, never a guess.

/** The Romanian words, as `analyst.ro.xlf` translates the `analyst.words.*` messages. */
const RO_ANALYST: AnalystWords = {
  in: wordList('în, din, înăuntrul'),
  of: wordList('din, în, pentru, la'),
  by: wordList('după'),
  to: wordList('de, față de, lângă'),
  and: wordList('și, cu, vs, &'),
  view: wordList('zona vizibilă, aici, vedere'),
  circle: wordList('cerc, rază'),
  polygon: wordList('poligon, formă, zonă'),
  clear: wordList('golește, șterge tot'),
  article: wordList('cel, cea, cei, cele'),
  afterNumber: wordList('de, dintre'),
};

const PLACES = [
  { id: 'RO113', name: 'Cluj', label: 'Cluj', detail: 'County' },
  { id: 'RO_54975', name: 'Cluj-Napoca', label: 'Cluj-Napoca', detail: 'Cluj' },
  { id: 'RO213', name: 'Iași', label: 'Iași', detail: 'County' },
  { id: 'RO321', name: 'București', label: 'București', detail: 'County' },
  { id: 'RO_1', name: 'Sântana', label: 'Sântana', detail: 'Arad' },
];

function context(overrides: Partial<CommandContext> = {}): CommandContext {
  return {
    places: (q) =>
      PLACES.filter((p) =>
        p.name
          .normalize('NFD')
          .replace(/\p{M}/gu, '')
          .toLowerCase()
          .includes(q.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()),
      ),
    bbox: [20, 43, 30, 48],
    overlays: [
      { id: 'hospitals', title: 'Hospitals', on: false },
      { id: 'rail', title: 'Railway stations', on: true },
      { id: 'fires', title: 'Fire detections (NASA FIRMS)', on: false },
      { id: 'quakes', title: 'Earthquakes', on: false },
    ],
    indicators: [
      { key: 'pop/population', label: 'Population', group: 'Census' },
      { key: 'lab/unemployment', label: 'Unemployment rate', group: 'Labour' },
      { key: 'pop/density', label: 'Population density', group: 'Census' },
      { key: 'edu/schools', label: 'Școli', group: 'Educație' },
    ],
    periods: [],
    live: [],
    trainsOn: null,
    panelOpen: true,
    tableOpen: false,
    levels: [
      { id: 'nuts3', name: 'County', plural: 'Counties' },
      { id: 'lau', name: 'Municipality', plural: 'Municipalities' },
    ],
    pinTarget: null,
    pinCount: 0,
    ...overrides,
  };
}

/** Populations and unemployment rates, each published at some levels only. */
const PUBLISHED = [
  {
    key: 'pop/population',
    label: 'Population',
    group: 'Population by county',
    levels: ['nuts3'],
    concept: 'population.resident',
  },
  { key: 'dens/density', label: 'Population density', group: 'Density', levels: ['lau', 'nuts3'] },
  {
    key: 'pop/domicile',
    label: 'Population by domicile',
    group: 'Domicile',
    levels: ['lau', 'nuts3'],
    concept: 'population.domicile',
  },
  {
    key: 'census/resident',
    label: 'Resident population',
    group: 'Census',
    levels: ['lau', 'nuts3'],
    concept: 'population.resident',
  },
  { key: 'lab/lfs', label: 'Unemployment rate (LFS)', group: 'Survey', levels: ['nuts2'] },
  {
    key: 'lab/registered',
    label: 'Registered unemployment rate',
    group: 'Registered',
    levels: ['nuts3'],
  },
];

const ask = (verb: QuestionVerb, rest: string, c: AnalystContext = context(), w = ANALYST_WORDS) =>
  parseQuestion(verb, rest, c, w);
const first = (verb: QuestionVerb, rest: string, c?: AnalystContext, w?: AnalystWords) =>
  ask(verb, rest, c, w).questions[0];
const command = (text: string, c = context()) => parseCommand(text, c);

describe('analyst questions', () => {
  describe('count', () => {
    it('counts a layer in a place, in view, or in view by default', () => {
      expect(first('count', 'hospitals in Cluj')).toEqual({
        kind: 'count',
        layer: { id: 'hospitals', title: 'Hospitals', on: false },
        where: { kind: 'place', place: PLACES[0] },
        year: null,
      });
      expect(first('count', 'hospitals in view')).toMatchObject({ where: { kind: 'view' } });
      expect(first('count', 'hospitals in the view')).toMatchObject({ where: { kind: 'view' } });
      expect(first('count', 'hospitals')).toMatchObject({ where: { kind: 'view' } });
      expect(first('count', 'hospitals here')).toMatchObject({
        layer: { id: 'hospitals' },
        where: { kind: 'view' },
      });
    });

    it('reads a year at the end and a layer by words of its title, diacritics and case aside', () => {
      expect(first('count', 'FIRE DETECTIONS in cluj 2019')).toMatchObject({
        layer: { id: 'fires' },
        where: { kind: 'place', place: { id: 'RO113' } },
        year: '2019',
      });
      expect(first('count', 'fires in Iasi')).toMatchObject({
        layer: { id: 'fires' },
        where: { kind: 'place', place: { id: 'RO213' } },
      });
    });

    it('offers the other places and layers after the best', () => {
      const all = ask('count', 'stations in Cluj').questions;
      expect(all[0]).toMatchObject({ layer: { id: 'rail' }, where: { place: { id: 'RO113' } } });
      expect(all[1]).toMatchObject({
        layer: { id: 'rail' },
        where: { place: { id: 'RO_54975' } },
      });
    });

    it('keeps "in" inside a layer title when what follows is no place', () => {
      const c = context({ overlays: [{ id: 'x', title: 'Schools in towns', on: false }] });
      expect(first('count', 'schools in towns', c)).toMatchObject({
        layer: { id: 'x' },
        where: { kind: 'view' },
      });
    });

    it('says what is missing or matches nothing, with the closest names', () => {
      expect(ask('count', '').problem).toEqual({ kind: 'expecting', verb: 'count' });
      expect(ask('count', 'hospitals in Atlantis').problem).toEqual({
        kind: 'noName',
        what: 'place',
        text: 'Atlantis',
        closest: [],
      });
      const problem = ask('count', 'hosptals xyz').problem;
      expect(problem).toMatchObject({ kind: 'noName', what: 'layer', text: 'hosptals xyz' });
      expect(ask('count', 'erthquakes').questions[0]).toMatchObject({ layer: { id: 'quakes' } });
    });
  });

  describe('top and bottom', () => {
    it('ranks by an indicator, with a number, a level and a year', () => {
      expect(first('top', '5 counties by unemployment rate 2020')).toEqual({
        kind: 'rank',
        end: 'top',
        n: 5,
        level: { id: 'nuts3', name: 'County', plural: 'Counties' },
        indicator: { key: 'lab/unemployment', label: 'Unemployment rate', group: 'Labour' },
        year: '2020',
      });
      expect(first('bottom', '3 municipalities by population')).toMatchObject({
        end: 'bottom',
        n: 3,
        level: { id: 'lau' },
        indicator: { key: 'pop/population' },
        year: null,
      });
    });

    it('takes defaults for the number and the level, and caps the number', () => {
      expect(first('top', 'by population')).toMatchObject({ n: DEFAULT_RANKED, level: null });
      expect(first('top', 'population')).toMatchObject({ n: DEFAULT_RANKED, level: null });
      expect(first('top', '500 counties by population')).toMatchObject({ n: MAX_RANKED });
      expect(first('top', '1 by population')).toMatchObject({ n: 1 });
    });

    it('refuses a ranking of 0 places, saying how many to ask for', () => {
      expect(ask('top', '0 counties by population')).toEqual({
        questions: [],
        problem: { kind: 'noCount' },
      });
      expect(problemText(command('top 0 counties by population').problem!)).toBe(
        'Ask for 1 to 25 places.',
      );
    });

    it('prefers an indicator published at the level asked for, the same concept first', () => {
      const c = context({
        indicators: [
          ...PUBLISHED,
          { key: 'gdp/gdp', label: 'GDP', group: 'Accounts', levels: ['nuts3'] },
        ],
      });
      const keys = (rest: string) =>
        ask('top', rest, c).questions.map((q) => q.kind === 'rank' && q.indicator.key);
      // "Population" is published by county only: a resident population first, then the other population.
      expect(keys('5 municipalities by population')).toEqual([
        'census/resident',
        'pop/domicile',
        'dens/density',
        'pop/population',
      ]);
      expect(keys('5 counties by population')[0]).toBe('pop/population');
      expect(keys('3 counties by unemployment rate')[0]).toBe('lab/registered');
      // Nothing named so is published by municipality: the answer says where it is published.
      expect(keys('5 municipalities by gdp')).toEqual(['gdp/gdp']);
    });

    it('offers every indicator the words match, the best first', () => {
      const keys = ask('top', '5 by population').questions.map(
        (q) => q.kind === 'rank' && q.indicator.key,
      );
      expect(keys).toEqual(['pop/population', 'pop/density']);
    });

    it('matches an indicator by words of its title without diacritics', () => {
      expect(first('top', '5 by scoli')).toMatchObject({ indicator: { key: 'edu/schools' } });
    });

    it('says an unknown indicator or level, with the closest names', () => {
      expect(ask('top', '5 by unemploymnt rate').questions[0]).toMatchObject({
        indicator: { key: 'lab/unemployment' },
      });
      expect(ask('top', '5 by populaton xyz qq').problem).toMatchObject({
        kind: 'noName',
        what: 'indicator',
        text: 'populaton xyz qq',
      });
      expect(ask('top', '5 villages by population').problem).toEqual({
        kind: 'noName',
        what: 'level',
        text: 'villages',
        closest: ['Counties', 'Municipalities'],
      });
      expect(ask('top', '5').problem).toEqual({ kind: 'expecting', verb: 'top' });
      expect(ask('bottom', '5 counties by').problem).toEqual({ kind: 'expecting', verb: 'bottom' });
    });
  });

  describe('value', () => {
    it('reads "<indicator> of <place> [year]", with and without its first word', () => {
      const expected: AnalystQuestion = {
        kind: 'value',
        indicator: { key: 'pop/population', label: 'Population', group: 'Census' },
        place: PLACES[2],
        year: '2021',
      };
      expect(first('value', 'population of Iași 2021')).toEqual(expected);
      expect(parseBareValue('population of Iași 2021', context())?.questions[0]).toEqual(expected);
      expect(command('population of iasi 2021').actions[0]).toEqual({
        kind: 'question',
        question: expected,
      });
      expect(command('unemployment rate in Cluj').actions[0]).toMatchObject({
        question: { indicator: { key: 'lab/unemployment' }, place: { id: 'RO113' } },
      });
    });

    it('leaves out an article before the indicator', () => {
      const c = context({
        indicators: [
          {
            key: 'lab/share',
            label: 'Unemployed share of the active population',
            group: 'Labour',
          },
          { key: 'pop/population', label: 'Population', group: 'Census' },
        ],
      });
      expect(command('what is the population of Cluj', c).actions[0]).toMatchObject({
        question: { indicator: { key: 'pop/population' }, place: { id: 'RO113' } },
      });
      expect(command('the population of Cluj', c).actions[0]).toMatchObject({
        question: { indicator: { key: 'pop/population' } },
      });
      expect(first('count', 'the hospitals in Cluj')).toMatchObject({ layer: { id: 'hospitals' } });
    });

    it('prefers an indicator published at the level of the place, for each place offered', () => {
      const c = context({
        places: () => [
          { ...PLACES[0], level: 'nuts3' },
          { ...PLACES[1], level: 'lau' },
        ],
        indicators: PUBLISHED,
      });
      const all = ask('value', 'population of Cluj', c).questions.map(
        (q) => q.kind === 'value' && [q.indicator.key, q.place.id],
      );
      expect(all[0]).toEqual(['pop/population', 'RO113']);
      expect(all.at(-1)).toEqual(['census/resident', 'RO_54975']);
    });

    it('leaves text that is no value question to the commands (unknown, closest command)', () => {
      expect(parseBareValue('xyz of Cluj', context())).toBeNull();
      expect(command('populaton of nowhere').problem).toMatchObject({ kind: 'unknown' });
    });

    it('says why "value …" asks nothing', () => {
      expect(ask('value', '').problem).toEqual({ kind: 'expecting', verb: 'value' });
      expect(ask('value', 'population').problem).toEqual({ kind: 'expecting', verb: 'value' });
      expect(ask('value', 'population of Atlantis').problem).toMatchObject({
        what: 'place',
        text: 'Atlantis',
      });
      expect(ask('value', 'xqzw of Cluj').problem).toMatchObject({ what: 'indicator' });
    });
  });

  describe('nearest', () => {
    it('finds a layer by the words people ask for it by, after those of the titles', () => {
      const overlays = [
        {
          id: 'ours',
          title: 'Școli până în clasa a VIII-a',
          words: 'școală, școală primară',
          on: false,
        },
        { id: 'town', title: 'Școala de dans', on: false },
      ];
      const found = (text: string) =>
        ask('nearest', text, context({ overlays })).questions.map((q) =>
          q.kind === 'nearest' ? q.layer.id : null,
        );
      expect(found('scoala')).toEqual(['town', 'ours']);
      expect(found('școală primară')).toEqual(['ours']);
    });

    it('measures from a place, from here, or from the view by default', () => {
      expect(first('nearest', 'hospital to Cluj')).toEqual({
        kind: 'nearest',
        layer: { id: 'hospitals', title: 'Hospitals', on: false },
        from: { kind: 'place', place: PLACES[0] },
      });
      expect(first('nearest', 'hospital to here')).toMatchObject({ from: { kind: 'view' } });
      expect(first('nearest', 'hospital here')).toMatchObject({ from: { kind: 'view' } });
      expect(first('nearest', 'railway station')).toMatchObject({
        layer: { id: 'rail' },
        from: { kind: 'view' },
      });
    });

    it('says a place or a layer that matches nothing', () => {
      expect(ask('nearest', '').problem).toEqual({ kind: 'expecting', verb: 'nearest' });
      expect(ask('nearest', 'hospital to Atlantis').problem).toMatchObject({ what: 'place' });
      expect(ask('nearest', 'qqq').problem).toMatchObject({ what: 'layer' });
    });
  });

  describe('compare', () => {
    it('compares two places by an indicator, in a year', () => {
      expect(first('compare', 'Cluj and Iasi by population 2011')).toEqual({
        kind: 'compare',
        places: [PLACES[0], PLACES[2]],
        indicator: { key: 'pop/population', label: 'Population', group: 'Census' },
        year: '2011',
      });
    });

    it('offers the other places each name matches', () => {
      const all = ask('compare', 'Cluj and Iasi by unemployment').questions;
      expect(all.map((q) => q.kind === 'compare' && q.places.map((p) => p.id))).toContainEqual([
        'RO_54975',
        'RO213',
      ]);
    });

    it('says what is missing', () => {
      expect(ask('compare', 'Cluj and Iasi').problem).toEqual({
        kind: 'expecting',
        verb: 'compare',
      });
      expect(ask('compare', 'Cluj by population').problem).toEqual({
        kind: 'expecting',
        verb: 'compare',
      });
      expect(ask('compare', 'Cluj and Atlantis by population').problem).toMatchObject({
        what: 'place',
        text: 'Atlantis',
      });
      expect(ask('compare', 'Cluj and Iasi by qqqq').problem).toMatchObject({ what: 'indicator' });
    });
  });

  describe('in Romanian (the words of analyst.ro.xlf)', () => {
    const RO_COMMANDS: CommandWords = {
      ...COMMAND_WORDS,
      count: wordList('numără, câte, câți'),
      top: wordList('primele, top'),
      bottom: wordList('ultimele'),
      value: wordList('valoarea, cât este'),
      nearest: wordList(
        'cel mai apropiat, cea mai apropiată, cele mai apropiate, cei mai apropiați',
      ),
      compare: wordList('compară'),
    };
    const ro = (text: string) => parseCommand(text, context(), RO_COMMANDS, RO_ANALYST);

    it('reads Romanian questions, with or without diacritics', () => {
      expect(ro('câte hospitals în Cluj 2020').actions[0]).toMatchObject({
        question: { kind: 'count', where: { place: { id: 'RO113' } }, year: '2020' },
      });
      expect(ro('cate hospitals in zona vizibila').actions[0]).toMatchObject({
        question: { kind: 'count', where: { kind: 'view' } },
      });
      expect(ro('primele 5 counties după population').actions[0]).toMatchObject({
        question: { kind: 'rank', end: 'top', n: 5, level: { id: 'nuts3' } },
      });
      expect(ro('population din Iași').actions[0]).toMatchObject({
        question: { kind: 'value', place: { id: 'RO213' } },
      });
      expect(ro('cel mai apropiat hospitals de Cluj').actions[0]).toMatchObject({
        question: { kind: 'nearest', from: { place: { id: 'RO113' } } },
      });
      expect(ro('compară Cluj și Iași după population').actions[0]).toMatchObject({
        question: { kind: 'compare' },
      });
    });

    it('reads "20 de" before a level, as Romanian writes it from 20 up', () => {
      for (const text of [
        'primele 20 de counties după population',
        'primele 20 counties după population',
      ]) {
        expect(ro(text).actions[0]).toMatchObject({
          question: { kind: 'rank', n: 20, level: { id: 'nuts3' } },
        });
      }
    });

    it('keeps "de" inside a layer title (Stații de pompieri) when no place follows', () => {
      const c = context({ overlays: [{ id: 'fire', title: 'Stații de pompieri', on: false }] });
      const roIn = (text: string) => parseCommand(text, c, RO_COMMANDS, RO_ANALYST);
      expect(roIn('cel mai apropiat stații de pompieri').actions[0]).toMatchObject({
        question: { kind: 'nearest', layer: { id: 'fire' }, from: { kind: 'view' } },
      });
      expect(roIn('cel mai apropiat statii de pompieri de Cluj').actions[0]).toMatchObject({
        question: { kind: 'nearest', layer: { id: 'fire' }, from: { place: { id: 'RO113' } } },
      });
      expect(roIn('numără stații de pompieri în zona vizibilă').actions[0]).toMatchObject({
        question: { kind: 'count', where: { kind: 'view' } },
      });
    });
  });
});

describe('wave C commands in the command box', () => {
  it('draws a circle or a polygon, measures and clears', () => {
    expect(command('draw').actions).toEqual([
      { kind: 'draw', tool: 'circle' },
      { kind: 'draw', tool: 'polygon' },
    ]);
    expect(command('draw circle').actions).toEqual([{ kind: 'draw', tool: 'circle' }]);
    expect(command('draw poly').actions).toEqual([{ kind: 'draw', tool: 'polygon' }]);
    expect(command('draw xyz').problem).toMatchObject({ kind: 'noMatch', command: 'draw' });
    expect(command('measure').actions).toEqual([{ kind: 'measure' }]);
    expect(command('clear area').actions).toEqual([{ kind: 'clearArea' }]);
    expect(command('clear').actions).toEqual([{ kind: 'clearArea' }]);
  });

  it('pins or unpins the selected place, and empties the list', () => {
    const ref = { kind: 'place', id: 'RO113' } as const;
    const selected = context({
      pinTarget: { ref, name: 'Cluj', pinned: false },
      pinCount: 2,
    });
    expect(command('pin', selected).actions).toEqual([
      { kind: 'pin', ref, name: 'Cluj', on: true },
    ]);
    expect(
      command('pin', context({ pinTarget: { ref, name: 'Cluj', pinned: true } })).actions,
    ).toEqual([{ kind: 'pin', ref, name: 'Cluj', on: false }]);
    expect(command('pins clear', selected).actions).toEqual([{ kind: 'pinsClear', count: 2 }]);
    expect(command('pins', selected).actions).toEqual([{ kind: 'pinsClear', count: 2 }]);
    expect(command('pin').problem).toEqual({ kind: 'unavailable', command: 'pin' });
    expect(command('pins clear').problem).toEqual({ kind: 'unavailable', command: 'pins' });
  });

  it('words the question lines, the new commands and why a question asks nothing', () => {
    const line = (text: string) => {
      const action = command(text).actions[0];
      return commandLine(action, 'Testland').text;
    };
    expect(line('count hospitals in Cluj 2020')).toBe('Count Hospitals in Cluj, 2020');
    expect(line('count hospitals')).toBe('Count Hospitals in view');
    expect(line('top 5 counties by population')).toBe('Top 5 counties by Population');
    expect(line('bottom 3 by population')).toBe('Bottom 3 places by Population');
    expect(line('top 1 counties by population')).toBe('Top county by Population');
    expect(line('bottom 1 by population')).toBe('Bottom place by Population');
    expect(line('population of Iasi')).toBe('Population of Iași');
    expect(line('nearest hospital to Cluj')).toBe('Nearest Hospitals to Cluj');
    expect(line('nearest hospital')).toBe('Nearest Hospitals to the centre of the view');
    expect(line('compare Cluj and Iasi by population')).toBe('Compare Cluj and Iași by Population');
    expect(line('draw circle')).toBe('Draw a circle on the map');
    expect(line('measure')).toBe('Measure a distance on the map');
    expect(commandLine({ kind: 'template', command: 'count' }, 'Testland').text).toBe(
      'count ‹layer› [in ‹place›|in view] [year]',
    );
    expect(commandLine({ kind: 'template', command: 'nearest' }, 'Testland').text).toBe(
      'nearest ‹layer› [to ‹place›|to here]',
    );

    const problem = (text: string) => problemText(command(text).problem!);
    expect(problem('count')).toBe('Ask it as: count ‹layer› [in ‹place›|in view] [year]');
    expect(problem('top 5 by qqqq zzzz')).toMatch(/^No indicator named “qqqq zzzz”\. Closest: “/);
    expect(problem('count hospitals in Atlantis')).toBe('No place named “Atlantis”.');
  });
});

describe('the cost of a question', () => {
  it('searches the indicators once, however many places it may mean', () => {
    let searches = 0;
    const counted = {
      key: 'x/other',
      label: 'Other',
      get group() {
        searches++;
        return 'Other';
      },
    };
    const c = context({ indicators: [...PUBLISHED, counted] });
    expect(ask('value', 'population of Cluj', c).questions.length).toBeGreaterThan(1);
    expect(searches).toBe(1);
    searches = 0;
    expect(ask('compare', 'Cluj and Iasi by population', c).questions.length).toBeGreaterThan(1);
    expect(searches).toBe(1);
  });
});

describe('closest names', () => {
  it('lists the names nearest to a typed one', () => {
    expect(closestNames('unemploymnt', ['Population', 'Unemployment rate', 'Density'], 1)).toEqual([
      'Unemployment rate',
    ]);
    expect(closestNames('', ['Population'])).toEqual([]);
  });
});
