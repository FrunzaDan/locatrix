import {
  COMMAND_NAMES,
  COMMAND_WORDS,
  CommandContext,
  CommandWords,
  editDistance,
  matchRank,
  MAX_ACTIONS,
  parseCommand,
  parseTime,
  wordList,
} from './command-parser';
import { commandLine, problemText, templateInput } from './command-text';

// The Romanian words, as `command.ro.xlf` translates the `command.words.*` messages (the Romanian build reads these).
const RO_WORDS: CommandWords = {
  go: wordList('mergi la, mergi, du-te la, caută, zboară la, loc'),
  layer: wordList('strat, stratul'),
  colour: wordList('colorează după, colorează, indicator, umple'),
  period: wordList('anul, an, perioada'),
  live: wordList('în direct, live'),
  trains: wordList('trenuri, trenurile, tren'),
  panel: wordList('panou, panoul'),
  table: wordList('tabel, tabelul'),
  reset: wordList('resetează, resetare, acasă'),
  help: wordList('ajutor, comenzi, ?'),
  count: wordList('numără, câte, câți'),
  top: wordList('primele, top'),
  bottom: wordList('ultimele'),
  value: wordList('valoarea, cât este'),
  nearest: wordList('cel mai apropiat, cea mai apropiată, cele mai apropiate, cei mai apropiați'),
  compare: wordList('compară'),
  draw: wordList('desenează'),
  measure: wordList('măsoară, distanța'),
  around: wordList('în jur, ce e aici'),
  clear: wordList('șterge zona, șterge'),
  pin: wordList('fixează, urmărește'),
  pins: wordList('fixate, lista de urmărire'),
  on: wordList('pornit, pornește, arată, afișează, deschide'),
  off: wordList('oprit, oprește, ascunde, închide'),
  day: wordList('zi, ziua, toată ziua, derulează toată ziua'),
};

function context(overrides: Partial<CommandContext> = {}): CommandContext {
  const places = [
    { id: 'XX1', name: 'North', label: 'North', detail: 'Region' },
    { id: 'XX_11', name: 'Northam', label: 'Northam', detail: 'North' },
    { id: 'XX2', name: 'South', label: 'South', detail: 'Region' },
  ];
  return {
    places: (q) => places.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())),
    bbox: [20, 43, 30, 48],
    overlays: [
      { id: 'fires', title: 'Fire stations', on: false },
      { id: 'rail', title: 'Railway stations', on: true },
      { id: 'quakes', title: 'Earthquakes (historic)', on: false },
    ],
    indicators: [
      { key: 'xx-labour/unemployment', label: 'Unemployment rate', group: 'Labour' },
      { key: 'xx-pop/population', label: 'Population', group: 'Population census' },
    ],
    periods: [
      { value: '2021', label: '2021' },
      { value: '2020', label: '2020' },
      { value: '2019', label: '2019' },
    ],
    live: [{ id: 'usgs', title: 'Earthquakes now', on: false }],
    trainsOn: false,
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

const parse = (text: string, c = context(), words = COMMAND_WORDS) => parseCommand(text, c, words);

describe('command parser', () => {
  it('lists every command this view can run for an empty input, in help order', () => {
    const result = parse('  ');
    expect(result.problem).toBeNull();
    // "pin" and "pins" wait for a selection and a pin (wave C).
    expect(result.actions.map((a) => a.kind === 'template' && a.command)).toEqual(
      COMMAND_NAMES.filter((n) => n !== 'pin' && n !== 'pins'),
    );
    const pinned = context({
      pinTarget: { ref: { kind: 'place', id: 'XX1' }, name: 'North', pinned: false },
      pinCount: 1,
    });
    expect(parse('', pinned).actions.map((a) => a.kind === 'template' && a.command)).toEqual(
      COMMAND_NAMES,
    );
  });

  it('leaves out commands with nothing to act on', () => {
    const bare = context({ periods: [], live: [], trainsOn: null, overlays: [] });
    const names = parse('', bare).actions.map((a) => (a.kind === 'template' ? a.command : ''));
    expect(names).not.toContain('period');
    expect(names).not.toContain('live');
    expect(names).not.toContain('trains');
    expect(names).not.toContain('layer');
    expect(parse('year 2019', bare).problem).toEqual({ kind: 'unavailable', command: 'period' });
    expect(parse('trains on', bare).problem).toEqual({ kind: 'unavailable', command: 'trains' });
  });

  it('offers the commands a partly typed word starts', () => {
    const result = parse('ta');
    expect(result.actions).toEqual([{ kind: 'template', command: 'table' }]);
    expect(parse('l').actions.map((a) => a.kind === 'template' && a.command)).toEqual([
      'layer',
      'bottom',
      'live',
    ]);
  });

  describe('go', () => {
    it('lists the places the search finds for the rest, as typed', () => {
      const result = parse('go North');
      expect(result.actions.map((a) => a.kind === 'place' && a.place.id)).toEqual(['XX1', 'XX_11']);
      expect(parse('Find north').actions.length).toBe(2);
      expect(parse('fly to south').actions).toEqual([
        { kind: 'place', place: { id: 'XX2', name: 'South', label: 'South', detail: 'Region' } },
      ]);
    });

    it('takes coordinates, with or without the word, and says when they are outside the country', () => {
      expect(parse('go 45.75, 21.23').actions).toEqual([
        { kind: 'point', point: { lat: 45.75, lng: 21.23 }, inside: true },
      ]);
      expect(parse('geo:45.75,21.23').actions).toEqual([
        { kind: 'point', point: { lat: 45.75, lng: 21.23 }, inside: true },
      ]);
      expect(parse('go 51.5 -0.12').actions).toEqual([
        { kind: 'point', point: { lat: 51.5, lng: -0.12 }, inside: false },
      ]);
    });

    it('asks for a place when there is none, and says when nothing matches', () => {
      expect(parse('go').problem).toEqual({ kind: 'expecting', command: 'go' });
      expect(parse('go Atlantis').problem).toEqual({
        kind: 'noMatch',
        command: 'go',
        text: 'Atlantis',
      });
    });
  });

  describe('layer', () => {
    it('switches a layer by a fuzzy title: off ones on, on ones off', () => {
      expect(parse('layer fire').actions[0]).toEqual({
        kind: 'overlay',
        id: 'fires',
        title: 'Fire stations',
        on: true,
      });
      expect(parse('layer railway').actions[0]).toMatchObject({ id: 'rail', on: false });
      // A typo, accents and case do not matter.
      expect(parse('LAYER Eärthquakes').actions[0]).toMatchObject({ id: 'quakes' });
      expect(parse('layer erthquakes').actions[0]).toMatchObject({ id: 'quakes' });
      // Word starts: "rail st".
      expect(parse('overlay rail st').actions[0]).toMatchObject({ id: 'rail' });
    });

    it('obeys an on or off word before or after the title', () => {
      expect(parse('layer railway on').actions[0]).toMatchObject({ id: 'rail', on: true });
      expect(parse('layer off fire').actions[0]).toMatchObject({ id: 'fires', on: false });
      expect(parse('layer hide').actions.every((a) => a.kind === 'overlay' && !a.on)).toBe(true);
    });

    it('lists at most MAX_ACTIONS lines for an argument', () => {
      const many = context({
        overlays: Array.from({ length: 20 }, (_, i) => ({
          id: `o${i}`,
          title: `Layer ${i}`,
          on: false,
        })),
      });
      expect(parse('layer', many).actions.length).toBe(MAX_ACTIONS);
    });

    it('ranks the start of a title before a word inside it', () => {
      const ids = parse('layer stations').actions.map((a) => a.kind === 'overlay' && a.id);
      expect(ids).toEqual(['fires', 'rail']);
      expect(parse('layer xyz').problem).toEqual({
        kind: 'noMatch',
        command: 'layer',
        text: 'xyz',
      });
    });
  });

  it('colours by an indicator, the longest command word first ("colour by" before "colour")', () => {
    expect(parse('colour by unemployment').actions).toEqual([
      {
        kind: 'indicator',
        key: 'xx-labour/unemployment',
        label: 'Unemployment rate',
        group: 'Labour',
      },
    ]);
    expect(parse('color unemp').actions[0]).toMatchObject({ key: 'xx-labour/unemployment' });
    // A dataset's title finds its indicators after the indicators' own names.
    expect(parse('indicator census').actions[0]).toMatchObject({ key: 'xx-pop/population' });
  });

  it('shows a period, and lists them latest first', () => {
    expect(parse('year 2019').actions).toEqual([{ kind: 'period', value: '2019', label: '2019' }]);
    expect(parse('period').actions.map((a) => a.kind === 'period' && a.value)).toEqual([
      '2021',
      '2020',
      '2019',
    ]);
    expect(parse('year 1990').problem).toMatchObject({ kind: 'noMatch' });
  });

  it('switches every live layer or one by title', () => {
    expect(parse('live').actions).toEqual([{ kind: 'live', ids: ['usgs'], title: null, on: true }]);
    expect(parse('live off').actions[0]).toMatchObject({ on: false, title: null });
    expect(parse('live earthquakes').actions[0]).toMatchObject({
      ids: ['usgs'],
      title: 'Earthquakes now',
      on: true,
    });
    const allOn = context({ live: [{ id: 'usgs', title: 'Earthquakes now', on: true }] });
    expect(parse('live', allOn).actions[0]).toMatchObject({ on: false });
  });

  it('switches the trains or sets their clock', () => {
    expect(parse('trains').actions).toEqual([{ kind: 'trains', on: true }, { kind: 'trainsDay' }]);
    expect(parse('trains', context({ trainsOn: true })).actions).toEqual([
      { kind: 'trains', on: false },
      { kind: 'trainsDay' },
    ]);
    expect(parse('trains on').actions).toEqual([{ kind: 'trains', on: true }]);
    expect(parse('train 08:00').actions).toEqual([{ kind: 'trainsTime', seconds: 8 * 3600 }]);
    expect(parse('trains 17.45').actions).toEqual([
      { kind: 'trainsTime', seconds: 17 * 3600 + 45 * 60 },
    ]);
    for (const text of ['trains day', 'trains whole day', 'trains wh']) {
      expect(parse(text).actions).toEqual([{ kind: 'trainsDay' }]);
    }
    expect(parse('trains 25:00').problem).toMatchObject({ kind: 'noMatch', command: 'trains' });
  });

  it('shows or hides the panel, opens or closes the table, resets and helps', () => {
    expect(parse('panel').actions).toEqual([{ kind: 'panel', open: false }]);
    expect(parse('panel show').actions).toEqual([{ kind: 'panel', open: true }]);
    expect(parse('table').actions).toEqual([{ kind: 'table', open: true }]);
    expect(parse('table close').actions).toEqual([{ kind: 'table', open: false }]);
    expect(parse('reset view').actions).toEqual([{ kind: 'reset' }]);
    expect(parse('home').actions).toEqual([{ kind: 'reset' }]);
    expect(parse('help').actions).toEqual([{ kind: 'help' }]);
    expect(parse('?').actions).toEqual([{ kind: 'help' }]);
  });

  it('says when the text is no command and offers the closest one', () => {
    const result = parse('layr fires');
    expect(result.problem).toEqual({ kind: 'unknown', text: 'layr fires', closest: 'layer' });
    expect(result.actions).toEqual([{ kind: 'template', command: 'layer' }]);
    expect(parse('tabel').problem).toMatchObject({ closest: 'table' });
    expect(parse('xyzzy').problem).toMatchObject({ kind: 'unknown' });
  });

  describe('in Romanian (the words of command.ro.xlf)', () => {
    const ro = (text: string, c = context()) => parseCommand(text, c, RO_WORDS);

    it('reads the Romanian words, with or without diacritics', () => {
      expect(ro('mergi la North').actions[0]).toMatchObject({ kind: 'place' });
      expect(ro('caută south').actions[0]).toMatchObject({ kind: 'place' });
      expect(ro('cauta south').actions[0]).toMatchObject({ kind: 'place' });
      expect(ro('strat fire').actions[0]).toMatchObject({ id: 'fires', on: true });
      expect(ro('stratul railway oprește').actions[0]).toMatchObject({ id: 'rail', on: false });
      expect(ro('colorează după unemployment').actions[0]).toMatchObject({
        key: 'xx-labour/unemployment',
      });
      expect(ro('coloreaza dupa population').actions[0]).toMatchObject({
        key: 'xx-pop/population',
      });
      expect(ro('anul 2019').actions).toEqual([{ kind: 'period', value: '2019', label: '2019' }]);
      expect(ro('în direct pornit').actions[0]).toMatchObject({ kind: 'live', on: true });
      expect(ro('trenuri 8:30').actions).toEqual([
        { kind: 'trainsTime', seconds: 8 * 3600 + 30 * 60 },
      ]);
      expect(ro('trenuri oprit').actions).toEqual([{ kind: 'trains', on: false }]);
      expect(ro('trenuri toată ziua').actions).toEqual([{ kind: 'trainsDay' }]);
      expect(ro('panou ascunde').actions).toEqual([{ kind: 'panel', open: false }]);
      expect(ro('tabel').actions).toEqual([{ kind: 'table', open: true }]);
      expect(ro('resetează').actions).toEqual([{ kind: 'reset' }]);
      expect(ro('ajutor').actions).toEqual([{ kind: 'help' }]);
    });

    it('does not read the English words, and offers the closest Romanian command', () => {
      expect(ro('layer fire').problem).toMatchObject({ kind: 'unknown' });
      expect(ro('tab').actions).toEqual([{ kind: 'template', command: 'table' }]);
      expect(ro('stat fire').problem).toMatchObject({ kind: 'unknown', closest: 'layer' });
    });
  });

  it('every command has words, and no word belongs to two commands', () => {
    for (const words of [COMMAND_WORDS, RO_WORDS]) {
      const all = COMMAND_NAMES.flatMap((n) => words[n]);
      expect(new Set(all).size).toBe(all.length);
      for (const name of COMMAND_NAMES) {
        expect(words[name].length).toBeGreaterThan(0);
      }
    }
  });
});

describe('command helpers', () => {
  it('reads times of day', () => {
    expect(parseTime('8')).toBe(8 * 3600);
    expect(parseTime('08:05')).toBe(8 * 3600 + 5 * 60);
    expect(parseTime('8h30')).toBe(8 * 3600 + 30 * 60);
    expect(parseTime('0830')).toBe(8 * 3600 + 30 * 60);
    expect(parseTime('24:00')).toBeNull();
    expect(parseTime('8:60')).toBeNull();
    expect(parseTime('soon')).toBeNull();
  });

  it('ranks matches and measures edits', () => {
    expect(matchRank('fire', 'Fire stations')).toBe(1);
    expect(matchRank('stations', 'Fire stations')).toBe(2);
    expect(matchRank('re st', 'Fire stations')).toBe(3);
    expect(matchRank('fi sta', 'Fire stations')).toBe(4);
    expect(matchRank('stasions', 'Fire stations')).toBe(6);
    expect(matchRank('abc', 'Fire stations')).toBeNull();
    expect(editDistance('layr', 'layer')).toBe(1);
    expect(editDistance('', 'abc')).toBe(3);
    expect(editDistance('tabel', 'table')).toBe(1);
  });

  it('words the lines and problems', () => {
    expect(templateInput('colour')).toBe('colour by ');
    expect(commandLine({ kind: 'template', command: 'layer' }, 'Testland').text).toBe(
      'layer ‹layer› [on|off]',
    );
    expect(
      commandLine({ kind: 'overlay', id: 'f', title: 'Fire stations', on: true }, 'Testland').text,
    ).toBe('Turn on the layer Fire stations');
    const outside = commandLine(
      { kind: 'point', point: { lat: 51.5, lng: -0.12 }, inside: false },
      'Testland',
    );
    expect(outside).toEqual({
      text: 'Go to 51.50000° N, 0.12000° W',
      detail: 'Outside the map of Testland',
      disabled: true,
    });
    expect(commandLine({ kind: 'trainsDay' }, 'X')).toMatchObject({
      text: 'Play the whole day',
      detail: 'Scheduled trains, not live',
    });
    expect(commandLine({ kind: 'trainsTime', seconds: 8 * 3600 }, 'X').text).toBe(
      'Show the scheduled trains at 08:00',
    );
    expect(problemText({ kind: 'unknown', text: 'layr', closest: 'layer' })).toBe(
      '“layr” is not a command. Closest: “layer”.',
    );
  });
});

describe('command words', () => {
  it('shows its words as written and matches them folded', () => {
    const words = wordList('colorează după,  Șterge  tot ,');
    expect([...words]).toEqual(['coloreaza dupa', 'sterge tot']);
    expect(words.shown).toEqual(['colorează după', 'Șterge tot']);
    const template = { kind: 'template', command: 'colour' } as const;
    expect(commandLine(template, 'Testland', RO_WORDS).text).toMatch(/^colorează după /);
    expect(templateInput('colour', RO_WORDS)).toBe('colorează după ');
    // The word typed into the box, with its diacritics, still starts the command.
    expect(parse('colorează după population', context(), RO_WORDS).actions[0]).toMatchObject({
      kind: 'indicator',
    });
  });
});
